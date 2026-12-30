import type { Express, Request, RequestHandler, Response } from 'express';
import { verifyBearerUser, type VerifiedUser } from './auth.ts';
import { formatAiError } from './ai.ts';
import { runWorkCoach } from './workAi.ts';
import {
  WorkStoreError,
  createWorkbook,
  deleteWorkbook,
  genId,
  getLegacyWorkFileStatus,
  getWorkbook,
  listWorkbooks,
  loadWorkState,
  sanitizeWorkPatch,
  saveWorkState,
  updateWorkbook,
  withUserLock,
} from './workStore.ts';
import type { CoachAction, CoachLevel } from '../src/types/work.ts';

export interface WorkRouteDeps {
  verifyUser?: (req: Request) => Promise<VerifiedUser | null>;
  runCoach?: typeof runWorkCoach;
  baseDataDir?: string;
  rateLimiters?: {
    ai?: RequestHandler;
    mutation?: RequestHandler;
  };
}

const ALLOWED_COACH_ACTIONS: CoachAction[] = [
  'assess_skills',
  'weekly_plan',
  'exercise',
  'explain_mistake',
  'review_project',
  'next_skill',
  'portfolio_prep',
  'proposal_draft',
];

const ALLOWED_COACH_LEVELS: CoachLevel[] = ['beginner', 'intermediate', 'advanced', 'professional'];

/**
 * Rejects any attempt by a client to supply a different user's UID via query, header, or body.
 * Identity is taken exclusively from the verified Firebase ID token.
 */
function assertNoForgedIdentity(req: Request, verifiedUid: string): void {
  const candidates: Array<unknown> = [
    req.query?.uid,
    req.query?.userId,
    req.headers['x-user-id'],
    req.headers['x-owner-uid'],
    req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>).uid : undefined,
    req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>).userId : undefined,
    req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>).ownerUid : undefined,
  ];

  for (const val of candidates) {
    if (typeof val === 'string' && val.trim() !== '' && val.trim() !== verifiedUid) {
      throw new WorkStoreError('Forbidden: you can only access your own Work & Income records.', 403);
    }
  }
}

