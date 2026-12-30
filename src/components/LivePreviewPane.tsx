import { useEffect, useState } from 'react';
import {
  Check,
  Columns2,
  Copy,
  ExternalLink,
  FileCode2,
  Layers,
  Maximize2,
  Minimize2,
  Monitor,
  RefreshCw,
  Smartphone,
  Tablet,
} from 'lucide-react';
import { api } from '../lib/api';
import { auth } from '../lib/firebase';
import type { LearningTrackerState, ProjectSummary } from '../types/ide';

interface LivePreviewPaneProps {
  project: ProjectSummary | undefined;
  refreshToken: number;
  isMaximized?: boolean;
  isMinimized?: boolean;
  learning?: LearningTrackerState;
  onToggleMaximize?: () => void;
  onToggleMinimize?: () => void;
  onInspectFile?: (filePath: string) => void;
  onRuntimeLog: (level: 'info' | 'error', message: string) => void;
  onSwitchToPreviewProject: () => void;
}

export function LivePreviewPane({
  project,
  refreshToken,
  isMaximized,
  isMinimized,
  learning,
  onToggleMaximize,
  onToggleMinimize,
  onInspectFile,
  onRuntimeLog,
  onSwitchToPreviewProject,
}: LivePreviewPaneProps) {
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [nonce, setNonce] = useState(0);
  const [copied, setCopied] = useState(false);
  const [showFeatures, setShowFeatures] = useState(false);
  const [previewToken, setPreviewToken] = useState('');
  const [previewError, setPreviewError] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!project?.id || !project.previewable || !auth.currentUser) {
      setPreviewToken('');
      setPreviewError('');
      setPreviewLoading(false);
      return;
    }
    setPreviewError('');
    setPreviewLoading(true);
    void api
      .getPreviewToken(project.id)
      .then((res) => {
        if (!cancelled) {
          setPreviewToken(res.token);
          setPreviewLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPreviewToken('');
          setPreviewError((err as Error).message || 'Sign in to preview this project.');
          setPreviewLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [project?.id, project?.previewable, refreshToken, nonce]);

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

  const baseAppPath = `/api/preview/${encodeURIComponent(project.id)}`;
  const appPath = previewToken ? `${baseAppPath}?token=${encodeURIComponent(previewToken)}` : baseAppPath;
  const previewUrl = previewToken ? `${appPath}&v=${refreshToken}-${nonce}` : '';
  const fullAppUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${baseAppPath}` : baseAppPath;

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(fullAppUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const featureFiles = learning?.fileQueue || [];

  // Compact minimized dock bar so user has full code view while keeping quick preview access
  if (isMinimized) {
    return (
      <div className="flex h-9 items-center justify-between gap-2 border-t border-slate-200 bg-white px-3 text-xs dark:border-[#1E2736] dark:bg-[#11161F]">
        <div className="flex min-w-0 items-center gap-2">
          <span className="font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
            Preview minimized
          </span>
          <span className="text-slate-400" aria-hidden="true">·</span>
          <span className="truncate font-mono text-[11px] text-slate-500">
            {project.previewable ? fullAppUrl : project.name}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {project.previewable && (
            <>
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                {copied ? 'Copied' : 'Copy URL'}
              </button>
              {previewToken ? (
                <a
                  href={appPath}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded bg-blue-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-blue-700 whitespace-nowrap"
                >
                  <ExternalLink className="h-3 w-3" />
                  Open App
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  title={previewError || 'Secure preview is loading'}
                  className="inline-flex cursor-not-allowed items-center gap-1 rounded bg-blue-600/40 px-2 py-1 text-[11px] font-medium text-white whitespace-nowrap"
                >
                  <ExternalLink className="h-3 w-3" />
                  Open App
                </button>
              )}
            </>
          )}
          {onToggleMinimize && (
            <button
              type="button"
              onClick={onToggleMinimize}
              title="Restore preview"
              aria-label="Restore preview"
              className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-[#283448] dark:text-slate-200 dark:hover:bg-[#1E2738] whitespace-nowrap"
            >
              <Columns2 className="h-3 w-3" />
              Restore
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-slate-100 dark:bg-[#0B0E14]">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-1.5 dark:border-[#1E2736] dark:bg-[#11161F]">
        <div
          className="min-w-0 flex-1 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400"
          title={fullAppUrl}
        >
          {project.previewable ? fullAppUrl : `No web entry in ${project.id}`}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {featureFiles.length > 0 && (
            <button
              type="button"
              onClick={() => setShowFeatures((v) => !v)}
              title="Explore app features and edit source files"
              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
                showFeatures
                  ? 'bg-blue-600/12 text-blue-700 dark:bg-blue-500/20 dark:text-blue-200'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Layers className="h-3 w-3" />
              Features ({featureFiles.length})
            </button>
          )}
          {project.previewable && (
            <>
              <button
                type="button"
                onClick={handleCopyUrl}
                title="Copy live app URL"
                aria-label="Copy live app URL"
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy URL'}
              </button>
              {previewToken ? (
                <a
                  href={appPath}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Open full developed app in new tab"
                  aria-label="Open full developed app in new tab"
                  className="inline-flex items-center gap-1 rounded bg-blue-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-blue-700 whitespace-nowrap"
                >
                  <ExternalLink className="h-3 w-3" />
                  Open App
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  title={previewError || 'Secure preview is loading'}
                  aria-label="Open full developed app in new tab"
                  className="inline-flex cursor-not-allowed items-center gap-1 rounded bg-blue-600/40 px-2 py-1 text-[11px] font-medium text-white whitespace-nowrap"
                >
                  <ExternalLink className="h-3 w-3" />
                  Open App
                </button>
              )}
            </>
          )}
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
          {onToggleMaximize && (
            <button
              type="button"
              onClick={onToggleMaximize}
              title={isMaximized ? 'Back to split editor + preview' : 'Expand full preview'}
              aria-label={isMaximized ? 'Back to split editor + preview' : 'Expand full preview'}
              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              {isMaximized ? <Columns2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          )}
          {onToggleMinimize && (
            <button
              type="button"
              onClick={onToggleMinimize}
              title="Minimize preview screen"
              aria-label="Minimize preview screen"
              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <Minimize2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {showFeatures && featureFiles.length > 0 && (
        <div className="max-h-40 overflow-y-auto border-b border-slate-200 bg-white px-3 py-2 dark:border-[#1E2736] dark:bg-[#0F141C]">
          <div className="mb-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-200">
            Navigate features &amp; click any file to inspect or edit
          </div>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {featureFiles.map((f) => {
              const exp = learning?.explanations[f.path];
              return (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => {
                    onInspectFile?.(f.path);
                    setShowFeatures(false);
                  }}
                  className="flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 p-2 text-left hover:border-blue-400 dark:border-[#1E2736] dark:bg-[#141A24] dark:hover:border-blue-500/60"
                >
                  <FileCode2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-500" />
                  <div className="min-w-0">
                    <div className="truncate font-mono text-[11px] font-medium text-slate-900 dark:text-slate-100">
                      {f.path}
                    </div>
                    <div className="line-clamp-2 text-[10px] leading-snug text-slate-500 dark:text-slate-400">
                      {exp?.summary || f.purpose}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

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
      ) : !previewToken ? (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {previewError
              ? 'Preview unavailable'
              : !auth.currentUser
                ? 'Sign in to preview this project'
                : 'Preparing secure preview…'}
          </h3>
          <p className="mt-2 max-w-sm text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {previewError
              ? previewError
              : !auth.currentUser
                ? 'Project previews use short-lived signed links tied to your account. Sign in with Google to open the live preview.'
                : 'Requesting a short-lived signed preview token for this workspace.'}
          </p>
          {previewError && !previewLoading && (
            <button
              type="button"
              onClick={() => setNonce((n) => n + 1)}
              className="mt-4 rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              Retry Preview
            </button>
          )}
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
