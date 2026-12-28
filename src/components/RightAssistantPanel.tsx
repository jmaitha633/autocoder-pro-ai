import { useState } from 'react';
import { Check, GitCompareArrows, Loader2, Play, Send, Wrench, X } from 'lucide-react';
import { LearnPanel } from './LearnPanel';
import type {
  AgentRole,
  DevelopmentSessionState,
  DifficultyLevel,
  LearningTrackerState,
  PendingFileChange,
} from '../types/ide';

interface RightAssistantPanelProps {
  session: DevelopmentSessionState;
  learning: LearningTrackerState;
  activeFilePath: string | null;
  isBusy: boolean;
  isStreamingCode: boolean;
  streamingText: string;
  aiConfigured: boolean;
  lastErrorText: string;
  forceTab?: 'assistant' | 'learn' | 'plan' | 'review' | 'activity' | null;
  onForceTabConsumed?: () => void;
  onStartLearningBuild: (prompt: string) => void;
  onRunAutonomousBuild: (prompt: string) => void;
  onSendChat: (prompt: string) => void;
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

const QUICK_PROMPTS = [
  'Build a personal budget tracker with categories, charts, and localStorage persistence',
  'Create a responsive recipe book web app with search, favorites, and unit tests',
  'Add a /api/projects CRUD router and SQLite persistence to backend/main.py',
];

export function RightAssistantPanel(props: RightAssistantPanelProps) {
  const [internalTab, setInternalTab] = useState<'assistant' | 'learn' | 'plan' | 'review' | 'activity'>('assistant');
  const [mode, setMode] = useState<'live_learn' | 'build' | 'ask'>('live_learn');
  const [prompt, setPrompt] = useState('');

  const tab = props.forceTab || internalTab;
  const setTab = (next: 'assistant' | 'learn' | 'plan' | 'review' | 'activity') => {
    setInternalTab(next);
    props.onForceTabConsumed?.();
  };

  const pendingCount = props.session.pendingChanges.filter((c) => c.status === 'pending').length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = prompt.trim();
    if (!cleaned || props.isBusy || props.isStreamingCode) return;
    if (mode === 'live_learn') {
      props.onStartLearningBuild(cleaned);
    } else if (mode === 'build') {
      props.onRunAutonomousBuild(cleaned);
    } else {
      props.onSendChat(cleaned);
    }
    setPrompt('');
  };

  return (
    <aside className="flex h-full flex-col border-l border-slate-200 bg-white dark:border-[#1E2736] dark:bg-[#0F141C]">
      <div className="flex items-center gap-0.5 overflow-x-auto border-b border-slate-200 px-2 py-2 dark:border-[#1E2736]">
        {(
          [
            ['assistant', 'AI'],
            ['learn', 'Learn'],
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

      {!props.aiConfigured && (
        <div className="border-b border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          Server AI key is not yet configured. Add GEMINI_API_KEY in Settings &gt; Secrets to run live generation.
        </div>
      )}

      <div className="flex-1 overflow-hidden">
        {tab === 'learn' ? (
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
                  <div className="space-y-3 py-2">
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      Describe an app idea in <strong>Auto Build</strong> mode and JKcode AI will automatically analyze requirements, plan stages, create folders, stream every file with live highlighting, explain each file, and run checks. Switch to <strong>Agent Diff</strong> for staged reviews or <strong>Ask</strong> for Q&amp;A.
                    </p>
                    <div className="space-y-1.5">
                      {QUICK_PROMPTS.map((qp) => (
                        <button
                          key={qp}
                          type="button"
                          onClick={() => setPrompt(qp)}
                          className="block w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-left text-[11px] text-slate-700 hover:border-blue-400 dark:border-[#1E2736] dark:bg-[#141A24] dark:text-slate-300 dark:hover:border-blue-500/60"
                        >
                          {qp}
                        </button>
                      ))}
                    </div>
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
                    No active development plan yet. Enter a project prompt in Live Teach or Agent Diff mode.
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

      <form onSubmit={handleSubmit} className="border-t border-slate-200 p-3 dark:border-[#1E2736]">
        <div className="mb-2 flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-0.5 rounded-md bg-slate-100 p-0.5 dark:bg-[#171D28]">
            {(
              [
                ['live_learn', 'Auto Build'],
                ['build', 'Agent Diff'],
                ['ask', 'Ask'],
              ] as const
            ).map(([mId, label]) => (
              <button
                key={mId}
                type="button"
                onClick={() => setMode(mId)}
                className={`rounded px-2 py-0.5 font-medium whitespace-nowrap ${
                  mode === mId
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#253044] dark:text-white'
                    : 'text-slate-500'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {props.activeFilePath && (
            <span className="max-w-[100px] truncate font-mono text-slate-400" title={props.activeFilePath}>
              {props.activeFilePath}
            </span>
          )}
        </div>

        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSubmit(e);
            }
          }}
          rows={3}
          placeholder={
            mode === 'live_learn'
              ? 'Describe your project — JKcode AI will analyze it and write all files automatically...'
              : mode === 'build'
              ? 'Describe edits to stage for line-by-line diff review...'
              : 'Ask about the current code or concept without losing progress...'
          }
          className="w-full resize-none rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#141A24] dark:text-slate-100"
        />
        <div className="mt-2 flex items-center justify-between">
          <span className="text-[10px] text-slate-400">Enter to start · Shift+Enter newline</span>
          <button
            type="submit"
            disabled={props.isBusy || props.isStreamingCode || !prompt.trim()}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {props.isBusy || props.isStreamingCode ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            {mode === 'live_learn' ? 'Start Auto Build' : mode === 'build' ? 'Run Agents' : 'Ask AI'}
          </button>
        </div>
      </form>
    </aside>
  );
}
