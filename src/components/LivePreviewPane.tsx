import { useEffect, useState } from 'react';
import { Monitor, RefreshCw, Smartphone, Tablet } from 'lucide-react';
import type { ProjectSummary } from '../types/ide';

interface LivePreviewPaneProps {
  project: ProjectSummary | undefined;
  refreshToken: number;
  onRuntimeLog: (level: 'info' | 'error', message: string) => void;
  onSwitchToPreviewProject: () => void;
}

export function LivePreviewPane({
  project,
  refreshToken,
  onRuntimeLog,
  onSwitchToPreviewProject,
}: LivePreviewPaneProps) {
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      if (event.data?.type === 'autocoder-preview-log') {
        onRuntimeLog(event.data.level === 'error' ? 'error' : 'info', String(event.data.message || ''));
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [onRuntimeLog]);

  if (!project) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-sm text-slate-500">
        Select a project to preview.
      </div>
    );
  }

  const widthClass =
    viewport === 'mobile' ? 'w-[375px]' : viewport === 'tablet' ? 'w-[768px]' : 'w-full';

  const previewUrl = `/api/preview/${encodeURIComponent(project.id)}?v=${refreshToken}-${nonce}`;

  return (
    <div className="flex h-full flex-col bg-slate-100 dark:bg-[#0B0E14]">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-1.5 dark:border-[#1E2736] dark:bg-[#11161F]">
        <div className="min-w-0 flex-1 truncate font-mono text-xs text-slate-500 dark:text-slate-400">
          preview://{project.id}/index.html
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <div className="flex items-center rounded-md bg-slate-100 p-0.5 dark:bg-[#171D28]">
            <button
              type="button"
              onClick={() => setViewport('desktop')}
              title="Desktop preview"
              aria-label="Desktop preview"
              className={`rounded p-1 ${viewport === 'desktop' ? 'bg-white text-slate-900 shadow-xs dark:bg-[#242E40] dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}
            >
              <Monitor className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewport('tablet')}
              title="Tablet preview"
              aria-label="Tablet preview"
              className={`rounded p-1 ${viewport === 'tablet' ? 'bg-white text-slate-900 shadow-xs dark:bg-[#242E40] dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}
            >
              <Tablet className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewport('mobile')}
              title="Mobile preview"
              aria-label="Mobile preview"
              className={`rounded p-1 ${viewport === 'mobile' ? 'bg-white text-slate-900 shadow-xs dark:bg-[#242E40] dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}
            >
              <Smartphone className="h-3.5 w-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setNonce((n) => n + 1)}
            title="Refresh preview"
            aria-label="Refresh preview"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {!project.previewable ? (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            No web entry point in {project.name}
          </h3>
          <p className="mt-2 max-w-sm text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            This project is a Python / PySide6 backend & desktop workspace. Run Python syntax checks or security scans in the bottom panel, download the ZIP to launch locally, or switch to TaskFlow Studio to preview a live web app.
          </p>
          <button
            type="button"
            onClick={onSwitchToPreviewProject}
            className="mt-4 rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
          >
            Open TaskFlow Studio Preview
          </button>
        </div>
      ) : (
        <div className="flex flex-1 items-stretch justify-center overflow-auto p-3">
          <iframe
            key={previewUrl}
            title={`Preview ${project.name}`}
            src={previewUrl}
            sandbox="allow-scripts allow-forms allow-modals"
            className={`${widthClass} h-full min-h-[320px] rounded-md border border-slate-300 bg-white dark:border-slate-700`}
          />
        </div>
      )}
    </div>
  );
}
