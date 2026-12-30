import express, { type Express, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import JSZip from 'jszip';
import {
  formatAiError,
  getAiClient,
  isAiConfigured,
  resolveModel,
  runArchitectPlan,
  runCodeExplanation,
  runDebuggerRepair,
  runDeveloperGenerate,
  runLearningBlueprint,
  runLearningSummary,
  runQuizGenerator,
  runReviewerAudit,
  runSublimeBridgeAction,
  streamSingleFileCode,
} from './ai.ts';
import { getCompanionFiles } from './companion.ts';
import {
  detectCapabilities,
  getGitStatus,
  gitCommitProject,
  gitInitProject,
  gitSetRemote,
  runApprovedCheck,
  scanProjectSecurity,
} from './sandbox.ts';
import {
  createCloudflarePagesProject,
  generateCloudflareConfigFiles,
  getCloudflareSecretAvailability,
  getCloudflareStatus,
  listCloudflarePagesProjects,
  listCloudflareWorkers,
  validatePagesProjectName,
  verifyCloudflareCredentials,
  type CloudflareCredentials,
} from './cloudflare.ts';
import { verifyBearerUser, type VerifiedUser } from './auth.ts';
import {
  deleteUserCloudflareCredentials,
  getUserCloudflareCredentials,
  isVaultKeyConfigured,
  saveUserCloudflareCredentials,
} from './userCloudflareStore.ts';
import {
  appendAuditLog,
  createProject,
  createProjectFolder,
  deleteProject,
  deleteProjectEntry,
  duplicateProject,
  flattenFiles,
  getAuditLogs,
  getBackupContent,
  getLearningState,
  getProject,
  getSessionState,
  listBackups,
  listFileTree,
  listProjects,
  readProjectFile,
  renameProject,
  renameProjectEntry,
  restartProject,
  saveLearningState,
  saveSessionState,
  searchInProject,
  updateProjectCloudflareLink,
  validateProjectId,
  writeProjectFile,
} from './workspace.ts';
import { registerWorkRoutes } from './workRoutes.ts';
import {
  SseConnectionManager,
  canAccessProject,
  configureTrustProxy,
  createCorsMiddleware,
  createHelmetMiddleware,
  createPreviewToken,
  createRateLimiters,
  isAdminUser,
  isPlainObject,
  sanitizeDownloadFilename,
  validateSecurityConfig,
  verifyPreviewToken,
  type RateLimiterOverrides,
} from './security.ts';
import type {
  AgentActivityEntry,
  AgentTask,
  DifficultyLevel,
  LearningTrackerState,
  PendingFileChange,
  ProjectSummary,
} from '../src/types/ide.ts';

type AuthedRequest = Request & { _verifiedUser?: VerifiedUser; _verifiedUid?: string; _project?: ProjectSummary };

export interface AppDependencies {
  verifyUser?: (req: Request) => Promise<VerifiedUser | null>;
  adminEmails?: Set<string>;
  allowedOrigins?: string[];
  rateLimitOverrides?: RateLimiterOverrides;
  sseOptions?: { maxPerUser?: number; maxTotal?: number; timeoutMs?: number };
  workBaseDataDir?: string;
  createPagesProjectFn?: typeof createCloudflarePagesProject;
  runSublimeBridgeFn?: typeof runSublimeBridgeAction;
  runChatStreamFn?: (params: {
    projectId: string;
    prompt: string;
    activeFilePath?: string;
    model?: string;
  }) => AsyncIterable<{ text?: string; modelUsed?: string }>;
  runLearnStreamFn?: typeof streamSingleFileCode;
  securityWarn?: (message: string) => void;
  trustProxyRaw?: string;
  isProxiedDefault?: boolean;
}

function buildInlinePreviewHtml(projectId: string): string {
  const { content: rawHtml } = readProjectFile(projectId, 'index.html');
  let html = rawHtml;

  // Inline local stylesheet links safely
  html = html.replace(/<link[^>]+rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*\/?>/gi, (full, href: string) => {
    if (/^(?:https?:)?\/\//i.test(href) || href.startsWith('data:')) return full;
    try {
      const css = readProjectFile(projectId, href.replace(/^\.\//, '')).content;
      return `<style data-source="${href.replace(/"/g, '')}">\n${css}\n</style>`;
    } catch {
      return full;
    }
  });

  // Inline local script tags safely
  html = html.replace(/<script[^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/gi, (full, src: string) => {
    if (/^(?:https?:)?\/\//i.test(src) || src.startsWith('data:')) return full;
    try {
      const js = readProjectFile(projectId, src.replace(/^\.\//, '')).content;
      const escapedJs = js.replace(/<\/script>/gi, '<\\/script>');
      return `<script data-source="${src.replace(/"/g, '')}">\n${escapedJs}\n</script>`;
    } catch {
      return full;
    }
  });

  // Runtime error & console forwarding bridge back to JKcode AI IDE
  const errorBridge = `<script>
(function() {
  function send(level, message) {
    try { parent.postMessage({ type: 'autocoder-preview-log', level: level, message: String(message) }, '*'); } catch (e) {}
  }
  window.addEventListener('error', function(e) {
    send('error', (e.message || 'Runtime error') + (e.lineno ? ' (line ' + e.lineno + ')' : ''));
  });
  window.addEventListener('unhandledrejection', function(e) {
    send('error', 'Unhandled promise rejection: ' + (e.reason && e.reason.message ? e.reason.message : e.reason));
  });
  var origErr = console.error;
  console.error = function() {
    send('error', Array.prototype.slice.call(arguments).join(' '));
    origErr.apply(console, arguments);
  };
  var origLog = console.log;
  console.log = function() {
    send('info', Array.prototype.slice.call(arguments).join(' '));
    origLog.apply(console, arguments);
  };
})();
</script>`;

  if (html.includes('</head>')) {
    return html.replace('</head>', `${errorBridge}\n</head>`);
  }
  return `${errorBridge}\n${html}`;
}

export function createHardenedApp(deps: AppDependencies = {}): Express {
  const verifyUser = deps.verifyUser || verifyBearerUser;
  const adminEmails = deps.adminEmails;
  const createPagesFn = deps.createPagesProjectFn || createCloudflarePagesProject;
  const sublimeBridgeFn = deps.runSublimeBridgeFn || runSublimeBridgeAction;
  const learnStreamFn = deps.runLearnStreamFn || streamSingleFileCode;
  const sseManager = new SseConnectionManager(deps.sseOptions);
  const limiters = createRateLimiters(deps.rateLimitOverrides);

  const app = express();

  // Validate security config once at startup (emits clear warnings without leaking secrets)
  const securityConfig = validateSecurityConfig({
    extraOrigins: deps.allowedOrigins,
    warn: deps.securityWarn,
  });

  // Security fundamentals: proxy trust, headers, explicit CORS allowlist, bounded JSON parser
  configureTrustProxy(app, {
    rawEnv: deps.trustProxyRaw,
    isProxiedDefault: deps.isProxiedDefault,
    // Avoid emitting TRUST_PROXY warnings twice when using default env
    warn: deps.trustProxyRaw !== undefined || deps.isProxiedDefault !== undefined ? deps.securityWarn : () => undefined,
  });
  app.use(createHelmetMiddleware());
  app.use(
    createCorsMiddleware(deps.allowedOrigins, {
      precomputedOrigins: securityConfig.allowedOrigins,
      warn: deps.securityWarn,
    })
  );
  app.use(express.json({ limit: '4mb' }));
  app.use('/api', limiters.generalApi);

  const requireAuth: RequestHandler = async (req: Request, res: Response, next) => {
    try {
      const user = await verifyUser(req);
      if (!user || !user.uid) {
        res.status(401).json({ error: 'Authentication required. Please sign in with Google.' });
        return;
      }
      const authed = req as AuthedRequest;
      authed._verifiedUser = user;
      authed._verifiedUid = user.uid;
      next();
    } catch {
      res.status(401).json({ error: 'Authentication could not be verified. Please sign in again.' });
    }
  };

  const requireVerifiedEmail: RequestHandler = (req: Request, res: Response, next) => {
    const user = (req as AuthedRequest)._verifiedUser;
    if (!user) {
      res.status(401).json({ error: 'Authentication required. Please sign in with Google.' });
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({ error: 'A verified Google account email is required for this operation.' });
      return;
    }
    next();
  };

  const requireProjectAccess: RequestHandler = (req: Request, res: Response, next) => {
    const authed = req as AuthedRequest;
    const user = authed._verifiedUser;
    if (!user) {
      res.status(401).json({ error: 'Authentication required. Please sign in with Google.' });
      return;
    }
    let projectId: string;
    try {
      projectId = validateProjectId(String(req.params.id || ''));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
      return;
    }
    const project = getProject(projectId);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    if (!canAccessProject(project, user, adminEmails)) {
      res.status(403).json({ error: 'Forbidden: you do not have access to this project.' });
      return;
    }
    authed._project = project;
    next();
  };

  const resolvePersonalCloudflareCreds = (user: VerifiedUser): CloudflareCredentials | null => {
    try {
      const stored = getUserCloudflareCredentials(user.uid);
      if (!stored) return null;
      return {
        token: stored.apiToken,
        accountId: stored.accountId,
        source: 'user_vault',
        linkedAt: stored.updatedAt,
      };
    } catch {
      return null;
    }
  };

  // =========================================================================
  // PUBLIC READ-ONLY ROUTES
  // =========================================================================

  app.get('/api/config', async (_req: Request, res: Response) => {
    const caps = await detectCapabilities();
    res.json({
      activeProvider: 'Google Gemini (Server-Side Interactions API)',
      aiConfigured: isAiConfigured(),
      availableModels: [
        { id: 'gemini-helium', label: 'Gemini Helium', description: 'Balanced reasoning, coding, and autonomous planning' },
        { id: 'gemini-3.5-flash-lite', label: 'Gemini Flash Lite', description: 'Fast edits, explanations, and quick checks' },
      ],
      gitAvailable: caps.gitAvailable,
      pythonAvailable: caps.pythonAvailable,
      nodeVersion: caps.nodeVersion,
      companionBridgeEndpoints: ['/api/bridge/sublime', '/api/projects', '/api/projects/:id/files'],
      supportedLanguages: [
        'Python', 'JavaScript', 'TypeScript', 'HTML', 'CSS', 'Java', 'C', 'C++', 'C#', 'PHP', 'SQL', 'Dart', 'Kotlin', 'Swift', 'Go', 'Rust',
      ],
      supportedFrameworks: [
        'React', 'Next.js', 'Vue', 'Angular', 'Node.js', 'Express', 'Django', 'Flask', 'FastAPI', 'Laravel', 'Flutter', 'React Native', 'Electron', 'PySide6',
      ],
    });
  });

  app.get('/api/health', async (req: Request, res: Response) => {
    const base = {
      status: 'ok',
      uptimeSec: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
    const user = await verifyUser(req).catch(() => null);
    if (!user) {
      res.json(base);
      return;
    }
    const caps = await detectCapabilities();
    if (!isAdminUser(user, adminEmails)) {
      res.json({
        ...base,
        nodeVersion: caps.nodeVersion,
        gitAvailable: caps.gitAvailable,
        pythonAvailable: caps.pythonAvailable,
        aiConfigured: isAiConfigured(),
      });
      return;
    }
    let firebaseProjectId = '';
    try {
      const fbPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      if (fs.existsSync(fbPath)) {
        const fbRaw = JSON.parse(fs.readFileSync(fbPath, 'utf8')) as { projectId?: string };
        firebaseProjectId = fbRaw.projectId || '';
      }
    } catch {
      // ignore
    }
    res.json({
      ...base,
      nodeVersion: caps.nodeVersion,
      gitAvailable: caps.gitAvailable,
      pythonAvailable: caps.pythonAvailable,
      aiConfigured: isAiConfigured(),
      cloudflareSecrets: getCloudflareSecretAvailability(),
      firebaseProjectId,
      projectCount: listProjects().length,
    });
  });

  // =========================================================================
  // AUTHENTICATED PROJECT ROUTES (STRICT OWNERSHIP ISOLATION)
  // =========================================================================

  app.get('/api/projects', requireAuth, (req: Request, res: Response) => {
    const user = (req as AuthedRequest)._verifiedUser!;
    const visible = listProjects().filter((p) => canAccessProject(p, user, adminEmails));
    res.json({ projects: visible });
  });

  app.post('/api/projects', requireAuth, limiters.mutations, (req: Request, res: Response) => {
    try {
      if (!isPlainObject(req.body)) {
        res.status(400).json({ error: 'Invalid project payload.' });
        return;
      }
      const user = (req as AuthedRequest)._verifiedUser!;
      const { name, description = '', stack = 'HTML / CSS / JS', defaultLanguage = 'javascript', template = 'web' } = req.body;
      if (!name || typeof name !== 'string' || !name.trim()) {
        res.status(400).json({ error: 'Project name is required.' });
        return;
      }
      const allowedTemplates = ['blank', 'web', 'python_api', 'phase1_desktop'] as const;
      const safeTemplate = allowedTemplates.includes(template as (typeof allowedTemplates)[number])
        ? (template as (typeof allowedTemplates)[number])
        : 'web';
      const project = createProject({
        name: name.trim().slice(0, 80),
        description: String(description).slice(0, 300),
        stack: String(stack).slice(0, 80),
        defaultLanguage: String(defaultLanguage).slice(0, 32),
        template: safeTemplate,
        ownerUid: user.uid,
      });
      res.status(201).json({ project });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/projects/:id', requireAuth, requireProjectAccess, limiters.mutations, (req: Request, res: Response) => {
    try {
      if (!isPlainObject(req.body)) {
        res.status(400).json({ error: 'Invalid update payload.' });
        return;
      }
      const id = (req as AuthedRequest)._project!.id;
      const name = String(req.body.name || '');
      const description = typeof req.body.description === 'string' ? req.body.description : undefined;
      const project = renameProject(id, name, description);
      res.json({ project });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/projects/:id/duplicate', requireAuth, requireProjectAccess, limiters.mutations, (req: Request, res: Response) => {
    try {
      const authed = req as AuthedRequest;
      const id = authed._project!.id;
      const name = isPlainObject(req.body) && typeof req.body.name === 'string' ? req.body.name : undefined;
      const project = duplicateProject(id, name, authed._verifiedUser!.uid);
      res.status(201).json({ project });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/projects/:id', requireAuth, requireProjectAccess, limiters.mutations, (req: Request, res: Response) => {
    try {
      const id = (req as AuthedRequest)._project!.id;
      const result = deleteProject(id);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/projects/:id/readiness', requireAuth, requireProjectAccess, async (req: Request, res: Response) => {
    try {
      const project = (req as AuthedRequest)._project!;
      const id = project.id;
      const files = flattenFiles(listFileTree(id));
      const entryExists = Boolean(project.entryFile && files.includes(project.entryFile));
      const securityFindings = scanProjectSecurity(id);
      const highFindings = securityFindings.filter((f) => f.severity === 'high').length;
      const git = await getGitStatus(id);
      const backups = listBackups(id);

      const checks = [
        { id: 'files', label: 'Workspace files present', passed: files.length > 0, detail: `${files.length} file(s) found on disk.` },
        { id: 'entry', label: `Entry file (${project.entryFile || 'none'})`, passed: entryExists, detail: entryExists ? 'Entry file exists and is readable.' : 'Entry file is missing from workspace.' },
        { id: 'security', label: 'Security scan (high severity)', passed: highFindings === 0, detail: highFindings === 0 ? 'No high-severity findings detected.' : `${highFindings} high-severity finding(s) require review.` },
        { id: 'git', label: 'GitHub / Git remote', passed: Boolean(git.remoteUrl), detail: git.remoteUrl ? `Linked to ${git.remoteUrl}` : 'No remote repository linked yet.' },
        { id: 'cloudflare', label: 'Cloudflare deployment target', passed: Boolean(project.cloudflareProject), detail: project.cloudflareProject ? `Linked to ${project.cloudflareProject}` : 'No Cloudflare Pages slug linked yet.' },
        { id: 'backups', label: 'Local backups available', passed: backups.length > 0, detail: `${backups.length} backup snapshot(s) preserved.` },
      ];

      res.json({ projectId: id, readyForZipExport: files.length > 0, checks, checkedAt: new Date().toISOString() });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/projects/:id/restart', requireAuth, requireProjectAccess, limiters.mutations, (req: Request, res: Response) => {
    try {
      const id = (req as AuthedRequest)._project!.id;
      const body = isPlainObject(req.body) ? req.body : {};
      const mode = body.mode === 'fresh' ? 'fresh' : 'replay';
      const clearFiles = Boolean(body.clearFiles);
      const result = restartProject(id, { mode, clearFiles });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Short-lived signed token allowing sandboxed preview iframes & new-tab previews without exposing Bearer tokens in URLs
  app.post('/api/projects/:id/preview-token', requireAuth, requireProjectAccess, limiters.authSensitive, (req: Request, res: Response) => {
    const authed = req as AuthedRequest;
    const issued = createPreviewToken(authed._project!.id, authed._verifiedUser!.uid);
    res.json(issued);
  });

  // Live Preview bundler endpoint (accepts Bearer header + ownership OR valid short-lived project-bound preview token)
  app.get('/api/preview/:id', async (req: Request, res: Response) => {
    let projectId: string;
    try {
      projectId = validateProjectId(String(req.params.id || ''));
    } catch {
      res.status(400).json({ error: 'Invalid project identifier.' });
      return;
    }

    const project = getProject(projectId);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const previewToken = typeof req.query.token === 'string' ? req.query.token : '';
    let authorized = false;

    if (previewToken) {
      const check = verifyPreviewToken(previewToken, projectId);
      if (!check.valid) {
        const status = check.reason === 'project_mismatch' ? 403 : 401;
        res.status(status).json({ error: check.reason === 'project_mismatch' ? 'Preview token is not valid for this project.' : 'Preview token is invalid or expired.' });
        return;
      }
      authorized = true;
    } else {
      const user = await verifyUser(req).catch(() => null);
      if (!user) {
        res.status(401).json({ error: 'Authentication required to preview this project.' });
        return;
      }
      if (!canAccessProject(project, user, adminEmails)) {
        res.status(403).json({ error: 'Forbidden: you do not have access to preview this project.' });
        return;
      }
      authorized = true;
    }

    if (!authorized) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    try {
      const html = buildInlinePreviewHtml(projectId);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      // Sandboxed user preview allows inline CSS/JS generated inside the workspace
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self' data: blob:; script-src 'unsafe-inline' 'unsafe-eval' https:; style-src 'unsafe-inline' https:; img-src 'self' data: blob: https:; font-src 'self' data: https:; connect-src 'self' https:; frame-ancestors 'self' https://*.google.com https://*.run.app https://*.ai.studio;"
      );
      res.send(html);
    } catch {
      res
        .status(404)
        .setHeader('Content-Type', 'text/html; charset=utf-8')
        .send('<html><body style="font-family:sans-serif;padding:24px;background:#0f172a;color:#cbd5e1;">No <code>index.html</code> found in this project yet. Switch to a web project or ask the AI assistant to build a web interface.</body></html>');
    }
  });

  // =========================================================================
  // CLOUDFLARE INTEGRATION (PERSONAL VAULT OR ADMIN-ONLY SHARED SERVER ENV)
  // =========================================================================

  app.get('/api/cloudflare/status', requireAuth, async (req: Request, res: Response) => {
    try {
      const user = (req as AuthedRequest)._verifiedUser!;
      const personalCreds = resolvePersonalCloudflareCreds(user);
      const allowSharedEnv = isAdminUser(user, adminEmails);
      if (!personalCreds && !allowSharedEnv) {
        res.json({
          status: {
            configured: false,
            tokenValid: false,
            source: 'none',
            vaultConfigured: isVaultKeyConfigured(),
            message: 'Connect your personal Cloudflare account to manage your Pages projects and Workers.',
          },
        });
        return;
      }
      const status = await getCloudflareStatus(personalCreds, isVaultKeyConfigured());
      res.json({ status });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.put('/api/cloudflare/account', requireAuth, requireVerifiedEmail, limiters.authSensitive, async (req: Request, res: Response) => {
    try {
      const user = (req as AuthedRequest)._verifiedUser!;
      if (!isVaultKeyConfigured()) {
        res.status(503).json({
          error:
            'CLOUDFLARE_VAULT_KEY is not yet configured in AI Studio Secrets. Please add a secret key (16+ random characters) before linking personal Cloudflare accounts.',
        });
        return;
      }
      if (!isPlainObject(req.body)) {
        res.status(400).json({ error: 'Invalid Cloudflare account payload.' });
        return;
      }

      const accountId = String(req.body.accountId || '').trim();
      const apiToken = String(req.body.apiToken || '').trim();

      const check = await verifyCloudflareCredentials(apiToken, accountId);
      if (!check.valid) {
        res.status(400).json({ error: check.message });
        return;
      }

      const saved = saveUserCloudflareCredentials(user.uid, accountId, apiToken);
      res.json({
        status: {
          configured: true,
          tokenValid: true,
          accountIdMasked: saved.accountIdMasked,
          accountName: check.accountName,
          source: 'user_vault',
          vaultConfigured: true,
          linkedAt: saved.updatedAt,
          lastVerifiedAt: check.lastVerifiedAt,
          secretAvailability: isAdminUser(user, adminEmails) ? getCloudflareSecretAvailability() : undefined,
          permissions: check.permissions,
          message: 'Personal Cloudflare account verified and encrypted on server.',
        },
      });
    } catch (err) {
      const msg = (err as Error).message;
      res.status(msg.includes('sign in') ? 401 : 400).json({ error: msg });
    }
  });

  app.post('/api/cloudflare/account/verify', requireAuth, requireVerifiedEmail, limiters.authSensitive, async (req: Request, res: Response) => {
    try {
      const user = (req as AuthedRequest)._verifiedUser!;
      const stored = getUserCloudflareCredentials(user.uid);
      if (!stored) {
        res.status(404).json({ error: 'No personal Cloudflare account is linked to your profile yet.' });
        return;
      }
      const check = await verifyCloudflareCredentials(stored.apiToken, stored.accountId);
      res.json({
        status: {
          configured: true,
          tokenValid: check.valid,
          accountIdMasked: stored.accountIdMasked,
          accountName: check.accountName,
          source: 'user_vault',
          vaultConfigured: isVaultKeyConfigured(),
          linkedAt: stored.updatedAt,
          lastVerifiedAt: check.lastVerifiedAt,
          secretAvailability: isAdminUser(user, adminEmails) ? getCloudflareSecretAvailability() : undefined,
          permissions: check.permissions,
          message: check.valid ? 'Live verification succeeded for your Cloudflare account.' : check.message,
        },
      });
    } catch (err) {
      const msg = (err as Error).message;
      res.status(msg.includes('sign in') ? 401 : 400).json({ error: msg });
    }
  });

  app.delete('/api/cloudflare/account', requireAuth, requireVerifiedEmail, limiters.authSensitive, (req: Request, res: Response) => {
    try {
      const user = (req as AuthedRequest)._verifiedUser!;
      deleteUserCloudflareCredentials(user.uid);
      res.json({ ok: true });
    } catch (err) {
      const msg = (err as Error).message;
      res.status(msg.includes('sign in') ? 401 : 400).json({ error: msg });
    }
  });

  app.get('/api/cloudflare/pages', requireAuth, async (req: Request, res: Response) => {
    try {
      const user = (req as AuthedRequest)._verifiedUser!;
      const personalCreds = resolvePersonalCloudflareCreds(user);
      if (!personalCreds && !isAdminUser(user, adminEmails)) {
        res.status(403).json({ error: 'Connect your personal Cloudflare account to list Pages projects.' });
        return;
      }
      const projects = await listCloudflarePagesProjects(personalCreds);
      res.json({ projects });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/cloudflare/workers', requireAuth, async (req: Request, res: Response) => {
    try {
      const user = (req as AuthedRequest)._verifiedUser!;
      const personalCreds = resolvePersonalCloudflareCreds(user);
      if (!personalCreds && !isAdminUser(user, adminEmails)) {
        res.status(403).json({ error: 'Connect your personal Cloudflare account to list Workers scripts.' });
        return;
      }
      const workers = await listCloudflareWorkers(personalCreds);
      res.json({ workers });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/cloudflare/pages', requireAuth, requireVerifiedEmail, limiters.mutations, async (req: Request, res: Response) => {
    try {
      const user = (req as AuthedRequest)._verifiedUser!;
      const personalCreds = resolvePersonalCloudflareCreds(user);
      // Only verified admins may create resources on the shared server Cloudflare account.
      if (!personalCreds && !isAdminUser(user, adminEmails)) {
        res.status(403).json({
          error: 'Forbidden: connect your own personal Cloudflare account before creating Pages projects.',
        });
        return;
      }
      if (!isPlainObject(req.body)) {
        res.status(400).json({ error: 'Invalid Pages project payload.' });
        return;
      }
      const name = String(req.body.name || '');
      const branch = String(req.body.productionBranch || 'main');
      const project = await createPagesFn(name, branch, personalCreds);
      res.status(201).json({ project });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/projects/:id/cloudflare/link', requireAuth, requireProjectAccess, limiters.mutations, (req: Request, res: Response) => {
    try {
      const id = (req as AuthedRequest)._project!.id;
      const body = isPlainObject(req.body) ? req.body : {};
      const pagesName = validatePagesProjectName(String(body.name || ''));
      const url = typeof body.url === 'string' ? body.url : undefined;
      const project = updateProjectCloudflareLink(id, pagesName, url);
      res.json({ project });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/projects/:id/cloudflare/config', requireAuth, requireProjectAccess, limiters.mutations, (req: Request, res: Response) => {
    try {
      const id = (req as AuthedRequest)._project!.id;
      const body = isPlainObject(req.body) ? req.body : {};
      const pagesName = validatePagesProjectName(String(body.name || id));
      const files = generateCloudflareConfigFiles(id, pagesName);
      const project = updateProjectCloudflareLink(id, pagesName);
      res.json({ files, project });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // =========================================================================
  // PROJECT FILES, EXPORT, BACKUPS, SECURITY, GIT
  // =========================================================================

  app.get('/api/projects/:id/tree', requireAuth, requireProjectAccess, (req: Request, res: Response) => {
    try {
      const id = (req as AuthedRequest)._project!.id;
      res.json({ tree: listFileTree(id), project: getProject(id) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/projects/:id/file', requireAuth, requireProjectAccess, (req: Request, res: Response) => {
    try {
      const id = (req as AuthedRequest)._project!.id;
      const relPath = String(req.query.path || '');
      const file = readProjectFile(id, relPath);
      res.json({ path: relPath, ...file });
    } catch (err) {
      const msg = (err as Error).message || 'Unable to read file.';
      const isBadPath = /invalid|protected|traversal|symlink|escapes/i.test(msg);
      res.status(isBadPath ? 400 : 404).json({ error: msg });
    }
  });

  app.put('/api/projects/:id/file', requireAuth, requireProjectAccess, limiters.mutations, (req: Request, res: Response) => {
    try {
      const authed = req as AuthedRequest;
      const id = authed._project!.id;
      if (!isPlainObject(req.body)) {
        res.status(400).json({ error: 'Invalid file write payload.' });
        return;
      }
      const { path: relPath, content, reason, backup } = req.body;
      if (typeof relPath !== 'string' || typeof content !== 'string') {
        res.status(400).json({ error: 'path and content strings are required.' });
        return;
      }
      const saved = writeProjectFile(id, relPath, content, {
        actor: `user:${authed._verifiedUser!.uid}`,
        reason: typeof reason === 'string' ? reason.slice(0, 160) : 'Manual edit',
        backup: backup !== false,
      });
      res.json({ saved });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/projects/:id/folder', requireAuth, requireProjectAccess, limiters.mutations, (req: Request, res: Response) => {
    try {
      const id = (req as AuthedRequest)._project!.id;
      const relPath = isPlainObject(req.body) ? req.body.path : undefined;
      if (typeof relPath !== 'string') {
        res.status(400).json({ error: 'Folder path is required.' });
        return;
      }
      createProjectFolder(id, relPath);
      res.status(201).json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/projects/:id/rename', requireAuth, requireProjectAccess, limiters.mutations, (req: Request, res: Response) => {
    try {
      const id = (req as AuthedRequest)._project!.id;
      if (!isPlainObject(req.body) || typeof req.body.from !== 'string' || typeof req.body.to !== 'string') {
        res.status(400).json({ error: 'from and to paths are required.' });
        return;
      }
      renameProjectEntry(id, req.body.from, req.body.to);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/projects/:id/entry', requireAuth, requireProjectAccess, limiters.mutations, (req: Request, res: Response) => {
    try {
      const authed = req as AuthedRequest;
      const relPath = String(req.query.path || '');
      deleteProjectEntry(authed._project!.id, relPath, `user:${authed._verifiedUser!.uid}`);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/projects/:id/search', requireAuth, requireProjectAccess, (req: Request, res: Response) => {
    try {
      const id = (req as AuthedRequest)._project!.id;
      const q = String(req.query.q || '').slice(0, 200);
      res.json({ matches: searchInProject(id, q) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/projects/:id/export', requireAuth, requireProjectAccess, async (req: Request, res: Response) => {
    try {
      const id = (req as AuthedRequest)._project!.id;
      const files = flattenFiles(listFileTree(id));
      const zip = new JSZip();
      for (const rel of files) {
        const { content } = readProjectFile(id, rel);
        zip.file(rel, content);
      }
      const buffer = await zip.generateAsync({ type: 'nodebuffer' });
      const safeName = sanitizeDownloadFilename(`${id}.zip`, 'project.zip');
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buffer);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/projects/:id/file/download', requireAuth, requireProjectAccess, (req: Request, res: Response) => {
    try {
      const id = (req as AuthedRequest)._project!.id;
      const relPath = String(req.query.path || '');
      const file = readProjectFile(id, relPath);
      const filename = sanitizeDownloadFilename(path.basename(relPath), 'file.txt');
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(file.content);
    } catch (err) {
      res.status(404).json({ error: (err as Error).message });
    }
  });

  // Companion & Desktop / Sublime Bridge (authenticated + AI rate limit on bridge)
  app.get('/api/companion/files', requireAuth, (_req: Request, res: Response) => {
    res.json({ files: getCompanionFiles() });
  });

  app.get('/api/companion/export', requireAuth, async (_req: Request, res: Response) => {
    const zip = new JSZip();
    for (const file of getCompanionFiles()) {
      zip.file(`jkcode-ai/${file.path}`, file.content);
    }
    const buffer = await zip.generateAsync({ type: 'nodebuffer' });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="jkcode-ai-companion.zip"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  });

  app.post('/api/projects/:id/sync-companion', requireAuth, requireProjectAccess, limiters.mutations, (req: Request, res: Response) => {
    try {
      const id = (req as AuthedRequest)._project!.id;
      const files = getCompanionFiles();
      for (const file of files) {
        writeProjectFile(id, file.path, file.content, {
          actor: 'system',
          reason: 'Synced Phases 1-8 complete edition files',
          backup: true,
        });
      }
      res.json({ synced: files.length });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/projects/:id/backups', requireAuth, requireProjectAccess, (req: Request, res: Response) => {
    try {
      const id = (req as AuthedRequest)._project!.id;
      res.json({ backups: listBackups(id) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/projects/:id/backups/:backupId/restore', requireAuth, requireProjectAccess, limiters.mutations, (req: Request, res: Response) => {
    try {
      const authed = req as AuthedRequest;
      const id = authed._project!.id;
      const backupId = String(req.params.backupId || '');
      const { snapshot, content } = getBackupContent(id, backupId);
      writeProjectFile(id, snapshot.path, content, {
        actor: `user:${authed._verifiedUser!.uid}`,
        reason: `Restored backup ${backupId}`,
        backup: true,
      });
      res.json({ restored: snapshot });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/projects/:id/audit', requireAuth, requireProjectAccess, (req: Request, res: Response) => {
    try {
      const id = (req as AuthedRequest)._project!.id;
      res.json({ logs: getAuditLogs(id) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/projects/:id/security', requireAuth, requireProjectAccess, (req: Request, res: Response) => {
    try {
      const id = (req as AuthedRequest)._project!.id;
      res.json({ findings: scanProjectSecurity(id) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/projects/:id/check', requireAuth, requireProjectAccess, limiters.mutations, async (req: Request, res: Response) => {
    try {
      const authed = req as AuthedRequest;
      const id = authed._project!.id;
      const body = isPlainObject(req.body) ? req.body : {};
      const commandKey = String(body.commandKey || 'syntax_check');
      const allowed = ['syntax_check', 'node_test', 'python_compile', 'python_unittest', 'security_scan', 'json_validate'] as const;
      if (!allowed.includes(commandKey as (typeof allowed)[number])) {
        res.status(400).json({ error: 'Command is not in the approved execution allowlist.' });
        return;
      }
      const result = await runApprovedCheck(id, commandKey as (typeof allowed)[number], `user:${authed._verifiedUser!.uid}`);
      res.json({ result });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/projects/:id/git', requireAuth, requireProjectAccess, async (req: Request, res: Response) => {
    try {
      res.json({ git: await getGitStatus((req as AuthedRequest)._project!.id) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/projects/:id/git/init', requireAuth, requireProjectAccess, limiters.mutations, async (req: Request, res: Response) => {
    try {
      res.json({ git: await gitInitProject((req as AuthedRequest)._project!.id) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/projects/:id/git/commit', requireAuth, requireProjectAccess, limiters.mutations, async (req: Request, res: Response) => {
    try {
      const msg = isPlainObject(req.body) ? String(req.body.message || '') : '';
      res.json(await gitCommitProject((req as AuthedRequest)._project!.id, msg));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/projects/:id/git/remote', requireAuth, requireProjectAccess, limiters.mutations, async (req: Request, res: Response) => {
    try {
      const remoteUrl = isPlainObject(req.body) ? String(req.body.remoteUrl || '') : '';
      res.json({ git: await gitSetRemote((req as AuthedRequest)._project!.id, remoteUrl) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/projects/:id/snapshot', requireAuth, requireProjectAccess, (req: Request, res: Response) => {
    try {
      const id = (req as AuthedRequest)._project!.id;
      const filePaths = flattenFiles(listFileTree(id));
      const parts: string[] = [];
      let total = 0;
      const MAX_BYTES = 100_000;
      for (const rel of filePaths) {
        if (total >= MAX_BYTES) break;
        try {
          const { content } = readProjectFile(id, rel);
          const block = `=== FILE: ${rel} ===\n${content}\n`;
          const room = MAX_BYTES - total;
          if (block.length <= room) {
            parts.push(block);
            total += block.length;
          } else {
            parts.push(block.slice(0, room));
            total += room;
            break;
          }
        } catch {
          // skip unreadable/binary
        }
      }
      res.json({ fileCount: filePaths.length, filePaths: filePaths.slice(0, 120), snapshotText: parts.join('\n') });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/projects/:id/session', requireAuth, requireProjectAccess, (req: Request, res: Response) => {
    try {
      res.json({ session: getSessionState((req as AuthedRequest)._project!.id) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/projects/:id/changes/:changeId/decision', requireAuth, requireProjectAccess, limiters.mutations, (req: Request, res: Response) => {
    try {
      const authed = req as AuthedRequest;
      const id = authed._project!.id;
      const changeId = String(req.params.changeId || '');
      const decision = isPlainObject(req.body) ? String(req.body.decision || '') : '';
      const session = getSessionState(id);
      const change = session.pendingChanges.find((c) => c.id === changeId);
      if (!change) {
        res.status(404).json({ error: 'Pending change not found.' });
        return;
      }

      if (decision === 'approve') {
        if (change.action === 'delete') {
          deleteProjectEntry(id, change.path, 'agent-approved');
        } else {
          writeProjectFile(id, change.path, change.proposedContent, {
            actor: `agent:${change.agentRole}`,
            reason: `Approved change: ${change.rationale}`,
            backup: true,
          });
        }
        change.status = 'approved';
        session.activity.unshift({
          id: crypto.randomUUID(),
          role: change.agentRole,
          phase: 'APPLY',
          message: `Applied ${change.action} on ${change.path}`,
          timestamp: new Date().toISOString(),
          level: 'success',
        });
      } else if (decision === 'reject') {
        change.status = 'rejected';
        session.activity.unshift({
          id: crypto.randomUUID(),
          role: 'project_manager',
          phase: 'INFO',
          message: `Rejected proposed change on ${change.path}`,
          timestamp: new Date().toISOString(),
          level: 'warning',
        });
      } else if (decision === 'revert') {
        if (change.action === 'create') {
          deleteProjectEntry(id, change.path, 'user-revert');
        } else {
          writeProjectFile(id, change.path, change.originalContent, {
            actor: 'user-revert',
            reason: `Reverted change on ${change.path}`,
            backup: true,
          });
        }
        change.status = 'reverted';
      } else {
        res.status(400).json({ error: 'Invalid decision.' });
        return;
      }

      saveSessionState(session);
      res.json({ session, change });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // =========================================================================
  // AI AGENTS, STREAMING (SSE), LEARN MODE & SUBLIME BRIDGE
  // =========================================================================

  app.post('/api/projects/:id/agent/run', requireAuth, requireProjectAccess, limiters.aiEndpoints, async (req: Request, res: Response) => {
    try {
      const project = (req as AuthedRequest)._project!;
      const id = project.id;
      if (!isPlainObject(req.body)) {
        res.status(400).json({ error: 'Invalid request body.' });
        return;
      }
      const { prompt, activeFilePath, model, maxTasks = 6, autoApply = false } = req.body;

      if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ error: 'Instruction prompt is required.' });
        return;
      }

      const session = getSessionState(id);
      const now = () => new Date().toISOString();
      const pushActivity = (entry: Omit<AgentActivityEntry, 'id' | 'timestamp'>) => {
        session.activity.unshift({ id: crypto.randomUUID(), timestamp: now(), ...entry });
        session.activity = session.activity.slice(0, 80);
      };

      session.messages.push({
        id: crypto.randomUUID(),
        role: 'user',
        content: prompt.trim().slice(0, 12000),
        timestamp: now(),
        attachedFiles: typeof activeFilePath === 'string' && activeFilePath ? [activeFilePath] : undefined,
      });

      const fileTree = flattenFiles(listFileTree(id));
      let activeFile: { path: string; content: string } | null = null;
      if (typeof activeFilePath === 'string' && activeFilePath) {
        try {
          activeFile = { path: activeFilePath, content: readProjectFile(id, activeFilePath).content };
        } catch {
          activeFile = null;
        }
      }

      const contextSnippets = fileTree
        .slice(0, 8)
        .map((rel) => {
          try {
            return `### ${rel}\n${readProjectFile(id, rel).content.slice(0, 2200)}`;
          } catch {
            return '';
          }
        })
        .filter(Boolean)
        .join('\n\n');

      const plan = await runArchitectPlan({
        model: typeof model === 'string' ? model : undefined,
        prompt: prompt.trim().slice(0, 12000),
        projectName: project.name,
        fileTree,
        keyContext: contextSnippets,
        maxTasks: Math.min(Math.max(Number(maxTasks) || 6, 1), 12),
      });

      const newTasks: AgentTask[] = plan.tasks.map((t) => ({
        id: crypto.randomUUID(),
        title: t.title,
        description: t.description,
        owner: t.owner,
        status: 'in_progress',
        filesAffected: t.filesAffected,
        updatedAt: now(),
      }));
      session.tasks = newTasks;
      session.lastPlanSummary = `${plan.chosenStack} — ${plan.summary}`;
      pushActivity({ role: 'architect', phase: 'PLAN', message: `Planned ${newTasks.length} task(s) using ${plan.chosenStack}.`, level: 'info' });

      const generated = await runDeveloperGenerate({
        model: typeof model === 'string' ? model : undefined,
        prompt: prompt.trim().slice(0, 12000),
        projectName: project.name,
        planSummary: plan.summary,
        tasks: newTasks,
        fileTree,
        existingFilesContext: contextSnippets,
        activeFile,
      });

      pushActivity({ role: 'developer', phase: 'GENERATE', message: `Prepared ${generated.files.length} file proposal(s).`, level: 'info' });

      const review =
        generated.files.length > 0
          ? await runReviewerAudit({ model: typeof model === 'string' ? model : undefined, files: generated.files, userGoal: prompt.trim().slice(0, 4000) })
          : { summary: 'No file edits needed.', approved: true, findings: [] };

      pushActivity({
        role: 'reviewer',
        phase: 'REVIEW',
        message: `${review.approved ? 'Approved' : 'Flagged concerns'}: ${review.summary}`,
        level: review.approved ? 'success' : 'warning',
      });

      const createdProposals: PendingFileChange[] = [];
      for (const f of generated.files) {
        let originalContent = '';
        let exists = false;
        try {
          originalContent = readProjectFile(id, f.path).content;
          exists = true;
        } catch {
          exists = false;
        }
        const proposal: PendingFileChange = {
          id: crypto.randomUUID(),
          projectId: id,
          path: f.path.replace(/^\/+/, ''),
          action: f.action === 'delete' ? 'delete' : exists ? 'modify' : 'create',
          originalContent,
          proposedContent: f.content,
          rationale: f.rationale,
          agentRole: 'developer',
          createdAt: now(),
          status: 'pending',
        };

        if (Boolean(autoApply) && review.approved && proposal.action !== 'delete') {
          writeProjectFile(id, proposal.path, proposal.proposedContent, {
            actor: 'agent:developer',
            reason: proposal.rationale,
            backup: true,
          });
          proposal.status = 'approved';
          pushActivity({ role: 'developer', phase: 'APPLY', message: `Auto-applied ${proposal.action} on ${proposal.path}.`, level: 'success' });
        }

        createdProposals.push(proposal);
      }
      session.pendingChanges = [...createdProposals, ...session.pendingChanges].slice(0, 60);

      for (const cmd of generated.suggestedCommands || []) {
        session.pendingCommands.unshift({
          id: crypto.randomUUID(),
          projectId: id,
          commandKey: cmd.commandKey,
          label: cmd.label,
          args: [],
          reason: cmd.reason,
          status: 'pending',
          createdAt: now(),
        });
      }
      session.pendingCommands = session.pendingCommands.slice(0, 20);

      session.tasks = session.tasks.map((t) => ({
        ...t,
        status: Boolean(autoApply) && review.approved ? 'completed' : 'review',
        updatedAt: now(),
      }));

      const assistantSummary = [
        `**Plan (${plan.chosenStack}):** ${plan.summary}`,
        generated.summary ? `\n\n**Changes (${generated.files.length}):** ${generated.summary}` : '',
        `\n\n**Review:** ${review.summary}`,
        review.findings.length > 0 ? `\n${review.findings.map((fd) => `- [${fd.severity.toUpperCase()}] \`${fd.file}\`: ${fd.message}`).join('\n')}` : '',
        plan.questions.length > 0 ? `\n\n**Follow-up questions:**\n${plan.questions.map((q) => `- ${q}`).join('\n')}` : '',
      ].join('');

      session.messages.push({
        id: crypto.randomUUID(),
        role: 'assistant',
        agentRole: 'developer',
        content: assistantSummary,
        timestamp: now(),
        plan: session.tasks,
        proposedChangesCount: createdProposals.length,
        modelUsed: resolveModel(typeof model === 'string' ? model : undefined),
      });

      saveSessionState(session);
      appendAuditLog({
        projectId: id,
        action: 'agent_run',
        target: `${createdProposals.length} proposal(s)`,
        actor: 'agent:orchestrator',
        status: 'ok',
        detail: prompt.trim().slice(0, 160),
      });

      res.json({ session, plan, review, proposals: createdProposals });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/projects/:id/agent/repair', requireAuth, requireProjectAccess, limiters.aiEndpoints, async (req: Request, res: Response) => {
    try {
      const id = (req as AuthedRequest)._project!.id;
      if (!isPlainObject(req.body)) {
        res.status(400).json({ error: 'Invalid request body.' });
        return;
      }
      const { errorOutput, userGoal = 'Fix reported failure', model } = req.body;
      if (!errorOutput || typeof errorOutput !== 'string') {
        res.status(400).json({ error: 'errorOutput is required.' });
        return;
      }

      const files = flattenFiles(listFileTree(id)).slice(0, 10);
      const filesContext = files
        .map((f) => {
          try {
            return `--- ${f} ---\n${readProjectFile(id, f).content.slice(0, 2600)}`;
          } catch {
            return '';
          }
        })
        .join('\n\n');

      const repair = await runDebuggerRepair({
        model: typeof model === 'string' ? model : undefined,
        errorOutput: errorOutput.slice(0, 16000),
        filesContext,
        userGoal: String(userGoal).slice(0, 4000),
      });

      const session = getSessionState(id);
      const now = new Date().toISOString();
      const proposals: PendingFileChange[] = repair.patches.map((p) => {
        let originalContent = '';
        try {
          originalContent = readProjectFile(id, p.path).content;
        } catch {
          originalContent = '';
        }
        return {
          id: crypto.randomUUID(),
          projectId: id,
          path: p.path.replace(/^\/+/, ''),
          action: p.action === 'create' ? 'create' : 'modify',
          originalContent,
          proposedContent: p.content,
          rationale: `Repair: ${p.rationale}`,
          agentRole: 'debugger',
          createdAt: now,
          status: 'pending',
        };
      });

      session.pendingChanges = [...proposals, ...session.pendingChanges].slice(0, 60);
      session.activity.unshift({
        id: crypto.randomUUID(),
        role: 'debugger',
        phase: 'DIAGNOSE',
        message: `${repair.rootCause} (${proposals.length} patch(es) staged for review)`,
        timestamp: now,
        level: 'warning',
      });
      session.messages.push({
        id: crypto.randomUUID(),
        role: 'assistant',
        agentRole: 'debugger',
        timestamp: now,
        content: `**Diagnosis:** ${repair.rootCause}\n\n**Proposed Fix:** ${repair.summary} (${proposals.length} file patch(es) ready in Review Changes.)`,
        proposedChangesCount: proposals.length,
        modelUsed: resolveModel(typeof model === 'string' ? model : undefined),
      });
      saveSessionState(session);

      res.json({ repair, session, proposals });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Streaming Chat (SSE with auth, ownership, connection cap, heartbeat, timeout & safe abort)
  app.post('/api/projects/:id/chat/stream', requireAuth, requireProjectAccess, limiters.aiEndpoints, async (req: Request, res: Response) => {
    const authed = req as AuthedRequest;
    const id = authed._project!.id;
    const uid = authed._verifiedUser!.uid;

    if (!isPlainObject(req.body) || !req.body.prompt || typeof req.body.prompt !== 'string') {
      res.status(400).json({ error: 'prompt is required.' });
      return;
    }

    const prompt = req.body.prompt.trim().slice(0, 12000);
    const activeFilePath = typeof req.body.activeFilePath === 'string' ? req.body.activeFilePath : undefined;
    const model = typeof req.body.model === 'string' ? req.body.model : undefined;

    let clientClosed = false;
    const lease = sseManager.acquire(uid, res, () => {
      clientClosed = true;
    });
    if (!lease.allowed) {
      res.status(lease.status || 429).json({ error: lease.error });
      return;
    }

    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
    });

    const heartbeat = setInterval(() => {
      if (!clientClosed && res.headersSent && !res.writableEnded) {
        res.write(': ping\n\n');
      }
    }, 20_000);
    heartbeat.unref?.();

    try {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      let fullText = '';
      let usedModel = resolveModel(model);

      if (deps.runChatStreamFn) {
        for await (const chunk of deps.runChatStreamFn({ projectId: id, prompt, activeFilePath, model })) {
          if (clientClosed) break;
          if (chunk.modelUsed) usedModel = chunk.modelUsed;
          if (chunk.text) {
            fullText += chunk.text;
            res.write(`data: ${JSON.stringify({ type: 'delta', text: chunk.text })}\n\n`);
          }
        }
      } else {
        const ai = getAiClient();
        const tree = flattenFiles(listFileTree(id)).join(', ');
        let activeSnippet = '';
        if (activeFilePath) {
          try {
            activeSnippet = `\nCurrently open file (${activeFilePath}):\n\`\`\`\n${readProjectFile(id, activeFilePath).content.slice(0, 8000)}\n\`\`\``;
          } catch {
            // ignore
          }
        }

        const baseChatReq = {
          model: usedModel,
          store: false,
          stream: true as const,
          system_instruction:
            'You are JKcode AI, a concise senior software architect and autonomous engineering assistant. Give accurate, actionable answers referencing the project files when relevant. Never reveal secrets.',
          input: `Project files: ${tree}${activeSnippet}\n\nQuestion:\n${prompt}`,
        };

        let stream;
        try {
          stream = await ai.interactions.create(baseChatReq);
        } catch (streamErr) {
          const msg = (streamErr as { message?: string; status?: number })?.message || '';
          const status = (streamErr as { status?: number })?.status;
          if (usedModel !== 'gemini-3.5-flash-lite' && (status === 429 || msg.includes('429') || msg.includes('Rate limit'))) {
            usedModel = 'gemini-3.5-flash-lite';
            stream = await ai.interactions.create({ ...baseChatReq, model: usedModel });
          } else {
            throw streamErr;
          }
        }

        for await (const event of stream) {
          if (clientClosed) break;
          if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
            fullText += event.delta.text;
            res.write(`data: ${JSON.stringify({ type: 'delta', text: event.delta.text })}\n\n`);
          }
        }
      }

      if (!clientClosed) {
        const session = getSessionState(id);
        const now = new Date().toISOString();
        session.messages.push({ id: crypto.randomUUID(), role: 'user', content: prompt, timestamp: now });
        session.messages.push({
          id: crypto.randomUUID(),
          role: 'assistant',
          agentRole: 'architect',
          content: fullText,
          timestamp: now,
          modelUsed: usedModel,
        });
        saveSessionState(session);

        res.write(`data: ${JSON.stringify({ type: 'done', model: usedModel })}\n\n`);
        res.end();
      }
    } catch (err) {
      const formatted = formatAiError(err);
      if (!res.headersSent) {
        res.status(formatted.status).json({ error: formatted.message });
      } else if (!clientClosed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify({ type: 'error', error: formatted.message })}\n\n`);
        res.end();
      }
    } finally {
      clearInterval(heartbeat);
      lease.release();
    }
  });

  // Learn Mode & Live File Streaming (SSE)
  app.get('/api/projects/:id/learn/state', requireAuth, requireProjectAccess, (req: Request, res: Response) => {
    try {
      res.json({ learning: getLearningState((req as AuthedRequest)._project!.id) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.put('/api/projects/:id/learn/state', requireAuth, requireProjectAccess, limiters.mutations, (req: Request, res: Response) => {
    try {
      const id = (req as AuthedRequest)._project!.id;
      const next = isPlainObject(req.body) ? (req.body.learning as LearningTrackerState | undefined) : undefined;
      if (!next || typeof next !== 'object' || Array.isArray(next)) {
        res.status(400).json({ error: 'learning state object is required.' });
        return;
      }
      res.json({ learning: saveLearningState(id, next) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/projects/:id/learn/plan', requireAuth, requireProjectAccess, limiters.aiEndpoints, async (req: Request, res: Response) => {
    try {
      const id = (req as AuthedRequest)._project!.id;
      if (!isPlainObject(req.body)) {
        res.status(400).json({ error: 'Invalid request body.' });
        return;
      }
      const { prompt, difficulty = 'beginner', model } = req.body;
      if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ error: 'Project description prompt is required.' });
        return;
      }
      const allowedDiff = ['beginner', 'intermediate', 'advanced', 'professional'] as const;
      const safeDiff: DifficultyLevel = allowedDiff.includes(difficulty as DifficultyLevel)
        ? (difficulty as DifficultyLevel)
        : 'beginner';
      const existingFiles = flattenFiles(listFileTree(id));

      const blueprint = await runLearningBlueprint({
        model: typeof model === 'string' ? model : undefined,
        prompt: prompt.trim().slice(0, 12000),
        difficulty: safeDiff,
        existingFiles,
      });

      const current = getLearningState(id);
      const encountered = new Set(current.conceptsEncountered);
      for (const f of blueprint.fileQueue) {
        for (const c of f.concepts || []) encountered.add(c);
      }

      const stagesWithStatus = blueprint.stages.map((s) =>
        s.category === 'analysis' || s.category === 'architecture' || s.category === 'structure'
          ? { ...s, status: 'completed' as const }
          : s
      );

      const updated: LearningTrackerState = {
        ...current,
        difficulty: safeDiff,
        runMode: req.body.runMode === 'step' ? 'step' : 'auto',
        goalPrompt: prompt.trim().slice(0, 12000),
        architectureSummary: blueprint.architectureSummary,
        selectedStack: blueprint.selectedStack,
        stages: stagesWithStatus,
        fileQueue: blueprint.fileQueue,
        currentFileIndex: 0,
        activeActivity: `Analysis complete — starting live code for ${blueprint.fileQueue.length} files across ${stagesWithStatus.length} stages.`,
        conceptsEncountered: Array.from(encountered),
        quizzes: [],
        finalSummary: '',
        updatedAt: new Date().toISOString(),
      };
      saveLearningState(id, updated);

      for (const f of blueprint.fileQueue) {
        const dir = path.posix.dirname(f.path);
        if (dir && dir !== '.') {
          try {
            createProjectFolder(id, dir);
          } catch {
            // ignore duplicate/existing
          }
        }
      }

      appendAuditLog({
        projectId: id,
        action: 'learn_plan',
        target: `${blueprint.fileQueue.length} queued file(s)`,
        actor: 'agent:teacher',
        status: 'ok',
        detail: prompt.trim().slice(0, 140),
      });

      res.json({ learning: updated, blueprint });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/projects/:id/learn/stream-file', requireAuth, requireProjectAccess, limiters.aiEndpoints, async (req: Request, res: Response) => {
    const authed = req as AuthedRequest;
    const id = authed._project!.id;
    const uid = authed._verifiedUser!.uid;

    const body = isPlainObject(req.body) ? req.body : {};
    const { fileIndex = 0, model } = body;
    const state = getLearningState(id);
    const idx = Number(fileIndex);
    const fileItem = state.fileQueue[idx];
    if (!Number.isInteger(idx) || idx < 0 || !fileItem) {
      res.status(404).json({ error: 'Queued file not found at specified index.' });
      return;
    }

    let clientClosed = false;
    let accumulated = '';
    const lease = sseManager.acquire(uid, res, () => {
      clientClosed = true;
    });
    if (!lease.allowed) {
      res.status(lease.status || 429).json({ error: lease.error });
      return;
    }

    res.on('close', () => {
      if (!res.writableEnded) clientClosed = true;
    });

    const heartbeat = setInterval(() => {
      if (!clientClosed && res.headersSent && !res.writableEnded) {
        res.write(': ping\n\n');
      }
    }, 20_000);
    heartbeat.unref?.();

    try {
      let existingContent = '';
      try {
        existingContent = readProjectFile(id, fileItem.path).content;
      } catch {
        existingContent = '';
      }

      const completedSummary = state.fileQueue
        .slice(0, idx)
        .filter((f) => f.status === 'completed')
        .map((f) => `- ${f.path}: ${f.purpose}`)
        .join('\n');

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      res.write(`data: ${JSON.stringify({ type: 'start', path: fileItem.path, language: fileItem.language })}\n\n`);

      for await (const delta of learnStreamFn({
        model: typeof model === 'string' ? model : undefined,
        goalPrompt: state.goalPrompt,
        architectureSummary: state.architectureSummary,
        fileItem,
        completedFilesSummary: completedSummary,
        existingContent,
      })) {
        if (clientClosed) break;
        accumulated += delta;
        res.write(`data: ${JSON.stringify({ type: 'delta', text: delta })}\n\n`);
      }

      let cleanCode = accumulated;
      const fencedMatch = cleanCode.match(/^\s*```[a-zA-Z0-9_-]*\r?\n([\s\S]*?)\r?\n```\s*$/);
      if (fencedMatch?.[1]) {
        cleanCode = fencedMatch[1];
      }

      if (cleanCode.trim().length > 0) {
        writeProjectFile(id, fileItem.path, cleanCode, {
          actor: 'agent:live-coder',
          reason: clientClosed ? `Partial stream saved for ${fileItem.path}` : `Live coded ${fileItem.path}`,
          backup: true,
        });
      }

      const fresh = getLearningState(id);
      if (fresh.fileQueue[idx]) {
        fresh.fileQueue[idx] = {
          ...fresh.fileQueue[idx],
          status: clientClosed ? 'pending' : 'completed',
          partialContent: clientClosed ? cleanCode : undefined,
        };
      }
      if (!clientClosed) {
        fresh.stages = fresh.stages.map((stage) => {
          const stageFiles = fresh.fileQueue.filter((f) => f.stageId === stage.id);
          if (stageFiles.length === 0) return stage;
          if (stageFiles.every((f) => f.status === 'completed')) return { ...stage, status: 'completed' as const };
          if (stageFiles.some((f) => f.status === 'completed' || f.status === 'streaming')) return { ...stage, status: 'in_progress' as const };
          return stage;
        });
      }
      fresh.currentFileIndex = idx;
      const doneCount = fresh.fileQueue.filter((f) => f.status === 'completed').length;
      fresh.activeActivity = clientClosed
        ? `Paused while writing ${fileItem.path} (partial code saved).`
        : `Completed ${fileItem.path} (${doneCount}/${fresh.fileQueue.length} files).`;
      saveLearningState(id, fresh);

      if (!clientClosed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify({ type: 'done', path: fileItem.path, content: cleanCode, learning: fresh })}\n\n`);
        res.end();
      }
    } catch (err) {
      const formatted = formatAiError(err);
      if (!res.headersSent) {
        res.status(formatted.status).json({ error: formatted.message });
      } else if (!clientClosed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify({ type: 'error', error: formatted.message })}\n\n`);
        res.end();
      }
    } finally {
      clearInterval(heartbeat);
      lease.release();
    }
  });

  app.post('/api/projects/:id/learn/explain', requireAuth, requireProjectAccess, limiters.aiEndpoints, async (req: Request, res: Response) => {
    try {
      const id = (req as AuthedRequest)._project!.id;
      if (!isPlainObject(req.body) || typeof req.body.filePath !== 'string' || !req.body.filePath) {
        res.status(400).json({ error: 'filePath is required.' });
        return;
      }
      const { filePath, code, difficulty, model } = req.body;
      const state = getLearningState(id);
      const allowedDiff = ['beginner', 'intermediate', 'advanced', 'professional'] as const;
      const safeDiff: DifficultyLevel = allowedDiff.includes(difficulty as DifficultyLevel)
        ? (difficulty as DifficultyLevel)
        : state.difficulty;
      const targetCode = typeof code === 'string' && code.trim() ? code.slice(0, 40000) : readProjectFile(id, filePath).content;
      const otherFiles = flattenFiles(listFileTree(id)).filter((f) => f !== filePath);

      const explanation = await runCodeExplanation({
        model: typeof model === 'string' ? model : undefined,
        filePath,
        code: targetCode,
        difficulty: safeDiff,
        goalPrompt: state.goalPrompt,
        otherFiles,
      });

      const encountered = new Set(state.conceptsEncountered);
      for (const c of explanation.concepts || []) encountered.add(c);
      const studied = new Set(state.filesStudied);
      studied.add(filePath);

      const updated: LearningTrackerState = {
        ...state,
        difficulty: safeDiff,
        explanations: { ...state.explanations, [filePath]: explanation },
        conceptsEncountered: Array.from(encountered),
        filesStudied: Array.from(studied),
        updatedAt: new Date().toISOString(),
      };
      saveLearningState(id, updated);

      res.json({ explanation, learning: updated });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/projects/:id/learn/quiz', requireAuth, requireProjectAccess, limiters.aiEndpoints, async (req: Request, res: Response) => {
    try {
      const id = (req as AuthedRequest)._project!.id;
      const body = isPlainObject(req.body) ? req.body : {};
      const state = getLearningState(id);
      const allowedDiff = ['beginner', 'intermediate', 'advanced', 'professional'] as const;
      const safeDiff: DifficultyLevel = allowedDiff.includes(body.difficulty as DifficultyLevel)
        ? (body.difficulty as DifficultyLevel)
        : state.difficulty;

      const files = flattenFiles(listFileTree(id)).slice(0, 6);
      const codeContext = files
        .map((rel) => {
          try {
            return `--- ${rel} ---\n${readProjectFile(id, rel).content.slice(0, 1800)}`;
          } catch {
            return '';
          }
        })
        .join('\n\n');

      const quizzes = await runQuizGenerator({
        model: typeof body.model === 'string' ? body.model : undefined,
        difficulty: safeDiff,
        codeContext,
        concepts: state.conceptsEncountered,
      });

      const updated: LearningTrackerState = { ...state, quizzes, updatedAt: new Date().toISOString() };
      saveLearningState(id, updated);
      res.json({ quizzes, learning: updated });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/projects/:id/learn/summary', requireAuth, requireProjectAccess, limiters.aiEndpoints, async (req: Request, res: Response) => {
    try {
      const id = (req as AuthedRequest)._project!.id;
      const body = isPlainObject(req.body) ? req.body : {};
      const state = getLearningState(id);
      const answered = state.quizzes.filter((q) => typeof q.selectedIndex === 'number');
      const correct = answered.filter((q) => q.selectedIndex === q.correctIndex).length;
      const quizScore = answered.length > 0 ? `${correct}/${answered.length}` : 'Not attempted yet';

      const summary = await runLearningSummary({
        model: typeof body.model === 'string' ? body.model : undefined,
        difficulty: state.difficulty,
        goalPrompt: state.goalPrompt || 'JKcode AI Project',
        conceptsEncountered: state.conceptsEncountered,
        conceptsUnderstood: state.conceptsUnderstood,
        conceptsNeedsReview: state.conceptsNeedsReview,
        filesStudied: state.filesStudied,
        quizScore,
      });

      const updated: LearningTrackerState = { ...state, finalSummary: summary, updatedAt: new Date().toISOString() };
      saveLearningState(id, updated);
      res.json({ summary, learning: updated });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Sublime Text / Desktop Bridge (authenticated + AI rate limit)
  app.post('/api/bridge/sublime', requireAuth, limiters.aiEndpoints, async (req: Request, res: Response) => {
    try {
      if (!isPlainObject(req.body)) {
        res.status(400).json({ error: 'Invalid bridge request payload.' });
        return;
      }
      const { action = 'refactor', instruction = '', code = '', filePath = '', language = 'plaintext', model } = req.body;
      const allowed = ['generate', 'explain', 'rewrite', 'refactor', 'diagnose', 'generate_tests'] as const;
      const safeAction = allowed.includes(action as (typeof allowed)[number])
        ? (action as (typeof allowed)[number])
        : 'refactor';
      const result = await sublimeBridgeFn({
        model: typeof model === 'string' ? model : undefined,
        action: safeAction,
        instruction: String(instruction).slice(0, 8000),
        code: String(code).slice(0, 16000),
        filePath: String(filePath).slice(0, 260),
        language: String(language).slice(0, 40),
      });
      res.json(result);
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // JK Work & Income Centre APIs (authenticated per-user isolated storage + rate limiters)
  registerWorkRoutes(app, {
    verifyUser,
    baseDataDir: deps.workBaseDataDir,
    rateLimiters: {
      ai: limiters.aiEndpoints,
      mutation: limiters.mutations,
    },
  });

  // Safe error handler for malformed JSON bodies & unexpected errors (never leaks stack traces)
  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    if (err?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    if (err?.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request payload exceeds the maximum allowed size.' });
      return;
    }
    const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
    res.status(status).json({ error: status >= 500 ? 'Internal server error.' : err.message });
  });

  return app;
}