function handleWorkError(res: Response, err: unknown): void {
  if (err instanceof WorkStoreError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  const msg = err instanceof Error ? err.message : 'Work & Income request failed.';
  res.status(500).json({ error: msg });
}

export function registerWorkRoutes(app: Express, deps: WorkRouteDeps = {}): void {
  const verifyUser = deps.verifyUser || verifyBearerUser;
  const runCoachFn = deps.runCoach || runWorkCoach;
  const baseDataDir = deps.baseDataDir;

  const noop: RequestHandler = (_req, _res, next) => next();
  const aiLimit = deps.rateLimiters?.ai || noop;
  const mutationLimit = deps.rateLimiters?.mutation || noop;

  const authenticate = async (req: Request, res: Response): Promise<VerifiedUser | null> => {
    const user = await verifyUser(req);
    if (!user || !user.uid) {
      res.status(401).json({ error: 'Authentication required. Please sign in with Google to access your Work & Income Centre.' });
      return null;
    }
    try {
      assertNoForgedIdentity(req, user.uid);
    } catch (err) {
      handleWorkError(res, err);
      return null;
    }
    (req as Request & { _verifiedUid?: string })._verifiedUid = user.uid;
    return user;
  };

  app.get('/api/work/state', async (req: Request, res: Response) => {
    const user = await authenticate(req, res);
    if (!user) return;
    try {
      const state = loadWorkState(user.uid, baseDataDir);
      const legacy = getLegacyWorkFileStatus(baseDataDir);
      res.json({ state, legacy });
    } catch (err) {
      handleWorkError(res, err);
    }
  });

  app.put('/api/work/state', async (req: Request, res: Response) => {
    const user = await authenticate(req, res);
    if (!user) return;
    mutationLimit(req, res, async () => {
      try {
        if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
          res.status(400).json({ error: 'Invalid Work & Income update payload.' });
          return;
        }
        const state = await withUserLock(user.uid, () => sanitizeWorkPatch(user.uid, req.body, baseDataDir));
        res.json({ state });
      } catch (err) {
        handleWorkError(res, err);
      }
    });
  });

  app.post('/api/work/coach', async (req: Request, res: Response) => {
    const user = await authenticate(req, res);
    if (!user) return;
    aiLimit(req, res, async () => {
      try {
        if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
          res.status(400).json({ error: 'Invalid coach request payload.' });
          return;
        }
        const rawAction = String(req.body?.action || 'exercise') as CoachAction;
        const rawLevel = String(req.body?.level || 'beginner') as CoachLevel;
        const prompt = String(req.body?.prompt || '').trim();
        const context = typeof req.body?.context === 'string' ? req.body.context : undefined;
        const model = typeof req.body?.model === 'string' ? req.body.model : undefined;

        if (!prompt) {
          res.status(400).json({ error: 'Please describe your question, skill goal, or project for the AI Career Coach.' });
          return;
        }

        const action = ALLOWED_COACH_ACTIONS.includes(rawAction) ? rawAction : 'exercise';
        const level = ALLOWED_COACH_LEVELS.includes(rawLevel) ? rawLevel : 'beginner';
        const response = await runCoachFn({ action, level, prompt, context, model });

        const next = await withUserLock(user.uid, () => {
          const cur = loadWorkState(user.uid, baseDataDir);
          return saveWorkState(
            user.uid,
            {
              ...cur,
              coachLevel: level,
              coachHistory: [
                {
                  id: genId('coach'),
                  action,
                  level,
                  prompt: prompt.slice(0, 1200),
                  response: response.slice(0, 10000),
                  createdAt: new Date().toISOString(),
                },
                ...cur.coachHistory.slice(0, 29),
              ],
            },
            baseDataDir
          );
        });

        res.json({ response, state: next });
      } catch (err) {
        if (err instanceof WorkStoreError) {
          handleWorkError(res, err);
          return;
        }
        const formatted = formatAiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    });
  });

  // Per-user persisted Excel Studio workbooks
  app.get('/api/work/workbooks', async (req: Request, res: Response) => {
    const user = await authenticate(req, res);
    if (!user) return;
    try {
      const workbooks = listWorkbooks(user.uid, baseDataDir);
      res.json({ workbooks });
    } catch (err) {
      handleWorkError(res, err);
    }
  });

  app.post('/api/work/workbooks', async (req: Request, res: Response) => {
    const user = await authenticate(req, res);
    if (!user) return;
    mutationLimit(req, res, async () => {
      try {
        const workbook = await withUserLock(user.uid, () => createWorkbook(user.uid, req.body, baseDataDir));
        res.status(201).json({ workbook });
      } catch (err) {
        handleWorkError(res, err);
      }
    });
  });

  app.get('/api/work/workbooks/:workbookId', async (req: Request, res: Response) => {
    const user = await authenticate(req, res);
    if (!user) return;
    try {
      const workbook = getWorkbook(user.uid, String(req.params.workbookId), baseDataDir);
      if (!workbook) {
        res.status(404).json({ error: 'Workbook not found.' });
        return;
      }
      res.json({ workbook });
    } catch (err) {
      handleWorkError(res, err);
    }
  });

  app.put('/api/work/workbooks/:workbookId', async (req: Request, res: Response) => {
    const user = await authenticate(req, res);
    if (!user) return;
    mutationLimit(req, res, async () => {
      try {
        const expectedUpdatedAt =
          req.body && typeof req.body === 'object' && typeof (req.body as Record<string, unknown>).expectedUpdatedAt === 'string'
            ? String((req.body as Record<string, unknown>).expectedUpdatedAt)
            : undefined;
        const workbook = await withUserLock(user.uid, () =>
          updateWorkbook(user.uid, String(req.params.workbookId), req.body, { expectedUpdatedAt }, baseDataDir)
        );
        res.json({ workbook });
      } catch (err) {
        handleWorkError(res, err);
      }
    });
  });

  app.delete('/api/work/workbooks/:workbookId', async (req: Request, res: Response) => {
    const user = await authenticate(req, res);
    if (!user) return;
    mutationLimit(req, res, async () => {
      try {
        const deleted = await withUserLock(user.uid, () =>
          deleteWorkbook(user.uid, String(req.params.workbookId), baseDataDir)
        );
        if (!deleted) {
          res.status(404).json({ error: 'Workbook not found.' });
          return;
        }
        res.json({ deleted: true });
      } catch (err) {
        handleWorkError(res, err);
      }
    });
  });
}
