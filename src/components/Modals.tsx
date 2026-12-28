import { useState } from 'react';
import { X } from 'lucide-react';
import type { AppSettings, ServerConfigInfo, SupportedLanguage } from '../types/ide';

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
  onClose: () => void;
  onChange: (next: AppSettings) => void;
}

export function SettingsModal({ open, settings, serverConfig, onClose, onChange }: SettingsModalProps) {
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
              <span className="font-mono text-slate-900 dark:text-slate-200">{serverConfig?.nodeVersion || '—'}</span>
            </div>
            <p className="pt-1 text-[11px] text-slate-500">
              API credentials remain strictly server-side in environment variables. The downloadable Python companion bundle also supports OpenAI Responses API via your local .env file.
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
