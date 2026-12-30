import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AuditLogEntry,
  BackupSnapshot,
  DevelopmentSessionState,
  FileNode,
  LearningTrackerState,
  ProjectSummary,
  SearchMatch,
  SupportedLanguage,
} from '../src/types/ide.ts';
import { PHASE1_PYTHON_FILES } from './companion.ts';

const BASE_WORKSPACES = path.resolve(process.env.JKCODE_WORKSPACES_DIR || path.join(process.cwd(), 'workspaces'));
const BASE_DATA = path.resolve(process.env.JKCODE_DATA_DIR || path.join(process.cwd(), 'data'));
const BASE_BACKUPS = path.resolve(BASE_DATA, 'backups');
const META_FILE = path.resolve(BASE_DATA, 'projects.json');
const AUDIT_FILE = path.resolve(BASE_DATA, 'audit.json');
const SESSIONS_FILE = path.resolve(BASE_DATA, 'sessions.json');
const LEARNING_FILE = path.resolve(BASE_DATA, 'learning.json');
const BACKUPS_META_FILE = path.resolve(BASE_DATA, 'backups.json');

const MAX_FILE_BYTES = 512 * 1024;
const PROJECT_ID_RE = /^[a-z0-9][a-z0-9_-]{0,48}$/;

function ensureDirs(): void {
  fs.mkdirSync(BASE_WORKSPACES, { recursive: true });
  fs.mkdirSync(BASE_DATA, { recursive: true });
  fs.mkdirSync(BASE_BACKUPS, { recursive: true });
}

function readJson<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
  } catch {
    return fallback;
  }
}

function writeJson(filePath: string, data: unknown): void {
  ensureDirs();
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

export function validateProjectId(projectId: string): string {
  const cleaned = String(projectId || '').trim().toLowerCase();
  if (!PROJECT_ID_RE.test(cleaned)) {
    throw new Error('Invalid project identifier.');
  }
  return cleaned;
}

export function getProjectDir(projectId: string): string {
  ensureDirs();
  const safeId = validateProjectId(projectId);
  const resolved = path.resolve(BASE_WORKSPACES, safeId);
  if (!resolved.startsWith(BASE_WORKSPACES + path.sep)) {
    throw new Error('Project path escapes workspace root.');
  }
  return resolved;
}

export function normalizeRelativePath(relPath: string): string {
  const raw = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!raw || /[\x00-\x1f\x7f]/.test(raw)) {
    throw new Error('Invalid file path.');
  }
  const parts = raw.split('/').filter(Boolean);
  if (parts.length === 0) {
    throw new Error('Invalid file path.');
  }
  for (const part of parts) {
    if (part === '..' || part === '.' || part === '.git') {
      throw new Error(`Protected or invalid path segment: ${part}`);
    }
  }
  return parts.join('/');
}

export function resolveSafeProjectPath(projectId: string, relPath: string): string {
  const projectDir = getProjectDir(projectId);
  const cleanRel = normalizeRelativePath(relPath);
  const resolved = path.resolve(projectDir, cleanRel);
  if (!resolved.startsWith(projectDir + path.sep)) {
    throw new Error('Path traversal outside project directory blocked.');
  }
  // Reject symlinks escaping the project root (check existing path or nearest existing ancestor)
  if (fs.existsSync(projectDir)) {
    const realRoot = fs.realpathSync(projectDir);
    let probe = resolved;
    while (!fs.existsSync(probe) && probe !== projectDir && probe !== path.dirname(probe)) {
      probe = path.dirname(probe);
    }
    if (fs.existsSync(probe)) {
      const realProbe = fs.realpathSync(probe);
      if (realProbe !== realRoot && !realProbe.startsWith(realRoot + path.sep)) {
        throw new Error('Symlink escape outside project directory blocked.');
      }
    }
  }
  return resolved;
}

export function detectLanguage(filePath: string): SupportedLanguage {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.py':
      return 'python';
    case '.js':
    case '.mjs':
    case '.cjs':
    case '.jsx':
      return 'javascript';
    case '.ts':
    case '.tsx':
      return 'typescript';
    case '.html':
    case '.htm':
      return 'html';
    case '.css':
      return 'css';
    case '.json':
    case '.sublime-commands':
    case '.sublime-settings':
      return 'json';
    case '.java':
      return 'java';
    case '.c':
    case '.h':
      return 'c';
    case '.cpp':
    case '.cc':
    case '.hpp':
      return 'cpp';
    case '.cs':
      return 'csharp';
    case '.php':
      return 'php';
    case '.sql':
      return 'sql';
    case '.dart':
      return 'dart';
    case '.kt':
    case '.kts':
      return 'kotlin';
    case '.swift':
      return 'swift';
    case '.go':
      return 'go';
    case '.rs':
      return 'rust';
    case '.md':
      return 'markdown';
    case '.yml':
    case '.yaml':
      return 'yaml';
    case '.sh':
    case '.bash':
    case '.env':
    case '.example':
      return 'shell';
    default:
      return 'plaintext';
  }
}

function countFiles(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === '__pycache__' || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += countFiles(full);
    else total += 1;
  }
  return total;
}

export function appendAuditLog(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): AuditLogEntry {
  const logs = readJson<AuditLogEntry[]>(AUDIT_FILE, []);
  const record: AuditLogEntry = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    ...entry,
  };
  logs.unshift(record);
  writeJson(AUDIT_FILE, logs.slice(0, 300));
  return record;
}

export function getAuditLogs(projectId?: string): AuditLogEntry[] {
  const logs = readJson<AuditLogEntry[]>(AUDIT_FILE, []);
  if (!projectId) return logs;
  return logs.filter((l) => l.projectId === projectId);
}

