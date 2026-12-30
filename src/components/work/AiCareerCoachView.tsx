import { useState } from 'react';
import { Check, Copy, Loader2, Send, Trash2 } from 'lucide-react';
import { summarizeLedger } from '../../lib/incomeMath';
import { workApi } from '../../lib/workApi';
import {
  COACH_ACTION_LABELS,
  type CoachAction,
  type CoachLevel,
  type WorkIncomeState,
} from '../../types/work';

interface AiCareerCoachViewProps {
  state: WorkIncomeState;
  aiModel?: string;
  onUpdate: (patch: Partial<WorkIncomeState>) => Promise<void>;
  onStateReplaced: (nextState: WorkIncomeState) => void;
}

const LEVELS: Array<{ id: CoachLevel; label: string }> = [
  { id: 'beginner', label: 'Beginner' },
  { id: 'intermediate', label: 'Intermediate' },
  { id: 'advanced', label: 'Advanced' },
  { id: 'professional', label: 'Professional' },
];

const PLACEHOLDERS: Record<CoachAction, string> = {
  assess_skills:
    'List the tools you already use comfortably (e.g., Excel formulas, basic Python, HTML/CSS, electrical wiring) and where you want to improve...',
  weekly_plan:
    'Share how many hours per day you can study/work and which division (Loggy3 skills, Excel, Freelance, CAD) you want to prioritize this week...',
  exercise:
    'Specify the topic you want to practice (e.g., SUMIF and XLOOKUP inventory audit, Python REST endpoint, lighting distribution load calc)...',
  explain_mistake:
    'Paste the formula, error message, code snippet, or engineering step that failed and what you expected to happen...',
  review_project:
    'Describe the project you completed, who it serves, and what files or deliverables you created...',
  next_skill:
    'Tell me your current strengths and the type of paid computer or engineering work you want to target next...',
  portfolio_prep:
    'Describe a real project you built or exercise you finished so we can structure an honest portfolio case study...',
  proposal_draft:
    'Paste the client brief, deliverables needed, rough timeline, and your intended pricing range (no fabricated testimonials will be added)...',
};

