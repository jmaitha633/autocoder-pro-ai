import { useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Pause,
  Play,
  RotateCcw,
  Square,
} from 'lucide-react';
import type {
  BuildRunMode,
  CodingSpeed,
  ExecutionLearningMode,
  LearningTrackerState,
} from '../types/ide';

interface LiveBuildDashboardProps {
  projectName: string;
  learning: LearningTrackerState;
  isStreaming: boolean;
  isPaused: boolean;
  currentStreamingPath: string | null;
  errorCount: number;
  testsCompleted: number;
  appUrl?: string | null;
  onStartCoding: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onRestartStage: () => void;
  onRestartProject: () => void;
  onPrevFile: () => void;
  onNextFile: () => void;
  onChangeSpeed: (speed: CodingSpeed) => void;
  onChangeRunMode: (mode: BuildRunMode) => void;
  onChangeExecutionMode?: (mode: ExecutionLearningMode) => void;
}

const SPEED_OPTIONS: Array<{ id: CodingSpeed; label: string }> = [
  { id: 'very_slow', label: 'Very slow (line by line)' },
  { id: 'slow', label: 'Slow' },
  { id: 'normal', label: 'Normal' },
  { id: 'fast', label: 'Fast' },
  { id: 'instant', label: 'Instant' },
];