function saveBackup(projectId: string, relPath: string, reason: string, content: string): BackupSnapshot {
  const id = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const backupDir = path.resolve(BASE_BACKUPS, validateProjectId(projectId));
  fs.mkdirSync(backupDir, { recursive: true });
  const backupFile = path.resolve(backupDir, `${id}.bak`);
  fs.writeFileSync(backupFile, content, 'utf-8');

  const snapshot: BackupSnapshot = {
    id,
    projectId,
    path: relPath,
    reason,
    size: Buffer.byteLength(content, 'utf-8'),
    createdAt: new Date().toISOString(),
  };
  const meta = readJson<BackupSnapshot[]>(BACKUPS_META_FILE, []);
  meta.unshift(snapshot);
  writeJson(BACKUPS_META_FILE, meta.slice(0, 400));
  return snapshot;
}

export function listBackups(projectId: string): BackupSnapshot[] {
  const safeId = validateProjectId(projectId);
  return readJson<BackupSnapshot[]>(BACKUPS_META_FILE, []).filter((b) => b.projectId === safeId);
}

export function getBackupContent(projectId: string, backupId: string): { snapshot: BackupSnapshot; content: string } {
  const safeId = validateProjectId(projectId);
  if (!/^[a-z0-9-]+$/.test(backupId)) throw new Error('Invalid backup ID.');
  const meta = readJson<BackupSnapshot[]>(BACKUPS_META_FILE, []);
  const snapshot = meta.find((b) => b.projectId === safeId && b.id === backupId);
  if (!snapshot) throw new Error('Backup snapshot not found.');
  const backupFile = path.resolve(BASE_BACKUPS, safeId, `${backupId}.bak`);
  if (!backupFile.startsWith(BASE_BACKUPS + path.sep) || !fs.existsSync(backupFile)) {
    throw new Error('Backup content missing.');
  }
  return { snapshot, content: fs.readFileSync(backupFile, 'utf-8') };
}

export function listProjects(): ProjectSummary[] {
  ensureSeeded();
  const projects = readJson<ProjectSummary[]>(META_FILE, []);
  return projects.map((p) => {
    const dir = getProjectDir(p.id);
    return {
      ...p,
      fileCount: countFiles(dir),
    };
  });
}

export function getProject(projectId: string): ProjectSummary | undefined {
  return listProjects().find((p) => p.id === validateProjectId(projectId));
}

export function createProject(params: {
  name: string;
  description: string;
  stack: string;
  defaultLanguage: string;
  template: 'blank' | 'web' | 'python_api' | 'phase1_desktop';
  ownerUid?: string;
}): ProjectSummary {
  ensureDirs();
  const slugBase = params.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'project';
  const existing = readJson<ProjectSummary[]>(META_FILE, []);
  let id = slugBase;
  let counter = 2;
  while (existing.some((p) => p.id === id)) {
    id = `${slugBase}-${counter++}`;
  }

  const projectDir = getProjectDir(id);
  fs.mkdirSync(projectDir, { recursive: true });
  const now = new Date().toISOString();

  let entryFile = 'README.md';
  let previewable = false;

  if (params.template === 'web') {
    entryFile = 'index.html';
    previewable = true;
    seedFiles(id, [
      {
        path: 'index.html',
        content: `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(params.name)}</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="shell">
    <h1>${escapeHtml(params.name)}</h1>
    <p>${escapeHtml(params.description || 'Built inside JKcode AI.')}</p>
    <button id="actionBtn" type="button">Run Action</button>
    <p id="status" class="status"></p>
  </main>
  <script src="app.js"></script>
</body>
</html>
`,
      },
      {
        path: 'styles.css',
        content: `:root { font-family: system-ui, -apple-system, sans-serif; color-scheme: dark; }
body { margin: 0; background: #0f172a; color: #f8fafc; min-height: 100vh; display: grid; place-items: center; }
.shell { max-width: 560px; padding: 32px; border: 1px solid #1e293b; border-radius: 12px; background: #111827; }
h1 { margin: 0 0 8px; font-size: 1.75rem; }
p { color: #94a3b8; line-height: 1.6; }
button { background: #2563eb; color: #fff; border: 0; border-radius: 8px; padding: 10px 18px; font-weight: 600; cursor: pointer; }
button:hover { background: #1d4ed8; }
.status { margin-top: 12px; color: #86efac; font-size: 0.9rem; }
`,
      },
      {
        path: 'app.js',
        content: `const btn = document.getElementById('actionBtn');
const status = document.getElementById('status');
let count = 0;

btn?.addEventListener('click', () => {
  count += 1;
  if (status) status.textContent = \`Executed \${count} time(s).\`;
});
`,
      },
      {
        path: 'tests/smoke.test.js',
        content: `import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('index.html exists and includes app.js', () => {
  const html = fs.readFileSync('index.html', 'utf-8');
  assert.ok(html.includes('app.js'));
});
`,
      },
    ]);
  } else if (params.template === 'python_api') {
    entryFile = 'app/main.py';
    previewable = false;
    seedFiles(id, [
      {
        path: 'app/main.py',
        content: `from fastapi import FastAPI

app = FastAPI(title="${params.name.replace(/"/g, '')}")


@app.get("/health")
def health():
    return {"status": "ok"}
`,
      },
      {
        path: 'tests/test_app.py',
        content: `def test_placeholder_math():
    assert 2 + 2 == 4
`,
      },
      {
        path: 'README.md',
        content: `# ${params.name}\n\n${params.description}\n`,
      },
    ]);
  } else if (params.template === 'phase1_desktop') {
    entryFile = 'backend/main.py';
    previewable = false;
    seedFiles(
      id,
      PHASE1_PYTHON_FILES.map((f) => ({ path: f.path, content: f.content }))
    );
  } else {
    entryFile = 'README.md';
    seedFiles(id, [
      {
        path: 'README.md',
        content: `# ${params.name}\n\n${params.description || 'New workspace created in JKcode AI.'}\n`,
      },
    ]);
  }

  const summary: ProjectSummary = {
    id,
    ...(params.ownerUid ? { ownerUid: params.ownerUid } : {}),
    name: params.name.trim(),
    description: params.description.trim(),
    stack: params.stack || 'HTML / CSS / JS',
    defaultLanguage: params.defaultLanguage || 'javascript',
    entryFile,
    previewable,
    fileCount: countFiles(projectDir),
    createdAt: now,
    updatedAt: now,
  };

  existing.unshift(summary);
  writeJson(META_FILE, existing);
  appendAuditLog({
    projectId: id,
    action: 'project_create',
    target: id,
    actor: 'user',
    status: 'ok',
    detail: `Created project "${summary.name}" (${params.template}).`,
  });
  return summary;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function seedFiles(projectId: string, files: Array<{ path: string; content: string }>): void {
  for (const file of files) {
    const abs = resolveSafeProjectPath(projectId, file.path);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, file.content, 'utf-8');
  }
}

