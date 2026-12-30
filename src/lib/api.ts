import type {
  AuditLogEntry,
  BackupSnapshot,
  CloudflarePagesProject,
  CloudflareStatusInfo,
  CloudflareWorkerScript,
  CodeExplanation,
  CompanionFile,
  DevelopmentSessionState,
  DifficultyLevel,
  FileNode,
  GitStatusInfo,
  LearningQuizQuestion,
  LearningTrackerState,
  PendingFileChange,
  ProjectSummary,
  SearchMatch,
  SecurityFinding,
  ServerConfigInfo,
  SupportedLanguage,
  TestCheckResult,
} from '../types/ide';
import { auth, getCurrentIdToken } from './firebase';

async function getAuthHeaders(forceRefresh = false): Promise<Record<string, string>> {
  if (!auth.currentUser) return {};
  const token = forceRefresh
    ? await auth.currentUser.getIdToken(true)
    : await getCurrentIdToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function fetchWithAuth(url: string, init?: RequestInit, allowRetry = true): Promise<Response> {
  const authHeaders = await getAuthHeaders(false);
  const res = await fetch(url, {
    ...init,
    headers: { ...authHeaders, ...(init?.headers || {}) },
  });
  if (res.status === 401 && allowRetry && auth.currentUser) {
    const retryHeaders = await getAuthHeaders(true);
    return fetch(url, {
      ...init,
      headers: { ...retryHeaders, ...(init?.headers || {}) },
    });
  }
  return res;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetchWithAuth(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) message = String(data.error);
    } catch {
      // ignore parse failure
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

async function triggerAuthenticatedDownload(url: string, fallbackFilename: string): Promise<void> {
  const res = await fetchWithAuth(url, { method: 'GET' });
  if (!res.ok) {
    let msg = `Download failed (${res.status})`;
    try {
      const j = await res.json();
      if (j?.error) msg = String(j.error);
    } catch {
      // ignore parse failure
    }
    throw new Error(msg);
  }
  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') || '';
  const match = /filename="?([^";]+)"?/i.exec(cd);
  const filename = match?.[1] || fallbackFilename;
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(objUrl);
}

