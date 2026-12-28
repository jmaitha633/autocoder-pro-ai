import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import JSZip from 'jszip';
import { createServer as createViteServer } from 'vite';
import {
  formatAiError,
  getAiClient,
  isAiConfigured,
  resolveModel,
  runArchitectPlan,
  runDebuggerRepair,
  runDeveloperGenerate,
  runReviewerAudit,
  runSublimeBridgeAction,
} from './server/ai.ts';
import { getCompanionFiles } from './server/companion.ts';
import {
  detectCapabilities,
  getGitStatus,
  gitCommitProject,
  gitInitProject,
  runApprovedCheck,
  scanProjectSecurity,
} from './server/sandbox.ts';
import {
  appendAuditLog,
  createProject,
  createProjectFolder,
  deleteProjectEntry,
  flattenFiles,
  getAuditLogs,
  getBackupContent,
  getProject,
  getSessionState,
  listBackups,
  listFileTree,
  listProjects,
  readProjectFile,
  renameProjectEntry,
  saveSessionState,
  searchInProject,
  validateProjectId,
  writeProjectFile,
} from './server/workspace.ts';
import type { AgentActivityEntry, AgentTask, PendingFileChange } from './src/types/ide.ts';

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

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

  // Runtime error & console forwarding bridge back to AutoCoder Pro IDE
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  // System capabilities & safe environment config (never exposes secrets)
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

  // Projects CRUD
  app.get('/api/projects', (_req: Request, res: Response) => {
    res.json({ projects: listProjects() });
  });

  app.post('/api/projects', (req: Request, res: Response) => {
    try {
      const { name, description = '', stack = 'HTML / CSS / JS', defaultLanguage = 'javascript', template = 'web' } = req.body || {};
      if (!name || typeof name !== 'string' || !name.trim()) {
        res.status(400).json({ error: 'Project name is required.' });
        return;
      }
      const allowedTemplates = ['blank', 'web', 'python_api', 'phase1_desktop'] as const;
      const safeTemplate = allowedTemplates.includes(template) ? template : 'web';
      const project = createProject({
        name: name.trim().slice(0, 80),
        description: String(description).slice(0, 300),
        stack: String(stack).slice(0, 80),
        defaultLanguage: String(defaultLanguage).slice(0, 32),
        template: safeTemplate,
      });
      res.status(201).json({ project });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Project files & tree
  app.get('/api/projects/:id/tree', (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
      res.json({ tree: listFileTree(id), project: getProject(id) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/projects/:id/file', (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
      const relPath = String(req.query.path || '');
      const file = readProjectFile(id, relPath);
      res.json({ path: relPath, ...file });
    } catch (err) {
      res.status(404).json({ error: (err as Error).message });
    }
  });

  app.put('/api/projects/:id/file', (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
      const { path: relPath, content, reason, backup } = req.body || {};
      if (typeof relPath !== 'string' || typeof content !== 'string') {
        res.status(400).json({ error: 'path and content strings are required.' });
        return;
      }
      const saved = writeProjectFile(id, relPath, content, {
        actor: 'user',
        reason: reason || 'Manual edit',
        backup: backup !== false,
      });
      res.json({ saved });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/projects/:id/folder', (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
      const { path: relPath } = req.body || {};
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

  app.post('/api/projects/:id/rename', (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
      const { from, to } = req.body || {};
      if (typeof from !== 'string' || typeof to !== 'string') {
        res.status(400).json({ error: 'from and to paths are required.' });
        return;
      }
      renameProjectEntry(id, from, to);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/projects/:id/entry', (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
      const relPath = String(req.query.path || '');
      deleteProjectEntry(id, relPath);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/projects/:id/search', (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
      const q = String(req.query.q || '');
      res.json({ matches: searchInProject(id, q) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Live Preview bundler endpoint
  app.get('/api/preview/:id', (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
      const html = buildInlinePreviewHtml(id);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(html);
    } catch {
      res
        .status(404)
        .setHeader('Content-Type', 'text/html; charset=utf-8')
        .send('<html><body style="font-family:sans-serif;padding:24px;background:#0f172a;color:#cbd5e1;">No <code>index.html</code> found in this project yet. Switch to a web project or ask the AI assistant to build a web interface.</body></html>');
    }
  });

  // Export project as real downloadable ZIP
  app.get('/api/projects/:id/export', async (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
      const files = flattenFiles(listFileTree(id));
      const zip = new JSZip();
      for (const rel of files) {
        const { content } = readProjectFile(id, rel);
        zip.file(rel, content);
      }
      const buffer = await zip.generateAsync({ type: 'nodebuffer' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${id}.zip"`);
      res.send(buffer);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Companion Pack (PySide6 Desktop + FastAPI + Sublime Plugin + Tests)
  app.get('/api/companion/files', (_req: Request, res: Response) => {
    res.json({ files: getCompanionFiles() });
  });

  app.get('/api/companion/export', async (_req: Request, res: Response) => {
    const zip = new JSZip();
    for (const file of getCompanionFiles()) {
      zip.file(`autocoder-pro-ai/${file.path}`, file.content);
    }
    const buffer = await zip.generateAsync({ type: 'nodebuffer' });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="autocoder-pro-ai-companion.zip"');
    res.send(buffer);
  });

  app.post('/api/projects/:id/sync-companion', (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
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

  // Backups & History
  app.get('/api/projects/:id/backups', (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
      res.json({ backups: listBackups(id) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/projects/:id/backups/:backupId/restore', (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
      const backupId = String(req.params.backupId);
      const { snapshot, content } = getBackupContent(id, backupId);
      writeProjectFile(id, snapshot.path, content, {
        actor: 'user',
        reason: `Restored backup ${backupId}`,
        backup: true,
      });
      res.json({ restored: snapshot });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Audit logs & Security scan
  app.get('/api/projects/:id/audit', (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
      res.json({ logs: getAuditLogs(id) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/projects/:id/security', (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
      res.json({ findings: scanProjectSecurity(id) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Controlled Verification / Test / Command Execution
  app.post('/api/projects/:id/check', async (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
      const commandKey = String(req.body?.commandKey || 'syntax_check');
      const allowed = ['syntax_check', 'node_test', 'python_compile', 'python_unittest', 'security_scan', 'json_validate'] as const;
      if (!allowed.includes(commandKey as (typeof allowed)[number])) {
        res.status(400).json({ error: 'Command is not in the approved execution allowlist.' });
        return;
      }
      const result = await runApprovedCheck(id, commandKey as (typeof allowed)[number], req.body?.actor || 'user');
      res.json({ result });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Git integration
  app.get('/api/projects/:id/git', async (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
      res.json({ git: await getGitStatus(id) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/projects/:id/git/init', async (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
      res.json({ git: await gitInitProject(id) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/projects/:id/git/commit', async (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
      const out = await gitCommitProject(id, req.body?.message || '');
      res.json(out);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Session state (plan, tasks, activity, chat, staged diffs)
  app.get('/api/projects/:id/session', (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
      res.json({ session: getSessionState(id) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Apply / Reject / Revert staged pending file change
  app.post('/api/projects/:id/changes/:changeId/decision', (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
      const changeId = String(req.params.changeId);
      const decision = String(req.body?.decision || '');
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

  // Autonomous Multi-Agent Cycle: PLAN -> GENERATE -> REVIEW -> STAGE/APPLY -> TEST
  app.post('/api/projects/:id/agent/run', async (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
      const {
        prompt,
        activeFilePath,
        model,
        maxTasks = 6,
        autoApply = false,
      } = req.body || {};

      if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ error: 'Instruction prompt is required.' });
        return;
      }

      const project = getProject(id);
      if (!project) {
        res.status(404).json({ error: 'Project not found.' });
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
        content: prompt.trim(),
        timestamp: now(),
        attachedFiles: activeFilePath ? [String(activeFilePath)] : undefined,
      });

      const fileTree = flattenFiles(listFileTree(id));
      let activeFile: { path: string; content: string } | null = null;
      if (activeFilePath) {
        try {
          activeFile = { path: String(activeFilePath), content: readProjectFile(id, String(activeFilePath)).content };
        } catch {
          activeFile = null;
        }
      }

      const contextSnippets = fileTree
        .slice(0, 8)
        .map((rel) => {
          try {
            const { content } = readProjectFile(id, rel);
            return `### ${rel}\n${content.slice(0, 2200)}`;
          } catch {
            return '';
          }
        })
        .filter(Boolean)
        .join('\n\n');

      // 1. PLAN (Architect Agent)
      const plan = await runArchitectPlan({
        model,
        prompt: prompt.trim(),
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
      pushActivity({
        role: 'architect',
        phase: 'PLAN',
        message: `Planned ${newTasks.length} task(s) using ${plan.chosenStack}.`,
        level: 'info',
      });

      // 2. GENERATE (Developer Agent)
      const generated = await runDeveloperGenerate({
        model,
        prompt: prompt.trim(),
        projectName: project.name,
        planSummary: plan.summary,
        tasks: newTasks,
        fileTree,
        existingFilesContext: contextSnippets,
        activeFile,
      });

      pushActivity({
        role: 'developer',
        phase: 'GENERATE',
        message: `Prepared ${generated.files.length} file proposal(s).`,
        level: 'info',
      });

      // 3. REVIEW (Reviewer Agent)
      const review =
        generated.files.length > 0
          ? await runReviewerAudit({ model, files: generated.files, userGoal: prompt.trim() })
          : { summary: 'No file edits needed.', approved: true, findings: [] };

      pushActivity({
        role: 'reviewer',
        phase: 'REVIEW',
        message: `${review.approved ? 'Approved' : 'Flagged concerns'}: ${review.summary}`,
        level: review.approved ? 'success' : 'warning',
      });

      // 4. STAGE or AUTO-APPLY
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

        if (autoApply && review.approved && proposal.action !== 'delete') {
          writeProjectFile(id, proposal.path, proposal.proposedContent, {
            actor: 'agent:developer',
            reason: proposal.rationale,
            backup: true,
          });
          proposal.status = 'approved';
          pushActivity({
            role: 'developer',
            phase: 'APPLY',
            message: `Auto-applied ${proposal.action} on ${proposal.path}.`,
            level: 'success',
          });
        }

        createdProposals.push(proposal);
      }
      session.pendingChanges = [...createdProposals, ...session.pendingChanges].slice(0, 60);

      // Suggested command approvals (never silently run arbitrary commands!)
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
        status: autoApply && review.approved ? 'completed' : 'review',
        updatedAt: now(),
      }));

      const assistantSummary = [
        `**Plan (${plan.chosenStack}):** ${plan.summary}`,
        generated.summary ? `\n\n**Changes (${generated.files.length}):** ${generated.summary}` : '',
        `\n\n**Review:** ${review.summary}`,
        review.findings.length > 0
          ? `\n${review.findings.map((fd) => `- [${fd.severity.toUpperCase()}] \`${fd.file}\`: ${fd.message}`).join('\n')}`
          : '',
        plan.questions.length > 0
          ? `\n\n**Follow-up questions:**\n${plan.questions.map((q) => `- ${q}`).join('\n')}`
          : '',
      ].join('');

      session.messages.push({
        id: crypto.randomUUID(),
        role: 'assistant',
        agentRole: 'developer',
        content: assistantSummary,
        timestamp: now(),
        plan: session.tasks,
        proposedChangesCount: createdProposals.length,
        modelUsed: resolveModel(model),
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

  // Autonomous Debugger Repair endpoint
  app.post('/api/projects/:id/agent/repair', async (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
      const { errorOutput, userGoal = 'Fix reported failure', model } = req.body || {};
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
        model,
        errorOutput,
        filesContext,
        userGoal,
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
        modelUsed: resolveModel(model),
      });
      saveSessionState(session);

      res.json({ repair, session, proposals });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Streaming Chat (SSE)
  app.post('/api/projects/:id/chat/stream', async (req: Request, res: Response) => {
    try {
      const id = validateProjectId(String(req.params.id));
      const { prompt, activeFilePath, model } = req.body || {};
      if (!prompt || typeof prompt !== 'string') {
        res.status(400).json({ error: 'prompt is required.' });
        return;
      }

      const ai = getAiClient();
      const targetModel = resolveModel(model);
      const tree = flattenFiles(listFileTree(id)).join(', ');
      let activeSnippet = '';
      if (activeFilePath) {
        try {
          activeSnippet = `\nCurrently open file (${activeFilePath}):\n\`\`\`\n${readProjectFile(id, String(activeFilePath)).content.slice(0, 8000)}\n\`\`\``;
        } catch {
          // ignore
        }
      }

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');

      const stream = await ai.interactions.create({
        model: targetModel,
        store: false,
        stream: true,
        system_instruction:
          'You are AutoCoder Pro AI, a concise senior software architect and autonomous engineering assistant. Give accurate, actionable answers referencing the project files when relevant. Never reveal secrets.',
        input: `Project files: ${tree}${activeSnippet}\n\nQuestion:\n${prompt}`,
      });

      let fullText = '';
      for await (const event of stream) {
        if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
          fullText += event.delta.text;
          res.write(`data: ${JSON.stringify({ type: 'delta', text: event.delta.text })}\n\n`);
        }
      }

      const session = getSessionState(id);
      const now = new Date().toISOString();
      session.messages.push({ id: crypto.randomUUID(), role: 'user', content: prompt.trim(), timestamp: now });
      session.messages.push({
        id: crypto.randomUUID(),
        role: 'assistant',
        agentRole: 'architect',
        content: fullText,
        timestamp: now,
        modelUsed: targetModel,
      });
      saveSessionState(session);

      res.write(`data: ${JSON.stringify({ type: 'done', model: targetModel })}\n\n`);
      res.end();
    } catch (err) {
      const formatted = formatAiError(err);
      if (!res.headersSent) {
        res.status(formatted.status).json({ error: formatted.message });
      } else {
        res.write(`data: ${JSON.stringify({ type: 'error', error: formatted.message })}\n\n`);
        res.end();
      }
    }
  });

  // Sublime Text Plugin Bridge Endpoint
  app.post('/api/bridge/sublime', async (req: Request, res: Response) => {
    try {
      const { action = 'refactor', instruction = '', code = '', filePath = '', language = 'plaintext', model } = req.body || {};
      const allowed = ['generate', 'explain', 'rewrite', 'refactor', 'diagnose', 'generate_tests'] as const;
      const safeAction = allowed.includes(action) ? action : 'refactor';
      const result = await runSublimeBridgeAction({
        model,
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

  // Vite Dev Middleware or Static Production Build
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.resolve(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AutoCoder Pro AI listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AutoCoder Pro AI server:', err);
  process.exit(1);
});