export function listFileTree(projectId: string): FileNode[] {
  const projectDir = getProjectDir(projectId);
  if (!fs.existsSync(projectDir)) return [];

  const walk = (dir: string, relBase: string): FileNode[] => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const result: FileNode[] = [];
    for (const entry of entries) {
      if (entry.name === '.git' || entry.name === '__pycache__' || entry.name === 'node_modules') continue;
      const full = path.join(dir, entry.name);
      const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        result.push({
          name: entry.name,
          path: rel,
          type: 'directory',
          children: walk(full, rel),
        });
      } else {
        const stat = fs.statSync(full);
        result.push({
          name: entry.name,
          path: rel,
          type: 'file',
          size: stat.size,
          language: detectLanguage(rel),
        });
      }
    }
    return result.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  };

  return walk(projectDir, '');
}

export function flattenFiles(nodes: FileNode[]): string[] {
  const out: string[] = [];
  for (const n of nodes) {
    if (n.type === 'file') out.push(n.path);
    else if (n.children) out.push(...flattenFiles(n.children));
  }
  return out;
}

export function readProjectFile(projectId: string, relPath: string): { content: string; language: SupportedLanguage; size: number } {
  const abs = resolveSafeProjectPath(projectId, relPath);
  if (!fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
    throw new Error(`File not found: ${relPath}`);
  }
  const content = fs.readFileSync(abs, 'utf-8');
  return {
    content,
    language: detectLanguage(relPath),
    size: Buffer.byteLength(content, 'utf-8'),
  };
}

export function writeProjectFile(
  projectId: string,
  relPath: string,
  content: string,
  options: { actor?: string; reason?: string; backup?: boolean } = {}
): { path: string; size: number; backupId?: string } {
  if (Buffer.byteLength(content, 'utf-8') > MAX_FILE_BYTES) {
    throw new Error('File exceeds maximum allowed size (512 KB).');
  }
  const cleanRel = normalizeRelativePath(relPath);
  const abs = resolveSafeProjectPath(projectId, cleanRel);
  let backupId: string | undefined;

  if (options.backup !== false && fs.existsSync(abs) && fs.statSync(abs).isFile()) {
    const prev = fs.readFileSync(abs, 'utf-8');
    if (prev !== content) {
      backupId = saveBackup(projectId, cleanRel, options.reason || 'Manual save', prev).id;
    }
  }

  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf-8');

  const projects = readJson<ProjectSummary[]>(META_FILE, []);
  const target = projects.find((p) => p.id === validateProjectId(projectId));
  if (target) {
    target.updatedAt = new Date().toISOString();
    if (cleanRel === 'index.html') target.previewable = true;
    writeJson(META_FILE, projects);
  }

  appendAuditLog({
    projectId,
    action: 'file_write',
    target: cleanRel,
    actor: options.actor || 'user',
    status: 'ok',
    detail: options.reason || 'Updated file content',
  });

  return { path: cleanRel, size: Buffer.byteLength(content, 'utf-8'), backupId };
}

export function createProjectFolder(projectId: string, relPath: string): void {
  const cleanRel = normalizeRelativePath(relPath);
  const abs = resolveSafeProjectPath(projectId, cleanRel);
  fs.mkdirSync(abs, { recursive: true });
  appendAuditLog({
    projectId,
    action: 'folder_create',
    target: cleanRel,
    actor: 'user',
    status: 'ok',
    detail: 'Created directory',
  });
}

export function renameProjectEntry(projectId: string, fromRel: string, toRel: string): void {
  const cleanFrom = normalizeRelativePath(fromRel);
  const cleanTo = normalizeRelativePath(toRel);
  const absFrom = resolveSafeProjectPath(projectId, cleanFrom);
  const absTo = resolveSafeProjectPath(projectId, cleanTo);
  if (!fs.existsSync(absFrom)) throw new Error('Source path not found.');
  fs.mkdirSync(path.dirname(absTo), { recursive: true });
  fs.renameSync(absFrom, absTo);
  appendAuditLog({
    projectId,
    action: 'entry_rename',
    target: `${cleanFrom} -> ${cleanTo}`,
    actor: 'user',
    status: 'ok',
    detail: 'Renamed item',
  });
}