export const api = {
  getConfig: () => request<ServerConfigInfo>('/api/config'),

  listProjects: () => request<{ projects: ProjectSummary[] }>('/api/projects'),

  createProject: (payload: {
    name: string;
    description: string;
    stack: string;
    defaultLanguage: string;
    template: 'blank' | 'web' | 'python_api' | 'phase1_desktop';
  }) =>
    request<{ project: ProjectSummary }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getHealth: () =>
    request<{
      status: string;
      uptimeSec: number;
      nodeVersion?: string;
      gitAvailable?: boolean;
      pythonAvailable?: boolean;
      aiConfigured?: boolean;
      cloudflareSecrets?: { apiTokenConfigured: boolean; accountIdConfigured: boolean; vaultKeyConfigured: boolean };
      firebaseProjectId?: string;
      projectCount?: number;
      timestamp: string;
    }>('/api/health'),

  getPreviewToken: (projectId: string) =>
    request<{ token: string; expiresAt: string }>(`/api/projects/${encodeURIComponent(projectId)}/preview-token`, {
      method: 'POST',
    }),

  downloadProjectZip: (projectId: string) =>
    triggerAuthenticatedDownload(`/api/projects/${encodeURIComponent(projectId)}/export`, `${projectId}.zip`),

  downloadProjectFile: (projectId: string, filePath: string) =>
    triggerAuthenticatedDownload(
      `/api/projects/${encodeURIComponent(projectId)}/file/download?path=${encodeURIComponent(filePath)}`,
      filePath.split('/').pop() || 'file.txt'
    ),

  downloadCompanionZip: () =>
    triggerAuthenticatedDownload('/api/companion/export', 'jkcode-ai-companion.zip'),

  renameProject: (projectId: string, payload: { name: string; description?: string }) =>
    request<{ project: ProjectSummary }>(`/api/projects/${encodeURIComponent(projectId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  duplicateProject: (projectId: string, payload?: { name?: string }) =>
    request<{ project: ProjectSummary }>(`/api/projects/${encodeURIComponent(projectId)}/duplicate`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),

  deleteProject: (projectId: string) =>
    request<{ deletedId: string; backupsCreated: number }>(
      `/api/projects/${encodeURIComponent(projectId)}`,
      { method: 'DELETE' }
    ),

  getProjectReadiness: (projectId: string) =>
    request<{
      projectId: string;
      readyForZipExport: boolean;
      checks: Array<{ id: string; label: string; passed: boolean; detail: string }>;
      checkedAt: string;
    }>(`/api/projects/${encodeURIComponent(projectId)}/readiness`),

  restartProject: (projectId: string, payload: { mode: 'replay' | 'fresh'; clearFiles?: boolean }) =>
    request<{
      project: ProjectSummary;
      learning: LearningTrackerState;
      session: DevelopmentSessionState;
      backupsCreated: number;
    }>(`/api/projects/${encodeURIComponent(projectId)}/restart`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getCloudflareStatus: async () =>
    request<{ status: CloudflareStatusInfo }>('/api/cloudflare/status', {
      headers: await getAuthHeaders(),
    }),

  saveCloudflareAccount: async (payload: { accountId: string; apiToken: string }) =>
    request<{ status: CloudflareStatusInfo }>('/api/cloudflare/account', {
      method: 'PUT',
      headers: await getAuthHeaders(),
      body: JSON.stringify(payload),
    }),

  verifyCloudflareAccount: async () =>
    request<{ status: CloudflareStatusInfo }>('/api/cloudflare/account/verify', {
      method: 'POST',
      headers: await getAuthHeaders(),
    }),

  disconnectCloudflareAccount: async () =>
    request<{ ok: boolean }>('/api/cloudflare/account', {
      method: 'DELETE',
      headers: await getAuthHeaders(),
    }),

  listCloudflarePages: async () =>
    request<{ projects: CloudflarePagesProject[] }>('/api/cloudflare/pages', {
      headers: await getAuthHeaders(),
    }),

  listCloudflareWorkers: async () =>
    request<{ workers: CloudflareWorkerScript[] }>('/api/cloudflare/workers', {
      headers: await getAuthHeaders(),
    }),

  createCloudflarePages: async (payload: { name: string; productionBranch?: string }) =>
    request<{ project: CloudflarePagesProject }>('/api/cloudflare/pages', {
      method: 'POST',
      headers: await getAuthHeaders(),
      body: JSON.stringify(payload),
    }),

  linkProjectCloudflare: (projectId: string, payload: { name: string; url?: string }) =>
    request<{ project: ProjectSummary }>(
      `/api/projects/${encodeURIComponent(projectId)}/cloudflare/link`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  generateCloudflareConfig: (projectId: string, payload: { name: string }) =>
    request<{ files: string[]; project: ProjectSummary }>(
      `/api/projects/${encodeURIComponent(projectId)}/cloudflare/config`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  getTree: (projectId: string) =>
    request<{ tree: FileNode[]; project: ProjectSummary }>(`/api/projects/${encodeURIComponent(projectId)}/tree`),

  readFile: (projectId: string, path: string) =>
    request<{ path: string; content: string; language: SupportedLanguage; size: number }>(
      `/api/projects/${encodeURIComponent(projectId)}/file?path=${encodeURIComponent(path)}`
    ),

  writeFile: (projectId: string, path: string, content: string, backup = true, reason?: string) =>
    request<{ saved: { path: string; size: number; backupId?: string } }>(
      `/api/projects/${encodeURIComponent(projectId)}/file`,
      {
        method: 'PUT',
        body: JSON.stringify({ path, content, backup, reason }),
      }
    ),

  createFolder: (projectId: string, path: string) =>
    request<{ ok: boolean }>(`/api/projects/${encodeURIComponent(projectId)}/folder`, {
      method: 'POST',
      body: JSON.stringify({ path }),
    }),

  renameEntry: (projectId: string, from: string, to: string) =>
    request<{ ok: boolean }>(`/api/projects/${encodeURIComponent(projectId)}/rename`, {
      method: 'POST',
      body: JSON.stringify({ from, to }),
    }),

  deleteEntry: (projectId: string, path: string) =>
    request<{ ok: boolean }>(
      `/api/projects/${encodeURIComponent(projectId)}/entry?path=${encodeURIComponent(path)}`,
      { method: 'DELETE' }
    ),

  search: (projectId: string, q: string) =>
    request<{ matches: SearchMatch[] }>(
      `/api/projects/${encodeURIComponent(projectId)}/search?q=${encodeURIComponent(q)}`
    ),

  getBackups: (projectId: string) =>
    request<{ backups: BackupSnapshot[] }>(`/api/projects/${encodeURIComponent(projectId)}/backups`),

  restoreBackup: (projectId: string, backupId: string) =>
    request<{ restored: BackupSnapshot }>(
      `/api/projects/${encodeURIComponent(projectId)}/backups/${encodeURIComponent(backupId)}/restore`,
      { method: 'POST' }
    ),

  getAudit: (projectId: string) =>
    request<{ logs: AuditLogEntry[] }>(`/api/projects/${encodeURIComponent(projectId)}/audit`),

  getSecurity: (projectId: string) =>
    request<{ findings: SecurityFinding[] }>(`/api/projects/${encodeURIComponent(projectId)}/security`),

  runCheck: (
    projectId: string,
    commandKey: 'syntax_check' | 'node_test' | 'python_compile' | 'python_unittest' | 'security_scan' | 'json_validate'
  ) =>
    request<{ result: TestCheckResult }>(`/api/projects/${encodeURIComponent(projectId)}/check`, {
      method: 'POST',
      body: JSON.stringify({ commandKey }),
    }),

  getGit: (projectId: string) =>
    request<{ git: GitStatusInfo }>(`/api/projects/${encodeURIComponent(projectId)}/git`),

  gitInit: (projectId: string) =>
    request<{ git: GitStatusInfo }>(`/api/projects/${encodeURIComponent(projectId)}/git/init`, { method: 'POST' }),

  gitCommit: (projectId: string, message: string) =>
    request<{ status: GitStatusInfo; output: string }>(`/api/projects/${encodeURIComponent(projectId)}/git/commit`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    }),

  gitSetRemote: (projectId: string, remoteUrl: string) =>
    request<{ git: GitStatusInfo }>(`/api/projects/${encodeURIComponent(projectId)}/git/remote`, {
      method: 'POST',
      body: JSON.stringify({ remoteUrl }),
    }),

  getProjectSnapshot: (projectId: string) =>
    request<{ fileCount: number; filePaths: string[]; snapshotText: string }>(
      `/api/projects/${encodeURIComponent(projectId)}/snapshot`
    ),

  getSession: (projectId: string) =>
    request<{ session: DevelopmentSessionState }>(`/api/projects/${encodeURIComponent(projectId)}/session`),

  decideChange: (projectId: string, changeId: string, decision: 'approve' | 'reject' | 'revert') =>
    request<{ session: DevelopmentSessionState; change: PendingFileChange }>(
      `/api/projects/${encodeURIComponent(projectId)}/changes/${encodeURIComponent(changeId)}/decision`,
      {
        method: 'POST',
        body: JSON.stringify({ decision }),
      }
    ),

  runAgent: (
    projectId: string,
    payload: { prompt: string; activeFilePath?: string; model?: string; maxTasks?: number; autoApply?: boolean }
  ) =>
    request<{ session: DevelopmentSessionState; proposals: PendingFileChange[] }>(
      `/api/projects/${encodeURIComponent(projectId)}/agent/run`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  runRepair: (projectId: string, payload: { errorOutput: string; userGoal?: string; model?: string }) =>
    request<{ session: DevelopmentSessionState; proposals: PendingFileChange[]; repair: { rootCause: string; summary: string } }>(
      `/api/projects/${encodeURIComponent(projectId)}/agent/repair`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  getCompanionFiles: () => request<{ files: CompanionFile[] }>('/api/companion/files'),

  syncCompanion: (projectId: string) =>
    request<{ synced: number }>(`/api/projects/${encodeURIComponent(projectId)}/sync-companion`, {
      method: 'POST',
    }),

  // Interactive Coding & Learning Platform APIs
  getLearningState: (projectId: string) =>
    request<{ learning: LearningTrackerState }>(`/api/projects/${encodeURIComponent(projectId)}/learn/state`),

  saveLearningState: (projectId: string, learning: LearningTrackerState) =>
    request<{ learning: LearningTrackerState }>(`/api/projects/${encodeURIComponent(projectId)}/learn/state`, {
      method: 'PUT',
      body: JSON.stringify({ learning }),
    }),

  createLearningPlan: (
    projectId: string,
    payload: { prompt: string; difficulty: DifficultyLevel; model?: string }
  ) =>
    request<{ learning: LearningTrackerState }>(`/api/projects/${encodeURIComponent(projectId)}/learn/plan`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  streamLearningFile: async (
    projectId: string,
    payload: { fileIndex: number; model?: string },
    callbacks: {
      signal: AbortSignal;
      onStart?: (path: string, language: SupportedLanguage) => void;
      onDelta: (text: string) => void;
      onDone: (path: string, content: string, learning: LearningTrackerState) => void;
    }
  ): Promise<void> => {
    const res = await fetchWithAuth(`/api/projects/${encodeURIComponent(projectId)}/learn/stream-file`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: callbacks.signal,
    });
    if (!res.ok) {
      let msg = `Stream failed (${res.status})`;
      try {
        const j = await res.json();
        if (j?.error) msg = j.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    const reader = res.body?.getReader();
    if (!reader) return;
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const event = JSON.parse(line.slice(6));
        if (event.type === 'start') {
          callbacks.onStart?.(event.path, event.language);
        } else if (event.type === 'delta' && event.text) {
          callbacks.onDelta(event.text);
        } else if (event.type === 'done') {
          callbacks.onDone(event.path, event.content, event.learning);
        } else if (event.type === 'error') {
          throw new Error(event.error || 'Streaming generation error');
        }
      }
    }
  },

  explainCode: (
    projectId: string,
    payload: { filePath: string; code?: string; difficulty?: DifficultyLevel; model?: string }
  ) =>
    request<{ explanation: CodeExplanation; learning: LearningTrackerState }>(
      `/api/projects/${encodeURIComponent(projectId)}/learn/explain`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  generateQuiz: (projectId: string, payload: { difficulty?: DifficultyLevel; model?: string }) =>
    request<{ quizzes: LearningQuizQuestion[]; learning: LearningTrackerState }>(
      `/api/projects/${encodeURIComponent(projectId)}/learn/quiz`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  generateLearningSummary: (projectId: string, payload: { model?: string }) =>
    request<{ summary: string; learning: LearningTrackerState }>(
      `/api/projects/${encodeURIComponent(projectId)}/learn/summary`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  streamChat: async (
    projectId: string,
    payload: { prompt: string; activeFilePath?: string; model?: string },
    onDelta: (text: string) => void
  ): Promise<void> => {
    const res = await fetchWithAuth(`/api/projects/${encodeURIComponent(projectId)}/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      let msg = `Chat error (${res.status})`;
      try {
        const j = await res.json();
        if (j?.error) msg = j.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    const reader = res.body?.getReader();
    if (!reader) return;
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        try {
          const event = JSON.parse(line.slice(6));
          if (event.type === 'delta' && event.text) onDelta(event.text);
          if (event.type === 'error') throw new Error(event.error || 'Stream error');
        } catch (err) {
          if (err instanceof Error && err.message !== 'Unexpected end of JSON input') {
            if (line.includes('"type":"error"')) throw err;
          }
        }
      }
    }
  },
};