export function AiCareerCoachView({
  state,
  aiModel,
  onUpdate,
  onStateReplaced,
}: AiCareerCoachViewProps) {
  const [action, setAction] = useState<CoachAction>('weekly_plan');
  const [level, setLevel] = useState<CoachLevel>(state.coachLevel || 'beginner');
  const [prompt, setPrompt] = useState('');
  const [includeContext, setIncludeContext] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [latestResponse, setLatestResponse] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const buildWorkspaceContext = (): string => {
    const ledgerSummary = summarizeLedger(state.ledger);
    const practiceDone = state.practiceProjects.filter((p) => p.completed).length;
    const planDone = state.dailyPlan.filter((d) => d.done).length;
    const loggyHours = state.loggy3Journal.reduce((s, e) => s + e.hoursWorked, 0);
    return [
      `Currency: ${state.currency}`,
      `Practice projects completed: ${practiceDone}/${state.practiceProjects.length}`,
      `Daily plan items done today: ${planDone}/${state.dailyPlan.length}`,
      `Manual Loggy3 logged hours: ${loggyHours.toFixed(1)}h across ${state.loggy3Journal.length} session(s)`,
      `Freelance engagements: ${state.freelanceEngagements.length}`,
      `CAD BOM items: ${state.cadBom.length}, Technical notes: ${state.cadNotes.length}`,
      `Digital products listed/drafted: ${state.products.length}`,
      `Clients: ${state.clients.length}, Deals: ${state.deals.length}`,
      `Ledger totals: Received ${ledgerSummary.receivedIncome.toFixed(2)}, Pending ${ledgerSummary.pendingIncome.toFixed(2)}, Estimated ${ledgerSummary.estimatedIncome.toFixed(2)}, Expenses ${ledgerSummary.expenses.toFixed(2)}, Net Profit (Received - Expenses) ${ledgerSummary.netProfitReceived.toFixed(2)}`,
    ].join('\n');
  };

  const handleLevelChange = (next: CoachLevel) => {
    setLevel(next);
    void onUpdate({ coachLevel: next }).catch(() => {
      // non-fatal preference update
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt || running) return;
    setRunning(true);
    setError('');
    try {
      const res = await workApi.runCoach({
        action,
        level,
        prompt: cleanPrompt,
        context: includeContext ? buildWorkspaceContext() : undefined,
        model: aiModel,
      });
      setLatestResponse(res.response);
      onStateReplaced(res.state);
      setPrompt('');
    } catch (err) {
      setError((err as Error).message || 'Unable to reach AI Career Coach.');
    } finally {
      setRunning(false);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleDeleteEntry = async (id: string) => {
    const next = state.coachHistory.filter((item) => item.id !== id);
    await onUpdate({ coachHistory: next });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          AI Learning &amp; Career Coach
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Powered by server-side Gemini AI. Coaches real skills, weekly plans, exercises, project reviews, and honest proposals without fabricating credentials or earnings.
        </p>
      </div>

      {/* Coach Request Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-lg border border-slate-200 bg-white p-4 space-y-4 dark:border-[#1E2736] dark:bg-[#0E131B]"
      >
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Coaching Task
            </label>
            <select
              aria-label="Coaching task"
              value={action}
              onChange={(e) => setAction(e.target.value as CoachAction)}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-[#242F42] dark:bg-[#141A24] dark:text-slate-100"
            >
              {(Object.keys(COACH_ACTION_LABELS) as CoachAction[]).map((key) => (
                <option key={key} value={key}>
                  {COACH_ACTION_LABELS[key]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="mb-1.5 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Proficiency Level
            </span>
            <div className="grid grid-cols-4 gap-1 rounded-md bg-slate-100 p-0.5 dark:bg-[#151C27]">
              {LEVELS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleLevelChange(item.id)}
                  className={`rounded px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    level === item.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#243044] dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
            Your Goal, Problem, or Draft
          </label>
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={4}
            placeholder={PLACEHOLDERS[action]}
            className="w-full resize-y rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-[#242F42] dark:bg-[#141A24] dark:text-slate-100"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={includeContext}
              onChange={(e) => setIncludeContext(e.target.checked)}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>Include anonymized workspace counts (no client emails, phones, or keys)</span>
          </label>

          <button
            type="submit"
            disabled={!prompt.trim() || running}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            {running ? 'Thinking...' : 'Run AI Coach'}
          </button>
        </div>

        {error && (
          <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </div>
        )}
      </form>

      {/* Latest Live Output */}
      {latestResponse && (
        <section className="rounded-lg border border-blue-200 bg-blue-50/40 p-4 dark:border-blue-900/50 dark:bg-blue-950/20">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
              Latest Coach Guidance
            </h3>
            <button
              type="button"
              onClick={() => void handleCopy('latest', latestResponse)}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-[#171F2C]"
            >
              {copiedId === 'latest' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
              {copiedId === 'latest' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-800 dark:text-slate-200">
            {latestResponse}
          </pre>
        </section>
      )}

      {/* Saved Coaching History */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Saved Coaching History ({state.coachHistory.length})
          </h3>
        </div>

        {state.coachHistory.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-xs text-slate-500 dark:border-[#242F42] dark:text-slate-400">
            No coaching sessions saved yet. Run any task above to receive structured feedback stored locally in your workspace.
          </div>
        ) : (
          <div className="space-y-3">
            {state.coachHistory.map((item) => (
              <article
                key={item.id}
                className="rounded-lg border border-slate-200 bg-white p-4 dark:border-[#1E2736] dark:bg-[#0E131B]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-[#1B2432]">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {COACH_ACTION_LABELS[item.action] || item.action}
                    </span>
                    <span className="text-slate-300 dark:text-slate-600">·</span>
                    <span className="capitalize text-slate-500 dark:text-slate-400">{item.level}</span>
                    <span className="text-slate-300 dark:text-slate-600">·</span>
                    <span className="tabular-nums text-[11px] text-slate-400">
                      {new Date(item.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleCopy(item.id, item.response)}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#171F2C]"
                    >
                      {copiedId === item.id ? (
                        <Check className="h-3 w-3 text-emerald-500" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {copiedId === item.id ? 'Copied' : 'Copy'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteEntry(item.id)}
                      aria-label="Delete coaching entry"
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <p className="mt-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                  Prompt: {item.prompt}
                </p>
                <pre className="mt-2 whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                  {item.response}
                </pre>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
