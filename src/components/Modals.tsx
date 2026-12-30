import { useState } from 'react';
import { RotateCcw, Trash2, X } from 'lucide-react';
import type { AppSettings, ProjectSummary, ServerConfigInfo, SupportedLanguage } from '../types/ide';

export interface HealthInfo {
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
}

interface NewProjectModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (payload: {
    name: string;
    description: string;
    stack: string;
    defaultLanguage: string;
    template: 'blank' | 'web' | 'python_api' | 'phase1_desktop';
  }) => void;
}

export function NewProjectModal({ open, onClose, onCreate }: NewProjectModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [template, setTemplate] = useState<'web' | 'phase1_desktop' | 'python_api' | 'blank'>('web');

  if (!open) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const stackMap = {
      web: 'HTML · CSS · JavaScript',
      phase1_desktop: 'Python · PySide6 · FastAPI · OpenAI',
      python_api: 'Python · FastAPI · Pytest',
      blank: 'Custom',
    };
    const langMap = {
      web: 'javascript',
      phase1_desktop: 'python',
      python_api: 'python',
      blank: 'markdown',
    };
    onCreate({
      name: name.trim(),
      description: description.trim(),
      stack: stackMap[template],
      defaultLanguage: langMap[template],
      template,
    });
    setName('');
    setDescription('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-xl dark:border-[#242F42] dark:bg-[#11161F]">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-[#1E2736]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Create New Project</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4 p-5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Project Name</label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Online Shopping Platform"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the application purpose..."
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">Template</label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['web', 'Web App (Live Preview)'],
                  ['phase1_desktop', 'Phase 1 PySide6 + FastAPI'],
                  ['python_api', 'Python FastAPI Starter'],
                  ['blank', 'Blank Workspace'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTemplate(id)}
                  className={`rounded-md border px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                    template === id
                      ? 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-200'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-[#1E2736] dark:text-slate-300 dark:hover:bg-[#171D28]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-md bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
            >
              Create Project
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  serverConfig: ServerConfigInfo | null;
  health?: HealthInfo | null;
  onClose: () => void;
  onChange: (next: AppSettings) => void;
}

export function SettingsModal({ open, settings, serverConfig, health, onClose, onChange }: SettingsModalProps) {
  if (!open) return null;

  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col rounded-lg border border-slate-200 bg-white shadow-xl dark:border-[#242F42] dark:bg-[#11161F]">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-[#1E2736]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">IDE Settings</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-auto space-y-5 p-5 text-xs">
          <section className="space-y-2 border-b border-slate-200 pb-4 dark:border-[#1E2736]">
            <h4 className="font-semibold text-slate-900 dark:text-slate-100">AI Provider Environment</h4>
            <div className="grid grid-cols-2 gap-y-1.5 text-slate-600 dark:text-slate-400">
              <span>Active Engine</span>
              <span className="text-slate-900 dark:text-slate-200">{serverConfig?.activeProvider || 'Server-side AI'}</span>
              <span>Server Key Status</span>
              <span className={serverConfig?.aiConfigured ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                {serverConfig?.aiConfigured ? 'Configured via environment' : 'Not detected in environment'}
              </span>
              <span>Git Runtime</span>
              <span className="text-slate-900 dark:text-slate-200">{serverConfig?.gitAvailable ? 'Available' : 'Unavailable'}</span>
              <span>Python Runtime</span>
              <span className="text-slate-900 dark:text-slate-200">{serverConfig?.pythonAvailable ? 'Available' : 'Unavailable'}</span>
              <span>Node Runtime</span>
              <span className="font-mono text-slate-900 dark:text-slate-200">{health?.nodeVersion || serverConfig?.nodeVersion || '—'}</span>
              {health && (
                <>
                  <span>Server Health</span>
                  <span className="text-emerald-600 dark:text-emerald-400 capitalize">
                    {health.status} · uptime {Math.floor(health.uptimeSec / 60)}m {health.uptimeSec % 60}s
                  </span>
                  {typeof health.projectCount === 'number' && (
                    <>
                      <span>Stored Workspaces</span>
                      <span className="font-mono text-slate-900 dark:text-slate-200 tabular-nums">{health.projectCount}</span>
                    </>
                  )}
                  {health.firebaseProjectId && (
                    <>
                      <span>Firebase Project</span>
                      <span className="font-mono text-slate-900 dark:text-slate-200">{health.firebaseProjectId}</span>
                    </>
                  )}
                  {health.cloudflareSecrets && (
                    <>
                      <span>Cloudflare Secrets</span>
                      <span className="text-slate-900 dark:text-slate-200">
                        Token: {health.cloudflareSecrets.apiTokenConfigured ? 'Set' : 'Missing'} · Account:{' '}
                        {health.cloudflareSecrets.accountIdConfigured ? 'Set' : 'Missing'} · Vault:{' '}
                        {health.cloudflareSecrets.vaultKeyConfigured ? 'Set' : 'Missing'}
                      </span>
                    </>
                  )}
                </>
              )}
            </div>
            <p className="pt-1 text-[11px] text-slate-500">
              API credentials remain strictly server-side in environment variables. No secret values are ever displayed in the browser. The downloadable Python companion bundle also supports OpenAI Responses API via your local .env file.
            </p>
          </section>

          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Model</label>
              <select
                value={settings.aiModel}
                onChange={(e) => update('aiModel', e.target.value as AppSettings['aiModel'])}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
              >
                <option value="gemini-helium">Gemini Helium (Balanced Coding)</option>
                <option value="gemini-3.5-flash-lite">Gemini Flash Lite (Fast)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Theme</label>
              <select
                value={settings.theme}
                onChange={(e) => update('theme', e.target.value as 'dark' | 'light')}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
              >
                <option value="dark">Dark Slate</option>
                <option value="light">Light Crisp</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Default Language</label>
              <select
                value={settings.defaultLanguage}
                onChange={(e) => update('defaultLanguage', e.target.value as SupportedLanguage)}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
              >
                <option value="python">Python</option>
                <option value="javascript">JavaScript</option>
                <option value="typescript">TypeScript</option>
                <option value="html">HTML</option>
                <option value="java">Java</option>
                <option value="cpp">C++</option>
                <option value="rust">Rust</option>
                <option value="sql">SQL</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Max Autonomous Tasks</label>
              <input
                type="number"
                min={1}
                max={12}
                value={settings.maxAutonomousTasks}
                onChange={(e) => update('maxAutonomousTasks', Math.min(12, Math.max(1, Number(e.target.value) || 6)))}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Editor Font Size (px)</label>
              <input
                type="number"
                min={11}
                max={20}
                value={settings.editorFontSize}
                onChange={(e) => update('editorFontSize', Math.min(20, Math.max(11, Number(e.target.value) || 13)))}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Command Execution Policy</label>
              <select
                value={settings.commandPolicy}
                onChange={(e) => update('commandPolicy', e.target.value as 'ask' | 'allow_safe')}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
              >
                <option value="ask">Ask before running commands</option>
                <option value="allow_safe">Allow read-only syntax/security checks</option>
              </select>
            </div>
          </section>

          <section className="space-y-2.5 pt-1">
            {(
              [
                ['autoApplySafeChanges', 'Auto-apply approved reviewer file edits (backups always saved)'],
                ['autoBackupOnWrite', 'Create backup snapshot before every file overwrite'],
                ['editorWordWrap', 'Wrap long lines inside the code editor'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2.5 text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={settings[key]}
                  onChange={(e) => update(key, e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-blue-600"
                />
                <span>{label}</span>
              </label>
            ))}
          </section>
        </div>

        <div className="flex justify-end border-t border-slate-200 px-5 py-3 dark:border-[#1E2736]">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

interface RestartProjectModalProps {
  project: ProjectSummary | null;
  hasPlanQueue: boolean;
  onClose: () => void;
  onConfirm: (project: ProjectSummary, mode: 'replay' | 'fresh', clearFiles: boolean) => void;
}

export function RestartProjectModal({
  project,
  hasPlanQueue,
  onClose,
  onConfirm,
}: RestartProjectModalProps) {
  const [mode, setMode] = useState<'replay' | 'fresh'>(hasPlanQueue ? 'replay' : 'fresh');
  const [clearFiles, setClearFiles] = useState(false);

  if (!project) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-xl dark:border-[#242F42] dark:bg-[#11161F]">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-[#1E2736]">
          <div className="flex items-center gap-2">
            <RotateCcw className="h-4 w-4 text-blue-500" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Restart Project
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          <p className="text-slate-600 dark:text-slate-400">
            Choose how to restart <strong className="text-slate-900 dark:text-slate-100">{project.name}</strong>.
          </p>

          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setMode('replay')}
              className={`block w-full rounded-md border p-3 text-left transition-colors ${
                mode === 'replay'
                  ? 'border-blue-500 bg-blue-500/10 text-blue-900 dark:text-blue-100'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-[#1E2736] dark:text-slate-300 dark:hover:bg-[#171D28]'
              }`}
            >
              <div className="font-semibold">Replay Build from File 1</div>
              <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                Resets stages, explanations, quizzes, and counters, keeps your blueprint and files, and starts writing again from the first file.
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMode('fresh')}
              className={`block w-full rounded-md border p-3 text-left transition-colors ${
                mode === 'fresh'
                  ? 'border-amber-500 bg-amber-500/10 text-amber-900 dark:text-amber-100'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-[#1E2736] dark:text-slate-300 dark:hover:bg-[#171D28]'
              }`}
            >
              <div className="font-semibold">Reset &amp; Start Fresh</div>
              <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                Clears stages, file queue, AI chat history, and staged diffs so you can enter a brand new prompt.
              </div>
            </button>
          </div>

          {mode === 'fresh' && (
            <label className="flex items-start gap-2.5 rounded-md border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-700 dark:border-[#1E2736] dark:bg-[#151C27] dark:text-slate-300">
              <input
                type="checkbox"
                checked={clearFiles}
                onChange={(e) => setClearFiles(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 rounded accent-amber-600"
              />
              <span>
                Also clear existing workspace files (every file is automatically saved to Backup History first).
              </span>
            </label>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 px-3.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onConfirm(project, mode, mode === 'fresh' && clearFiles);
                setClearFiles(false);
                onClose();
              }}
              className={`rounded-md px-4 py-1.5 font-medium text-white ${
                mode === 'fresh' ? 'bg-amber-600 hover:bg-amber-700' : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {mode === 'fresh' ? 'Reset Project' : 'Restart & Replay'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface RenameProjectModalProps {
  project: ProjectSummary | null;
  onClose: () => void;
  onConfirm: (project: ProjectSummary, name: string, description: string) => void;
}

export function RenameProjectModal({ project, onClose, onConfirm }: RenameProjectModalProps) {
  const [name, setName] = useState(project?.name || '');
  const [description, setDescription] = useState(project?.description || '');

  if (!project) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onConfirm(project, name.trim(), description.trim());
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-xl dark:border-[#242F42] dark:bg-[#11161F]">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-[#1E2736]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Rename Project</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4 p-5 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Project Name</label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 px-3.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="rounded-md bg-blue-600 px-4 py-1.5 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface DeleteProjectModalProps {
  project: ProjectSummary | null;
  onClose: () => void;
  onConfirm: (project: ProjectSummary) => void;
}

export function DeleteProjectModal({ project, onClose, onConfirm }: DeleteProjectModalProps) {
  if (!project) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-xl dark:border-[#242F42] dark:bg-[#11161F]">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-[#1E2736]">
          <div className="flex items-center gap-2">
            <Trash2 className="h-4 w-4 text-rose-500" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Delete Project</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          <p className="leading-relaxed text-slate-600 dark:text-slate-400">
            Are you sure you want to delete{' '}
            <strong className="text-slate-900 dark:text-slate-100">{project.name}</strong>?
          </p>
          <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
            A backup snapshot of its files will be saved in <span className="font-mono">data/backups/{project.id}/</span> before the workspace is removed. Cloud backups in Firebase are never deleted by this action.
          </p>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 px-3.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onConfirm(project);
                onClose();
              }}
              className="rounded-md bg-rose-600 px-4 py-1.5 font-medium text-white hover:bg-rose-700"
            >
              Delete Project
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