export function deleteProjectEntry(projectId: string, relPath: string, actor = 'user'): void {
  const cleanRel = normalizeRelativePath(relPath);
  const abs = resolveSafeProjectPath(projectId, cleanRel);
  if (!fs.existsSync(abs)) throw new Error('Path not found.');
  const stat = fs.statSync(abs);
  if (stat.isFile()) {
    saveBackup(projectId, cleanRel, 'Deleted file backup', fs.readFileSync(abs, 'utf-8'));
    fs.unlinkSync(abs);
  } else {
    fs.rmSync(abs, { recursive: true, force: true });
  }
  appendAuditLog({
    projectId,
    action: 'entry_delete',
    target: cleanRel,
    actor,
    status: 'ok',
    detail: 'Deleted item (file backup saved when applicable)',
  });
}

export function searchInProject(projectId: string, query: string): SearchMatch[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const files = flattenFiles(listFileTree(projectId));
  const matches: SearchMatch[] = [];
  for (const rel of files) {
    if (matches.length >= 120) break;
    try {
      const { content } = readProjectFile(projectId, rel);
      const lines = content.split(/\r?\n/);
      for (let i = 0; i < lines.length; i += 1) {
        if (lines[i].toLowerCase().includes(needle)) {
          matches.push({ path: rel, line: i + 1, preview: lines[i].trim().slice(0, 140) });
          if (matches.length >= 120) break;
        }
      }
    } catch {
      // skip unreadable
    }
  }
  return matches;
}

export function getSessionState(projectId: string): DevelopmentSessionState {
  const safeId = validateProjectId(projectId);
  const sessions = readJson<Record<string, DevelopmentSessionState>>(SESSIONS_FILE, {});
  if (sessions[safeId]) return sessions[safeId];
  return {
    projectId: safeId,
    tasks: [],
    activity: [],
    messages: [],
    pendingChanges: [],
    pendingCommands: [],
    lastPlanSummary: '',
    updatedAt: new Date().toISOString(),
  };
}

export function saveSessionState(state: DevelopmentSessionState): DevelopmentSessionState {
  const safeId = validateProjectId(state.projectId);
  const sessions = readJson<Record<string, DevelopmentSessionState>>(SESSIONS_FILE, {});
  state.updatedAt = new Date().toISOString();
  sessions[safeId] = state;
  writeJson(SESSIONS_FILE, sessions);
  return state;
}

export function createDefaultLearningState(): LearningTrackerState {
  return {
    difficulty: 'beginner',
    codingSpeed: 'normal',
    runMode: 'auto',
    learnModeEnabled: true,
    goalPrompt: '',
    architectureSummary: '',
    selectedStack: [],
    stages: [],
    fileQueue: [],
    currentFileIndex: 0,
    activeActivity: 'Ready to analyze your prompt and write code automatically.',
    explanations: {},
    conceptsEncountered: [],
    conceptsUnderstood: [],
    conceptsNeedsReview: [],
    filesStudied: [],
    questionsAsked: 0,
    quizzes: [],
    finalSummary: '',
    errorsDetected: 0,
    testsCompleted: 0,
    updatedAt: new Date().toISOString(),
  };
}

export function getLearningState(projectId: string): LearningTrackerState {
  const safeId = validateProjectId(projectId);
  const all = readJson<Record<string, LearningTrackerState>>(LEARNING_FILE, {});
  if (all[safeId]) return { ...createDefaultLearningState(), ...all[safeId] };
  return createDefaultLearningState();
}

export function saveLearningState(projectId: string, state: LearningTrackerState): LearningTrackerState {
  const safeId = validateProjectId(projectId);
  const all = readJson<Record<string, LearningTrackerState>>(LEARNING_FILE, {});
  const merged: LearningTrackerState = {
    ...createDefaultLearningState(),
    ...state,
    updatedAt: new Date().toISOString(),
  };
  all[safeId] = merged;
  writeJson(LEARNING_FILE, all);
  return merged;
}

