import { useState } from 'react';
import { Check, GitCompareArrows, Loader2, Maximize2, Play, Wrench, X } from 'lucide-react';
import { LearnPanel } from './LearnPanel';
import { LivePreviewPane } from './LivePreviewPane';
import type {
  AgentRole,
  DevelopmentSessionState,
  DifficultyLevel,
  LearningTrackerState,
  PendingFileChange,
  ProjectSummary,
} from '../types/ide';

export type RightPanelTab = 'preview' | 'learn' | 'assistant' | 'plan' | 'review' | 'activity';

interface RightAssistantPanelProps {
  project: ProjectSummary | undefined;
  refreshToken: number;
  previewMaximized: boolean;
  session: DevelopmentSessionState;
  learning: LearningTrackerState;
  activeFilePath: string | null;
  isBusy: boolean;
  streamingText: string;
  aiConfigured: boolean;
  lastErrorText: string;
  forceTab?: RightPanelTab | null;
  onForceTabConsumed?: () => void;
  onTabChange?: (tab: RightPanelTab) => void;
  onToggleMaximizePreview: () => void;
  onMinimizePreview: () => void;
  onInspectFile: (filePath: string) => void;
  onRuntimeLog: (level: 'info' | 'error', message: string) => void;
  onSwitchToPreviewProject: () => void;
  onSelectDiff: (change: PendingFileChange) => void;
  onDecideChange: (changeId: string, decision: 'approve' | 'reject' | 'revert') => void;
  onRunCommand: (commandKey: 'syntax_check' | 'node_test' | 'python_compile' | 'python_unittest' | 'security_scan') => void;
  onRepairLastError: () => void;
  onChangeDifficulty: (level: DifficultyLevel) => void;
  onExplainActiveFile: () => void;
  onMarkFile: (filePath: string, mark: 'understood' | 'review') => void;
  onGenerateQuiz: () => void;
  onAnswerQuiz: (questionId: string, optionIndex: number) => void;
  onGenerateSummary: () => void;
}

const ROLE_LABEL: Record<AgentRole, string> = {
  architect: 'Architect',
  project_manager: 'Project Manager',
  developer: 'Developer',
  reviewer: 'Reviewer',
  tester: 'Tester',
  debugger: 'Debugger',
};

