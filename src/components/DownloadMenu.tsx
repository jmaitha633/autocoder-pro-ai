import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, FileCode2, FolderArchive, Package } from 'lucide-react';
import { api } from '../lib/api';

interface DownloadMenuProps {
  projectId: string;
  projectName?: string;
  activeFilePath?: string | null;
  activeFileIsCompanion?: boolean;
}

export function DownloadMenu({
  projectId,
  projectName,
  activeFilePath,
  activeFileIsCompanion,
}: DownloadMenuProps) {
  const [open, setOpen] = useState(false);
  const [downloadErr, setDownloadErr] = useState('');
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const canDownloadFile = Boolean(projectId && activeFilePath && !activeFileIsCompanion);
  const shortFileName = activeFilePath ? activeFilePath.split('/').pop() || activeFilePath : '';

  const runDownload = async (fn: () => Promise<void>) => {
    setDownloadErr('');
    setOpen(false);
    try {
      await fn();
    } catch (err) {
      setDownloadErr((err as Error).message || 'Download failed.');
    }
  };

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        title={downloadErr || 'Download project files'}
        className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#2A3548] dark:bg-[#141B27] dark:text-slate-200 dark:hover:bg-[#1C2636] whitespace-nowrap"
      >
        <Download className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Download</span>
        <ChevronDown className="h-3 w-3 opacity-70" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-1.5 w-60 rounded-lg border border-slate-200 bg-white p-1 shadow-xl dark:border-[#243044] dark:bg-[#111722]"
        >
          <button
            type="button"
            role="menuitem"
            disabled={!projectId}
            onClick={() => void runDownload(() => api.downloadProjectZip(projectId))}
            className="flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left text-xs text-slate-800 transition-colors hover:bg-slate-100 disabled:pointer-events-none disabled:opacity-40 dark:text-slate-100 dark:hover:bg-[#1A2434]"
          >
            <FolderArchive className="mt-0.5 h-4 w-4 shrink-0 text-blue-500" />
            <div className="min-w-0">
              <div className="font-medium">Project ZIP Archive</div>
              <div className="truncate text-[10px] text-slate-500">
                {projectName || 'Active project'} (all files)
              </div>
            </div>
          </button>

          {canDownloadFile ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => void runDownload(() => api.downloadProjectFile(projectId, activeFilePath!))}
              className="flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left text-xs text-slate-800 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-[#1A2434]"
            >
              <FileCode2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
              <div className="min-w-0">
                <div className="font-medium">Active File</div>
                <div className="truncate font-mono text-[10px] text-slate-500">{shortFileName}</div>
              </div>
            </button>
          ) : (
            <div className="flex items-start gap-2.5 rounded-md px-2.5 py-2 text-xs text-slate-400">
              <FileCode2 className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-medium">Active File</div>
                <div className="text-[10px]">Open a project file to download</div>
              </div>
            </div>
          )}

          <div className="my-1 border-t border-slate-200 dark:border-[#1E2736]" />

          <button
            type="button"
            role="menuitem"
            onClick={() => void runDownload(() => api.downloadCompanionZip())}
            className="flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left text-xs text-slate-800 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-[#1A2434]"
          >
            <Package className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
            <div className="min-w-0">
              <div className="font-medium">Desktop &amp; Sublime Bundle</div>
              <div className="text-[10px] text-slate-500">Phase 1 companion ZIP</div>
            </div>
          </button>
        </div>
      )}
    </div>
  );
}