export function restartProject(
  projectId: string,
  options: { mode: 'replay' | 'fresh'; clearFiles?: boolean }
): {
  project: ProjectSummary;
  learning: LearningTrackerState;
  session: DevelopmentSessionState;
  backupsCreated: number;
} {
  const safeId = validateProjectId(projectId);
  const projects = readJson<ProjectSummary[]>(META_FILE, []);
  const projectIndex = projects.findIndex((p) => p.id === safeId);
  if (projectIndex === -1) {
    throw new Error('Project not found.');
  }

  const prevLearning = getLearningState(safeId);
  let backupsCreated = 0;

  if (options.mode === 'fresh') {
    if (options.clearFiles) {
      const projectDir = getProjectDir(safeId);
      if (fs.existsSync(projectDir)) {
        const files = flattenFiles(listFileTree(safeId));
        for (const rel of files) {
          try {
            const abs = resolveSafeProjectPath(safeId, rel);
            if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
              const content = fs.readFileSync(abs, 'utf-8');
              saveBackup(safeId, rel, 'Pre-restart backup', content);
              backupsCreated += 1;
            }
          } catch {
            // continue clearing safely
          }
        }
        for (const entry of fs.readdirSync(projectDir, { withFileTypes: true })) {
          if (entry.name === '.git') continue;
          const target = path.join(projectDir, entry.name);
          fs.rmSync(target, { recursive: true, force: true });
        }
      }
      projects[projectIndex] = {
        ...projects[projectIndex],
        previewable: false,
        entryFile: '',
      };
    }

    const freshLearning: LearningTrackerState = {
      ...createDefaultLearningState(),
      difficulty: prevLearning.difficulty,
      codingSpeed: prevLearning.codingSpeed,
      runMode: prevLearning.runMode,
      learnModeEnabled: prevLearning.learnModeEnabled,
      activeActivity: options.clearFiles
        ? 'Project cleared and reset (backups saved). Ready for a new prompt.'
        : 'Project progress reset. Ready for a new prompt.',
    };
    const savedLearning = saveLearningState(safeId, freshLearning);

    const emptySession: DevelopmentSessionState = {
      projectId: safeId,
      tasks: [],
      activity: [],
      messages: [],
      pendingChanges: [],
      pendingCommands: [],
      lastPlanSummary: '',
      updatedAt: new Date().toISOString(),
    };
    const savedSession = saveSessionState(emptySession);

    projects[projectIndex] = {
      ...projects[projectIndex],
      updatedAt: new Date().toISOString(),
    };
    writeJson(META_FILE, projects);

    appendAuditLog({
      projectId: safeId,
      action: 'project_restart',
      target: safeId,
      actor: 'user',
      status: 'ok',
      detail: options.clearFiles
        ? `Reset fresh and cleared workspace files (${backupsCreated} backup(s) saved)`
        : 'Reset progress and session history',
    });

    const refreshed = getProject(safeId)!;
    return { project: refreshed, learning: savedLearning, session: savedSession, backupsCreated };
  }

  // Replay mode: reset stages, queue statuses, explanations, quizzes, and counters while keeping blueprint & files
  const replayedLearning: LearningTrackerState = {
    ...prevLearning,
    currentFileIndex: 0,
    stages: prevLearning.stages.map((s) => ({ ...s, status: 'pending' as const })),
    fileQueue: prevLearning.fileQueue.map((f) => ({
      ...f,
      status: 'pending' as const,
      partialContent: undefined,
    })),
    explanations: {},
    conceptsEncountered: [],
    conceptsUnderstood: [],
    conceptsNeedsReview: [],
    filesStudied: [],
    questionsAsked: 0,
    quizzes: [],
    finalSummary: '',
    errorsDetected: 0,
    testsCompleted: 0,
    activeActivity:
      prevLearning.fileQueue.length > 0
        ? 'Project restarted — rewriting from file 1...'
        : 'Project restarted — enter a prompt to build.',
  };
  const savedLearning = saveLearningState(safeId, replayedLearning);

  projects[projectIndex] = {
    ...projects[projectIndex],
    updatedAt: new Date().toISOString(),
  };
  writeJson(META_FILE, projects);

  appendAuditLog({
    projectId: safeId,
    action: 'project_restart',
    target: safeId,
    actor: 'user',
    status: 'ok',
    detail: 'Restarted project build from file 1',
  });

  const refreshed = getProject(safeId)!;
  return {
    project: refreshed,
    learning: savedLearning,
    session: getSessionState(safeId),
    backupsCreated: 0,
  };
}

export function updateProjectCloudflareLink(
  projectId: string,
  cloudflareProject: string,
  cloudflareUrl?: string
): ProjectSummary {
  const safeId = validateProjectId(projectId);
  const projects = readJson<ProjectSummary[]>(META_FILE, []);
  const idx = projects.findIndex((p) => p.id === safeId);
  if (idx === -1) throw new Error('Project not found.');

  const cleanName = cloudflareProject.trim().toLowerCase();
  const safeUrl =
    cloudflareUrl && /^https:\/\/[a-z0-9.-]+(?:\/.*)?$/i.test(cloudflareUrl.trim())
      ? cloudflareUrl.trim()
      : `https://${cleanName}.pages.dev`;

  projects[idx] = {
    ...projects[idx],
    cloudflareProject: cleanName,
    cloudflareUrl: safeUrl,
    updatedAt: new Date().toISOString(),
  };
  writeJson(META_FILE, projects);

  appendAuditLog({
    projectId: safeId,
    action: 'cloudflare_link',
    target: cleanName,
    actor: 'user',
    status: 'ok',
    detail: `Linked project to Cloudflare Pages (${safeUrl})`,
  });

  return getProject(safeId)!;
}

export function renameProject(
  projectId: string,
  rawName: string,
  rawDescription?: string
): ProjectSummary {
  const safeId = validateProjectId(projectId);
  const name = String(rawName || '').trim().slice(0, 80);
  if (!name) throw new Error('Project name is required.');

  const projects = readJson<ProjectSummary[]>(META_FILE, []);
  const idx = projects.findIndex((p) => p.id === safeId);
  if (idx === -1) throw new Error('Project not found.');

  projects[idx] = {
    ...projects[idx],
    name,
    description:
      typeof rawDescription === 'string'
        ? rawDescription.trim().slice(0, 300)
        : projects[idx].description,
    updatedAt: new Date().toISOString(),
  };
  writeJson(META_FILE, projects);

  appendAuditLog({
    projectId: safeId,
    action: 'project_rename',
    target: safeId,
    actor: 'user',
    status: 'ok',
    detail: `Renamed project to "${name}"`,
  });

  return getProject(safeId)!;
}