export function LiveBuildDashboard(props: LiveBuildDashboardProps) {
  const [copiedUrl, setCopiedUrl] = useState(false);
  const { learning, isStreaming, isPaused } = props;
  const totalFiles = learning.fileQueue.length;
  if (totalFiles === 0 && !isStreaming) return null;

  const fullUrl =
    props.appUrl && typeof window !== 'undefined'
      ? `${window.location.origin}${props.appUrl}`
      : props.appUrl || '';

  const completedFiles = learning.fileQueue.filter((f) => f.status === 'completed').length;
  const remainingFiles = Math.max(0, totalFiles - completedFiles);
  const progressPct = totalFiles > 0 ? Math.round((completedFiles / totalFiles) * 100) : 0;
  const currentItem = learning.fileQueue[learning.currentFileIndex];
  const activeStage =
    learning.stages.find((s) => s.id === currentItem?.stageId) ||
    learning.stages.find((s) => s.status === 'in_progress') ||
    learning.stages[0];

  return (
    <div className="shrink-0 border-b border-slate-200 bg-slate-50 px-3 py-2 dark:border-[#1E2736] dark:bg-[#111722]">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
              {activeStage ? `Stage ${activeStage.order}: ${activeStage.title}` : props.projectName}
            </span>
            <span className="text-slate-400" aria-hidden="true">·</span>
            <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400 truncate">
              {props.currentStreamingPath || currentItem?.path || 'Ready'}
            </span>
            <span className="text-slate-400" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-400">
              {completedFiles}/{totalFiles} files ({remainingFiles} left)
            </span>
            {currentItem && (
              <>
                <span className="text-slate-400" aria-hidden="true">·</span>
                <span className="capitalize text-[11px] text-slate-500">{currentItem.language}</span>
              </>
            )}
            <span className="text-slate-400" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-[11px] text-slate-500">
              {props.errorCount} errors · {props.testsCompleted} tests
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2">
            <div className="h-1.5 flex-1 max-w-sm overflow-hidden rounded-full bg-slate-200 dark:bg-[#1E2736]">
              <div
                className="h-full bg-blue-600 transition-transform duration-200"
                style={{ transformOrigin: 'left', transform: `scaleX(${Math.max(0.02, progressPct / 100)})` }}
              />
            </div>
            <span className="font-mono text-[11px] tabular-nums text-slate-500">{progressPct}%</span>
            <span className="truncate text-[11px] text-slate-600 dark:text-slate-400">
              {learning.activeActivity}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {props.appUrl && (
            <>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(fullUrl);
                    setCopiedUrl(true);
                    setTimeout(() => setCopiedUrl(false), 1800);
                  } catch {
                    // ignore clipboard errors
                  }
                }}
                title="Copy full developed app URL"
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-[#283448] dark:bg-[#171E2B] dark:text-slate-200 dark:hover:bg-[#1F293A] whitespace-nowrap"
              >
                {copiedUrl ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                {copiedUrl ? 'Copied' : 'Copy Link'}
              </button>
              <a
                href={props.appUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-700 whitespace-nowrap"
              >
                <ExternalLink className="h-3 w-3" />
                Open Live App
              </a>
            </>
          )}

          <select
            aria-label="Coding speed"
            value={learning.codingSpeed}
            onChange={(e) => props.onChangeSpeed(e.target.value as CodingSpeed)}
            className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800 outline-none focus:border-blue-500 dark:border-[#283448] dark:bg-[#171E2B] dark:text-slate-200"
          >
            {SPEED_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                Speed: {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Run mode"
            value={learning.runMode}
            onChange={(e) => props.onChangeRunMode(e.target.value as BuildRunMode)}
            className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800 outline-none focus:border-blue-500 dark:border-[#283448] dark:bg-[#171E2B] dark:text-slate-200"
          >
            <option value="step">Step-by-step</option>
            <option value="auto">Automatic</option>
          </select>

          {props.onChangeExecutionMode && (
            <select
              aria-label="Learning and execution mode"
              value={learning.executionMode || 'learn'}
              onChange={(e) => props.onChangeExecutionMode?.(e.target.value as ExecutionLearningMode)}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800 outline-none focus:border-blue-500 dark:border-[#283448] dark:bg-[#171E2B] dark:text-slate-200"
            >
              <option value="learn">Mode: Learn While AI Works</option>
              <option value="guided">Mode: Guided Work</option>
              <option value="execute">Mode: Execution Mode</option>
            </select>
          )}

          {!isStreaming && (
            <button
              type="button"
              onClick={props.onStartCoding}
              className="inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-700 whitespace-nowrap"
            >
              <Play className="h-3 w-3" />
              {completedFiles > 0 && remainingFiles > 0 ? 'Write Next' : 'Start Coding'}
            </button>
          )}

          {isStreaming && !isPaused && (
            <button
              type="button"
              onClick={props.onPause}
              className="inline-flex items-center gap-1 rounded border border-amber-400 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200 whitespace-nowrap"
            >
              <Pause className="h-3 w-3" />
              Pause
            </button>
          )}

          {isStreaming && isPaused && (
            <button
              type="button"
              onClick={props.onResume}
              className="inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-700 whitespace-nowrap"
            >
              <Play className="h-3 w-3" />
              Resume
            </button>
          )}

          {isStreaming && (
            <button
              type="button"
              onClick={props.onStop}
              title="Stop generation (keeps partial code)"
              aria-label="Stop generation"
              className="inline-flex items-center gap-1 rounded border border-rose-300 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/40"
            >
              <Square className="h-3 w-3" />
              Stop
            </button>
          )}

          <button
            type="button"
            onClick={props.onPrevFile}
            disabled={isStreaming || learning.currentFileIndex <= 0}
            title="Previous file"
            aria-label="Previous file"
            className="rounded border border-slate-300 p-1 text-slate-600 hover:bg-slate-200 disabled:opacity-40 dark:border-[#283448] dark:text-slate-300 dark:hover:bg-[#1A2332]"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={props.onNextFile}
            disabled={isStreaming || learning.currentFileIndex >= totalFiles - 1}
            title="Next file"
            aria-label="Next file"
            className="rounded border border-slate-300 p-1 text-slate-600 hover:bg-slate-200 disabled:opacity-40 dark:border-[#283448] dark:text-slate-300 dark:hover:bg-[#1A2332]"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={props.onRestartStage}
            disabled={isStreaming}
            title="Restart current file"
            aria-label="Restart current file"
            className="rounded border border-slate-300 p-1 text-slate-600 hover:bg-slate-200 disabled:opacity-40 dark:border-[#283448] dark:text-slate-300 dark:hover:bg-[#1A2332]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={props.onRestartProject}
            title="Restart entire project"
            aria-label="Restart entire project"
            className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-950/70 whitespace-nowrap"
          >
            <RotateCcw className="h-3 w-3" />
            Restart Project
          </button>
        </div>
      </div>
    </div>
  );
}