export function RightAssistantPanel(props: RightAssistantPanelProps) {
  const [internalTab, setInternalTab] = useState<RightPanelTab>('preview');

  const tab = props.forceTab || internalTab;
  const setTab = (next: RightPanelTab) => {
    setInternalTab(next);
    props.onTabChange?.(next);
    props.onForceTabConsumed?.();
  };

  const pendingCount = props.session.pendingChanges.filter((c) => c.status === 'pending').length;

  return (
    <aside className="flex h-full flex-col border-l border-slate-200 bg-white dark:border-[#1E2736] dark:bg-[#0F141C]">
      <div className="flex items-center gap-0.5 overflow-x-auto border-b border-slate-200 px-2 py-2 dark:border-[#1E2736]">
        {(
          [
            ['preview', 'Live App'],
            ['learn', 'Learn'],
            ['assistant', 'AI'],
            ['plan', 'Plan'],
            ['review', pendingCount > 0 ? `Review (${pendingCount})` : 'Review'],
            ['activity', 'Log'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
              tab === id
                ? 'bg-blue-600/12 text-blue-700 dark:bg-blue-500/20 dark:text-blue-200'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#171D28]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {!props.aiConfigured && tab !== 'preview' && (
        <div className="border-b border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          Server AI key is not yet configured. Add GEMINI_API_KEY in Settings &gt; Secrets to run live generation.
        </div>
      )}

      <div className="flex-1 overflow-hidden">
        {tab === 'preview' ? (
          props.previewMaximized ? (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center">
              <Maximize2 className="h-5 w-5 text-blue-500" />
              <h3 className="mt-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                Viewing app in full center screen
              </h3>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                Click below to dock the developed system back into this right-hand panel.
              </p>
              <button
                type="button"
                onClick={props.onToggleMaximizePreview}
                className="mt-3 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                Dock Preview Here
              </button>
            </div>
          ) : (
            <LivePreviewPane
              project={props.project}
              refreshToken={props.refreshToken}
              isMaximized={false}
              isMinimized={false}
              learning={props.learning}
              onToggleMaximize={props.onToggleMaximizePreview}
              onToggleMinimize={props.onMinimizePreview}
              onInspectFile={props.onInspectFile}
              onRuntimeLog={props.onRuntimeLog}
              onSwitchToPreviewProject={props.onSwitchToPreviewProject}
            />
          )
        ) : tab === 'learn' ? (
          <LearnPanel
            learning={props.learning}
            activeFilePath={props.activeFilePath}
            isBusy={props.isBusy}
            onChangeDifficulty={props.onChangeDifficulty}
            onExplainActiveFile={props.onExplainActiveFile}
            onMarkFile={props.onMarkFile}
            onGenerateQuiz={props.onGenerateQuiz}
            onAnswerQuiz={props.onAnswerQuiz}
            onGenerateSummary={props.onGenerateSummary}
          />
        ) : (
          <div className="h-full overflow-auto">
            {tab === 'assistant' && (
              <div className="flex flex-col gap-3 p-3">
                {props.session.messages.length === 0 && !props.streamingText && (
                  <div className="space-y-2 py-2">
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      Use the prompt bar in the center workspace to build automatically, stage agent diffs, or ask questions about your code. Responses and history appear here.
                    </p>
                  </div>
                )}

                {props.session.messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-md px-3 py-2 text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-slate-100 text-slate-900 dark:bg-[#18202D] dark:text-slate-100'
                        : 'border border-slate-200 bg-white text-slate-800 dark:border-[#1E2736] dark:bg-[#121822] dark:text-slate-200'
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                      <span className="font-medium">
                        {msg.role === 'user' ? 'You' : ROLE_LABEL[msg.agentRole || 'architect']}
                      </span>
                      <span className="tabular-nums">
                        {msg.proposedChangesCount ? `${msg.proposedChangesCount} file(s) staged · ` : ''}
                        {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <div className="whitespace-pre-wrap break-words">{msg.content}</div>
                  </div>
                ))}

                {props.streamingText && (
                  <div className="rounded-md border border-blue-200 bg-blue-50/40 px-3 py-2 text-xs leading-relaxed text-slate-800 dark:border-blue-900/50 dark:bg-[#121822] dark:text-slate-200">
                    <div className="mb-1 text-[10px] font-medium text-blue-600 dark:text-blue-400">
                      Streaming response
                    </div>
                    <div className="whitespace-pre-wrap break-words">{props.streamingText}</div>
                  </div>
                )}

                {props.isBusy && !props.streamingText && (
                  <div className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2.5 text-xs text-slate-600 dark:border-[#1E2736] dark:text-slate-300">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-500" />
                    <span>Thinking and updating project workspace...</span>
                  </div>
                )}

                {props.lastErrorText && (
                  <button
                    type="button"
                    onClick={props.onRepairLastError}
                    disabled={props.isBusy}
                    className="inline-flex items-center justify-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                  >
                    <Wrench className="h-3.5 w-3.5" />
                    Diagnose &amp; Repair Latest Failure
                  </button>
                )}
              </div>
            )}

            {tab === 'plan' && (
              <div className="p-3 space-y-3">
                {props.learning.stages.length > 0 && (
                  <div className="space-y-2 border-b border-slate-200 pb-3 dark:border-[#1E2736]">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Development Stages
                    </div>
                    {props.learning.stages.map((st) => (
                      <div key={st.id} className="text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            {st.order}. {st.title}
                          </span>
                          <span className="text-[10px] capitalize text-slate-500">
                            {st.status.replace('_', ' ')}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">{st.description}</div>
                      </div>
                    ))}
                  </div>
                )}

                {props.session.lastPlanSummary && (
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {props.session.lastPlanSummary}
                  </p>
                )}
                {props.session.tasks.length === 0 && props.learning.stages.length === 0 ? (
                  <div className="text-xs text-slate-500">
                    No active development plan yet. Enter a project prompt in the center workspace.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {props.session.tasks.map((task, idx) => (
                      <div key={task.id} className="border-b border-slate-200 pb-2.5 dark:border-[#1E2736]">
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                          <span className="mr-1.5 font-mono text-slate-400 tabular-nums">{idx + 1}.</span>
                          {task.title}
                        </div>
                        <div className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                          {task.description}
                        </div>
                        <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {ROLE_LABEL[task.owner]} · <span className="capitalize">{task.status.replace('_', ' ')}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'review' && (
              <div className="p-3 space-y-3">
                {props.session.pendingCommands.filter((c) => c.status === 'pending').length > 0 && (
                  <div className="space-y-2 border-b border-slate-200 pb-3 dark:border-[#1E2736]">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Command Approvals
                    </div>
                    {props.session.pendingCommands
                      .filter((c) => c.status === 'pending')
                      .slice(0, 3)
                      .map((cmd) => (
                        <div key={cmd.id} className="rounded-md border border-slate-200 p-2.5 dark:border-[#1E2736]">
                          <div className="text-xs font-medium text-slate-800 dark:text-slate-200">{cmd.label}</div>
                          <div className="mt-0.5 text-[11px] text-slate-500">{cmd.reason}</div>
                          <button
                            type="button"
                            onClick={() =>
                              props.onRunCommand(
                                cmd.commandKey as
                                  | 'syntax_check'
                                  | 'node_test'
                                  | 'python_compile'
                                  | 'python_unittest'
                                  | 'security_scan'
                              )
                            }
                            className="mt-2 inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-700"
                          >
                            <Play className="h-3 w-3" />
                            Run Approved Check
                          </button>
                        </div>
                      ))}
                  </div>
                )}

                {props.session.pendingChanges.length === 0 ? (
                  <div className="text-xs text-slate-500">
                    No staged file diffs yet. Edits proposed in Agent Diff mode appear here for review before overwriting your files.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {props.session.pendingChanges.map((change) => (
                      <div key={change.id} className="border-b border-slate-200 pb-2.5 dark:border-[#1E2736]">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => props.onSelectDiff(change)}
                            className="flex min-w-0 items-center gap-1.5 text-left font-mono text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
                          >
                            <GitCompareArrows className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{change.path}</span>
                          </button>
                          <span className="shrink-0 text-[10px] capitalize text-slate-500">
                            {change.action} · {change.status}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">{change.rationale}</div>
                        {change.status === 'pending' && (
                          <div className="mt-2 flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => props.onDecideChange(change.id, 'approve')}
                              className="inline-flex items-center gap-1 rounded bg-blue-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-blue-700"
                            >
                              <Check className="h-3 w-3" />
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => props.onDecideChange(change.id, 'reject')}
                              className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <X className="h-3 w-3" />
                              Reject
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'activity' && (
              <div className="p-3 space-y-2">
                {props.session.activity.length === 0 ? (
                  <div className="text-xs text-slate-500">Activity timeline will appear here.</div>
                ) : (
                  props.session.activity.map((item) => (
                    <div key={item.id} className="border-b border-slate-200 pb-2 text-xs dark:border-[#1E2736]">
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>
                          {ROLE_LABEL[item.role]} · {item.phase}
                        </span>
                        <span className="font-mono tabular-nums">
                          {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <div className="mt-0.5 text-slate-800 dark:text-slate-200">{item.message}</div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