export function duplicateProject(projectId: string, rawName?: string, ownerUid?: string): ProjectSummary {
  const safeId = validateProjectId(projectId);
  const source = getProject(safeId);
  if (!source) throw new Error('Source project not found.');

  const projects = readJson<ProjectSummary[]>(META_FILE, []);
  const baseName = String(rawName || `${source.name} (Copy)`).trim().slice(0, 80);
  const slugBase =
    baseName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'project-copy';
  let newId = slugBase;
  let counter = 2;
  while (projects.some((p) => p.id === newId)) {
    newId = `${slugBase}-${counter++}`;
  }

  const srcDir = getProjectDir(safeId);
  const destDir = getProjectDir(newId);
  fs.mkdirSync(destDir, { recursive: true });

  const copyRecursive = (from: string, to: string) => {
    if (!fs.existsSync(from)) return;
    for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
      if (entry.name === '.git' || entry.name === '__pycache__' || entry.name === 'node_modules') continue;
      const srcEntry = path.join(from, entry.name);
      const dstEntry = path.join(to, entry.name);
      if (entry.isDirectory()) {
        fs.mkdirSync(dstEntry, { recursive: true });
        copyRecursive(srcEntry, dstEntry);
      } else {
        fs.copyFileSync(srcEntry, dstEntry);
      }
    }
  };
  copyRecursive(srcDir, destDir);

  const now = new Date().toISOString();
  const copySummary: ProjectSummary = {
    ...source,
    id: newId,
    ...(ownerUid ? { ownerUid } : {}),
    name: baseName,
    fileCount: countFiles(destDir),
    cloudflareProject: undefined,
    cloudflareUrl: undefined,
    createdAt: now,
    updatedAt: now,
  };

  projects.unshift(copySummary);
  writeJson(META_FILE, projects);

  appendAuditLog({
    projectId: newId,
    action: 'project_duplicate',
    target: newId,
    actor: 'user',
    status: 'ok',
    detail: `Duplicated from "${source.name}" (${copySummary.fileCount} files).`,
  });

  return copySummary;
}

