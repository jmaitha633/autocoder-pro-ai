import { diffLines } from 'diff';
import { Check, RotateCcw, X } from 'lucide-react';
import type { PendingFileChange } from '../types/ide';

interface DiffReviewPanelProps {
  change: PendingFileChange;
  onDecision: (changeId: string, decision: 'approve' | 'reject' | 'revert') => void;
  onClose?: () => void;
}

export function DiffReviewPanel({ change, onDecision, onClose }: DiffReviewPanelProps) {
  const parts = diffLines(change.originalContent || '', change.proposedContent || '');
  let added = 0;
  let removed = 0;
  for (const part of parts) {
    const count = part.value.split('\n').filter((_, idx, arr) => !(idx === arr.length - 1 && part.value.endsWith('\n'))).length;
    if (part.added) added += count;
    if (part.removed) removed += count;
  }

  return (
    <div className="flex h-full flex-col bg-white dark:bg-[#0E1219]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-2.5 dark:border-[#1E2736]">
        <div className="min-w-0">
          <div className="truncate font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
            {change.path}
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="capitalize">{change.action}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">+{added}</span>
            <span className="font-mono tabular-nums text-rose-600 dark:text-rose-400">-{removed}</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{change.status}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {change.status === 'pending' && (
            <>
              <button
                type="button"
                onClick={() => onDecision(change.id, 'approve')}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap"
              >
                <Check className="h-3.5 w-3.5" />
                Approve
              </button>
              <button
                type="button"
                onClick={() => onDecision(change.id, 'reject')}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <X className="h-3.5 w-3.5" />
                Reject
              </button>
            </>
          )}
          {change.status === 'approved' && (
            <button
              type="button"
              onClick={() => onDecision(change.id, 'revert')}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Undo Change
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              aria-label="Close diff view"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {change.rationale && (
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600 dark:border-[#1E2736] dark:bg-[#11161F] dark:text-slate-300">
          {change.rationale}
        </div>
      )}

      <div className="flex-1 overflow-auto font-mono text-xs leading-6">
        {change.action === 'delete' ? (
          <div className="p-4 text-rose-600 dark:text-rose-400">
            This change deletes <strong>{change.path}</strong>. A backup snapshot will be preserved before removal.
          </div>
        ) : (
          <pre className="m-0 min-w-max py-2">
            {parts.map((part, idx) => {
              const cls = part.added
                ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                : part.removed
                ? 'bg-rose-500/12 text-rose-800 dark:text-rose-200'
                : 'text-slate-700 dark:text-slate-300';
              const prefix = part.added ? '+' : part.removed ? '-' : ' ';
              const lines = part.value.split('\n');
              if (lines[lines.length - 1] === '') lines.pop();
              return (
                <div key={idx} className={cls}>
                  {lines.map((line, lIdx) => (
                    <div key={lIdx} className="px-4 whitespace-pre">
                      <span className="mr-3 inline-block w-3 select-none opacity-60">{prefix}</span>
                      {line}
                    </div>
                  ))}
                </div>
              );
            })}
          </pre>
        )}
      </div>
    </div>
  );
}
