import { auth, getCurrentIdToken } from './firebase';
import type {
  CoachAction,
  CoachLevel,
  LegacyWorkFileStatus,
  SavedWorkbook,
  WorkIncomeState,
} from '../types/work';

export class WorkApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'WorkApiError';
    this.status = status;
  }
}

async function resolveBearerToken(forceRefresh = false): Promise<string> {
  if (!auth.currentUser) {
    throw new WorkApiError('Please sign in with Google to access your Work & Income Centre.', 401);
  }
  const token = forceRefresh
    ? await auth.currentUser.getIdToken(true)
    : await getCurrentIdToken();
  if (!token) {
    throw new WorkApiError('Your sign-in session could not be verified. Please sign in again.', 401);
  }
  return token;
}

async function req<T>(url: string, init?: RequestInit, allowRetry = true): Promise<T> {
  const token = await resolveBearerToken(false);
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init?.headers || {}),
    },
  });

  if (res.status === 401 && allowRetry && auth.currentUser) {
    const refreshed = await resolveBearerToken(true);
    const retryRes = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${refreshed}`,
        ...(init?.headers || {}),
      },
    });
    if (retryRes.ok) {
      return retryRes.json() as Promise<T>;
    }
    let retryMsg = `Request failed (${retryRes.status})`;
    try {
      const data = (await retryRes.json()) as { error?: string };
      if (data?.error) retryMsg = String(data.error);
    } catch {
      // ignore parse failure
    }
    throw new WorkApiError(retryMsg, retryRes.status);
  }

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) msg = String(data.error);
    } catch {
      // ignore parse failure
    }
    throw new WorkApiError(msg, res.status);
  }
  return res.json() as Promise<T>;
}

export const workApi = {
  getState: () => req<{ state: WorkIncomeState; legacy?: LegacyWorkFileStatus }>('/api/work/state'),
  saveState: (patch: Partial<WorkIncomeState>) =>
    req<{ state: WorkIncomeState }>('/api/work/state', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),
  runCoach: (payload: {
    action: CoachAction;
    level: CoachLevel;
    prompt: string;
    context?: string;
    model?: string;
  }) =>
    req<{ response: string; state: WorkIncomeState }>('/api/work/coach', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listWorkbooks: () => req<{ workbooks: SavedWorkbook[] }>('/api/work/workbooks'),
  getWorkbook: (workbookId: string) =>
    req<{ workbook: SavedWorkbook }>(`/api/work/workbooks/${encodeURIComponent(workbookId)}`),
  createWorkbook: (payload: {
    name: string;
    sheets: Array<{ id: string; name: string; rows: string[][] }>;
    activeSheetId?: string;
    settings?: SavedWorkbook['settings'];
  }) =>
    req<{ workbook: SavedWorkbook }>('/api/work/workbooks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateWorkbook: (
    workbookId: string,
    payload: {
      name: string;
      sheets: Array<{ id: string; name: string; rows: string[][] }>;
      activeSheetId?: string;
      settings?: SavedWorkbook['settings'];
      expectedUpdatedAt?: string;
    }
  ) =>
    req<{ workbook: SavedWorkbook }>(`/api/work/workbooks/${encodeURIComponent(workbookId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteWorkbook: (workbookId: string) =>
    req<{ deleted: boolean }>(`/api/work/workbooks/${encodeURIComponent(workbookId)}`, {
      method: 'DELETE',
    }),
};