export function deleteProject(projectId: string): { deletedId: string; backupsCreated: number } {
  const safeId = validateProjectId(projectId);
  const projects = readJson<ProjectSummary[]>(META_FILE, []);
  const target = projects.find((p) => p.id === safeId);
  if (!target) throw new Error('Project not found.');

  // Backup existing text files before deletion for safe recovery
  let backupsCreated = 0;
  try {
    const dir = getProjectDir(safeId);
    if (fs.existsSync(dir)) {
      const files = flattenFiles(listFileTree(safeId));
      const bDir = path.join(BASE_BACKUPS, safeId);
      fs.mkdirSync(bDir, { recursive: true });
      const allBackups = readJson<BackupSnapshot[]>(BACKUPS_META_FILE, []);
      for (const rel of files.slice(0, 60)) {
        try {
          const { content } = readProjectFile(safeId, rel);
          const id = `del-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
          fs.writeFileSync(path.join(bDir, `${id}.bak`), content, 'utf-8');
          allBackups.unshift({
            id,
            projectId: safeId,
            path: rel,
            reason: `Pre-delete backup (${target.name})`,
            size: Buffer.byteLength(content, 'utf-8'),
            createdAt: new Date().toISOString(),
          });
          backupsCreated += 1;
        } catch {
          // skip unreadable binary files
        }
      }
      writeJson(BACKUPS_META_FILE, allBackups.slice(0, 500));
    }
  } catch {
    // proceed cleanly even if dir is already empty
  }

  const remaining = projects.filter((p) => p.id !== safeId);
  writeJson(META_FILE, remaining);

  const projectDir = getProjectDir(safeId);
  if (projectDir.startsWith(BASE_WORKSPACES + path.sep) && fs.existsSync(projectDir)) {
    fs.rmSync(projectDir, { recursive: true, force: true });
  }

  appendAuditLog({
    projectId: safeId,
    action: 'project_delete',
    target: safeId,
    actor: 'user',
    status: 'ok',
    detail: `Deleted project "${target.name}" (${backupsCreated} backup snapshot(s) preserved).`,
  });

  return { deletedId: safeId, backupsCreated };
}

/**
 * Non-destructively restores missing seeded workspace files (for example when
 * metadata lists autocoder-pro-phase1 with entryFile "backend/main.py" but the
 * workspace directory was not yet written to disk). Never overwrites existing files.
 */
function repairSeededWorkspaces(): void {
  const projects = readJson<ProjectSummary[]>(META_FILE, []);
  const phase1Meta = projects.find((p) => p.id === 'autocoder-pro-phase1');
  if (phase1Meta) {
    let restored = 0;
    for (const file of PHASE1_PYTHON_FILES) {
      const abs = resolveSafeProjectPath('autocoder-pro-phase1', file.path);
      if (!fs.existsSync(abs)) {
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, file.content, 'utf-8');
        restored += 1;
      }
    }
    if (restored > 0) {
      appendAuditLog({
        projectId: 'autocoder-pro-phase1',
        action: 'workspace_repair',
        target: 'backend/main.py',
        actor: 'system',
        status: 'ok',
        detail: `Restored ${restored} missing seeded file(s) including backend/main.py without overwriting existing files.`,
      });
    }
  }
}

function ensureSeeded(): void {
  ensureDirs();
  if (fs.existsSync(META_FILE)) {
    repairSeededWorkspaces();
    return;
  }

  const now = new Date().toISOString();
  const phase1Id = 'autocoder-pro-phase1';
  const taskflowId = 'taskflow-studio';

  seedFiles(
    phase1Id,
    PHASE1_PYTHON_FILES.map((f) => ({ path: f.path, content: f.content }))
  );

  seedFiles(taskflowId, [
    {
      path: 'index.html',
      content: `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>TaskFlow Studio</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <header class="topbar">
    <div class="brand">TaskFlow Studio</div>
    <div class="filters" role="tablist" aria-label="Filter tasks">
      <button class="filter-btn active" data-filter="all" type="button">All</button>
      <button class="filter-btn" data-filter="todo" type="button">To Do</button>
      <button class="filter-btn" data-filter="doing" type="button">In Progress</button>
      <button class="filter-btn" data-filter="done" type="button">Done</button>
    </div>
  </header>

  <main class="container">
    <form id="taskForm" class="add-row">
      <input id="taskTitle" type="text" placeholder="Add a sprint task..." required />
      <select id="taskPriority" aria-label="Priority">
        <option value="High">High</option>
        <option value="Medium" selected>Medium</option>
        <option value="Low">Low</option>
      </select>
      <button type="submit" class="primary-btn">Add Task</button>
    </form>

    <section id="board" class="board" aria-live="polite"></section>
  </main>
  <script src="app.js"></script>
</body>
</html>
`,
    },
    {
      path: 'styles.css',
      content: `* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  background: #0f172a;
  color: #e2e8f0;
  min-height: 100vh;
}
.topbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 24px;
  border-bottom: 1px solid #1e293b;
  background: #0b1120;
}
.brand { font-weight: 700; font-size: 1rem; letter-spacing: -0.01em; }
.filters { display: flex; gap: 6px; }
.filter-btn {
  background: transparent;
  color: #94a3b8;
  border: 1px solid transparent;
  padding: 6px 12px;
  border-radius: 6px;
  font-size: 0.85rem;
  cursor: pointer;
}
.filter-btn.active { background: #1e293b; color: #f8fafc; border-color: #334155; }
.container { max-width: 960px; margin: 0 auto; padding: 24px; }
.add-row { display: flex; gap: 10px; margin-bottom: 24px; }
input, select {
  background: #1e293b;
  color: #f8fafc;
  border: 1px solid #334155;
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 0.9rem;
}
input { flex: 1; }
.primary-btn {
  background: #2563eb;
  color: #ffffff;
  border: none;
  border-radius: 8px;
  padding: 10px 18px;
  font-weight: 600;
  cursor: pointer;
}
.primary-btn:hover { background: #1d4ed8; }
.board { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px; }
.card {
  background: #131b2e;
  border: 1px solid #1e293b;
  border-radius: 10px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.card-title { font-weight: 600; font-size: 0.95rem; }
.card-meta { color: #94a3b8; font-size: 0.8rem; }
.card-actions { display: flex; justify-content: space-between; gap: 8px; margin-top: 4px; }
.card-actions button {
  background: #1e293b;
  color: #cbd5e1;
  border: 1px solid #334155;
  border-radius: 6px;
  padding: 5px 10px;
  font-size: 0.78rem;
  cursor: pointer;
}
.card-actions button:hover { background: #334155; color: #ffffff; }
.empty { color: #64748b; padding: 32px; text-align: center; grid-column: 1 / -1; }
`,
    },
    {
      path: 'app.js',
      content: `const STORAGE_KEY = 'taskflow_studio_tasks_v1';
const NEXT_STATUS = { todo: 'doing', doing: 'done', done: 'todo' };
const STATUS_LABEL = { todo: 'To Do', doing: 'In Progress', done: 'Done' };

const DEFAULT_TASKS = [
  { id: '1', title: 'Set up PySide6 desktop shell', priority: 'High', status: 'done' },
  { id: '2', title: 'Wire FastAPI WebSocket streaming', priority: 'High', status: 'doing' },
  { id: '3', title: 'Add OpenAI model validation test', priority: 'Medium', status: 'todo' },
];

function loadTasks() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : DEFAULT_TASKS.slice();
  } catch {
    return DEFAULT_TASKS.slice();
  }
}

function saveTasks(tasks) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}

let tasks = loadTasks();
let activeFilter = 'all';

const boardEl = document.getElementById('board');
const formEl = document.getElementById('taskForm');
const titleEl = document.getElementById('taskTitle');
const priorityEl = document.getElementById('taskPriority');

function render() {
  const visible = activeFilter === 'all' ? tasks : tasks.filter((t) => t.status === activeFilter);
  boardEl.innerHTML = '';
  if (visible.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'No tasks in this view yet.';
    boardEl.appendChild(empty);
    return;
  }
  for (const task of visible) {
    const card = document.createElement('article');
    card.className = 'card';

    const title = document.createElement('div');
    title.className = 'card-title';
    title.textContent = task.title;

    const meta = document.createElement('div');
    meta.className = 'card-meta';
    meta.textContent = \`\${task.priority} priority · \${STATUS_LABEL[task.status]}\`;

    const actions = document.createElement('div');
    actions.className = 'card-actions';

    const advance = document.createElement('button');
    advance.type = 'button';
    advance.textContent = \`Move to \${STATUS_LABEL[NEXT_STATUS[task.status]]}\`;
    advance.addEventListener('click', () => {
      task.status = NEXT_STATUS[task.status];
      saveTasks(tasks);
      render();
    });

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remove';
    remove.addEventListener('click', () => {
      tasks = tasks.filter((t) => t.id !== task.id);
      saveTasks(tasks);
      render();
    });

    actions.append(advance, remove);
    card.append(title, meta, actions);
    boardEl.appendChild(card);
  }
}

formEl.addEventListener('submit', (event) => {
  event.preventDefault();
  const title = titleEl.value.trim();
  if (!title) return;
  tasks.unshift({ id: String(Date.now()), title, priority: priorityEl.value, status: 'todo' });
  saveTasks(tasks);
  titleEl.value = '';
  render();
});

document.querySelectorAll('.filter-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    activeFilter = btn.dataset.filter || 'all';
    render();
  });
});

render();
`,
    },
    {
      path: 'tests/app.test.js',
      content: `import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('TaskFlow Studio entry HTML wires styles and script', () => {
  const html = fs.readFileSync('index.html', 'utf-8');
  assert.ok(html.includes('styles.css'));
  assert.ok(html.includes('app.js'));
  assert.ok(html.includes('taskForm'));
});

test('app.js defines storage persistence and status transitions', () => {
  const source = fs.readFileSync('app.js', 'utf-8');
  assert.ok(source.includes('localStorage'));
  assert.ok(source.includes('NEXT_STATUS'));
});
`,
    },
  ]);

  const initialProjects: ProjectSummary[] = [
    {
      id: phase1Id,
      name: 'JKcode AI — Phases 1–8',
      description: 'Complete PySide6 desktop IDE, FastAPI + WebSocket backend, Project Manager, Context Engine, 6-Agent Orchestrator, Sandbox, Git, Sublime plugin, Docker/Postgres & pytest suite.',
      stack: 'Python · PySide6 · FastAPI · OpenAI',
      defaultLanguage: 'python',
      entryFile: 'backend/main.py',
      previewable: false,
      fileCount: countFiles(getProjectDir(phase1Id)),
      createdAt: now,
      updatedAt: now,
    },
    {
      id: taskflowId,
      name: 'TaskFlow Studio',
      description: 'Runnable HTML/CSS/JS sprint tracker with live preview, filters, localStorage persistence, and automated Node tests.',
      stack: 'HTML · CSS · JavaScript',
      defaultLanguage: 'javascript',
      entryFile: 'index.html',
      previewable: true,
      fileCount: countFiles(getProjectDir(taskflowId)),
      createdAt: now,
      updatedAt: now,
    },
  ];
  writeJson(META_FILE, initialProjects);

  const initialSession: DevelopmentSessionState = {
    projectId: phase1Id,
    lastPlanSummary: 'Phase 1 foundation ready: PySide6 desktop shell, FastAPI WebSocket backend, OpenAI config manager, Sublime plugin, and automated tests.',
    tasks: [
      {
        id: 'p1-1',
        title: 'Create Configuration Manager & Workspace Sandbox',
        description: 'Implemented backend/config.py with typed pydantic-settings validation, safe path traversal checks, and secret-free public summaries.',
        owner: 'architect',
        status: 'completed',
        filesAffected: ['backend/config.py', '.env.example'],
        updatedAt: now,
      },
      {
        id: 'p1-2',
        title: 'Implement OpenAI Responses API Service',
        description: 'Built backend/openai_service.py with streaming delta events, model availability validation, token usage tracking, and typed error codes.',
        owner: 'developer',
        status: 'completed',
        filesAffected: ['backend/openai_service.py'],
        updatedAt: now,
      },
      {
        id: 'p1-3',
        title: 'Set up FastAPI Backend & WebSocket Streaming',
        description: 'Built backend/main.py and SQLAlchemy models in backend/models.py with /api/health, /api/config, /api/chat, and /ws/chat.',
        owner: 'developer',
        status: 'completed',
        filesAffected: ['backend/main.py', 'backend/models.py'],
        updatedAt: now,
      },
      {
        id: 'p1-4',
        title: 'Build PySide6 Core Desktop IDE Interface',
        description: 'Created desktop/ide_window.py, syntax highlighter, theme toggle, WebSocket client, and settings dialog.',
        owner: 'developer',
        status: 'completed',
        filesAffected: ['desktop/main.py', 'desktop/ide_window.py', 'desktop/highlighter.py'],
        updatedAt: now,
      },
      {
        id: 'p1-5',
        title: 'Verify Phase 1 Syntax, Security & Tests',
        description: 'Automated pytest suite in tests/test_phase1.py ready; run Syntax Check or Security Scan anytime from the toolbar.',
        owner: 'tester',
        status: 'review',
        filesAffected: ['tests/test_phase1.py'],
        updatedAt: now,
      },
    ],
    activity: [
      {
        id: 'act-1',
        role: 'architect',
        phase: 'PLAN',
        message: 'Structured Phase 1 modular layout: backend/, desktop/, sublime_plugin/, packaging/, tests/.',
        timestamp: now,
        level: 'info',
      },
      {
        id: 'act-2',
        role: 'developer',
        phase: 'APPLY',
        message: 'Generated PySide6 IDE shell, FastAPI WebSocket backend, and OpenAI connection manager.',
        timestamp: now,
        level: 'success',
      },
      {
        id: 'act-3',
        role: 'reviewer',
        phase: 'REVIEW',
        message: 'Verified workspace path confinement and secret masking in public configuration endpoints.',
        timestamp: now,
        level: 'success',
      },
    ],
    messages: [
      {
        id: 'msg-welcome',
        role: 'assistant',
        agentRole: 'architect',
        timestamp: now,
        content:
          'Phase 1 is scaffolded and ready in your workspace. You can inspect or edit `backend/main.py`, `backend/openai_service.py`, `backend/config.py`, and `desktop/ide_window.py` directly, run Python syntax and security checks from the bottom panel, download the complete runnable ZIP, or ask me to expand into Phase 2 (or switch to TaskFlow Studio for instant Live Preview).',
      },
    ],
    pendingChanges: [],
    pendingCommands: [],
    updatedAt: now,
  };
  saveSessionState(initialSession);
  appendAuditLog({
    projectId: phase1Id,
    action: 'workspace_init',
    target: phase1Id,
    actor: 'system',
    status: 'ok',
    detail: 'Seeded Phase 1 PySide6 + FastAPI + OpenAI project and TaskFlow Studio preview app.',
  });
}
