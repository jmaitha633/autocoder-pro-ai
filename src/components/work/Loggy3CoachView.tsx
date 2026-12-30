import { useState } from 'react';
import { CheckCircle2, Circle, Download, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { downloadCsv } from '../../lib/xlsxClient';
import type {
  CoachLevel,
  Loggy3JournalEntry,
  PracticeCategory,
  PracticeProjectItem,
  WorkIncomeState,
} from '../../types/work';

interface Loggy3CoachViewProps {
  state: WorkIncomeState;
  onUpdate: (patch: Partial<WorkIncomeState>) => Promise<void>;
}

const CAT_LABELS: Record<PracticeCategory, string> = {
  excel: 'Excel & Formulas',
  programming: 'Programming',
  cad: 'CAD & Technical',
  documents: 'Documents & Proposals',
  data_analysis: 'Data Analysis',
};

export function Loggy3CoachView({ state, onUpdate }: Loggy3CoachViewProps) {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [hours, setHours] = useState('');
  const [tier, setTier] = useState(state.loggy3Tiers[0]?.tierName || 'Starter Tier (Reference)');
  const [estimatedPayout, setEstimatedPayout] = useState('');
  const [skillFocus, setSkillFocus] = useState('');
  const [notes, setNotes] = useState('');
  const [privacyChecked, setPrivacyChecked] = useState(false);

  const [newPracTitle, setNewPracTitle] = useState('');
  const [newPracCat, setNewPracCat] = useState<PracticeCategory>('excel');
  const [newPracLevel, setNewPracLevel] = useState<CoachLevel>('beginner');
  const [newPracDesc, setNewPracDesc] = useState('');

  const totalHours = state.loggy3Journal.reduce((s, j) => s + j.hoursWorked, 0);
  const totalEstimated = state.loggy3Journal.reduce((s, j) => s + j.estimatedPayoutUsd, 0);
  const completedCount = state.practiceProjects.filter((p) => p.completed).length;
  const portfolioCount = state.practiceProjects.filter((p) => p.portfolioReady).length;

  const selectedTierObj = state.loggy3Tiers.find((t) => t.tierName === tier);

  const handleLogSession = async (e: React.FormEvent) => {
    e.preventDefault();
    const h = Number(hours);
    if (!Number.isFinite(h) || h <= 0) return;
    const est = estimatedPayout.trim()
      ? Number(estimatedPayout)
      : selectedTierObj
      ? Math.round(h * selectedTierObj.hourlyRateUsd * 100) / 100
      : 0;

    const entry: Loggy3JournalEntry = {
      id: `l3-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date,
      hoursWorked: h,
      displayedTier: tier.trim() || 'Unspecified',
      estimatedPayoutUsd: Number.isFinite(est) && est >= 0 ? est : 0,
      skillFocus: skillFocus.trim() || 'General skilled work',
      notes: notes.trim(),
      privacyChecked,
      createdAt: new Date().toISOString(),
    };
    await onUpdate({ loggy3Journal: [entry, ...state.loggy3Journal] });
    setHours('');
    setEstimatedPayout('');
    setSkillFocus('');
    setNotes('');
    setPrivacyChecked(false);
  };

  const handleToggleDaily = async (id: string) => {
    await onUpdate({
      dailyPlan: state.dailyPlan.map((d) => (d.id === id ? { ...d, done: !d.done } : d)),
    });
  };

  const handleTogglePractice = async (id: string, field: 'completed' | 'portfolioReady') => {
    await onUpdate({
      practiceProjects: state.practiceProjects.map((p) =>
        p.id === id
          ? {
              ...p,
              [field]: !p[field],
              completedAt: field === 'completed' && !p.completed ? new Date().toISOString() : p.completedAt,
            }
          : p
      ),
    });
  };

  const handleAddPractice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPracTitle.trim()) return;
    const item: PracticeProjectItem = {
      id: `prac-${Date.now()}`,
      title: newPracTitle.trim(),
      category: newPracCat,
      level: newPracLevel,
      description: newPracDesc.trim() || 'Self-assigned practice deliverable.',
      completed: false,
      portfolioReady: false,
      notes: '',
    };
    await onUpdate({ practiceProjects: [item, ...state.practiceProjects] });
    setNewPracTitle('');
    setNewPracDesc('');
  };

  const handleUpdateTierRate = async (id: string, rateRaw: string) => {
    const rate = Number(rateRaw);
    if (!Number.isFinite(rate) || rate < 0) return;
    await onUpdate({
      loggy3Tiers: state.loggy3Tiers.map((t) => (t.id === id ? { ...t, hourlyRateUsd: rate } : t)),
    });
  };

  const handleExportJournal = () => {
    downloadCsv(`loggy3-manual-journal-${new Date().toISOString().slice(0, 10)}.csv`, [
      ['Date', 'Hours', 'Displayed Tier', 'Estimated Payout (USD)', 'Skill Focus', 'Privacy Check Completed', 'Notes'],
      ...state.loggy3Journal.map((j) => [
        j.date,
        j.hoursWorked,
        j.displayedTier,
        j.estimatedPayoutUsd,
        j.skillFocus,
        j.privacyChecked ? 'Yes' : 'No',
        j.notes,
      ]),
    ]);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-[#1E2736]">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Loggy3 Work Coach &amp; Manual Journal
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Structured skill-building exercises, privacy reminders, and an honest manual hours/tier log for genuine computer work.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportJournal}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#2A3548] dark:bg-[#141A24] dark:text-slate-200 whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5" />
          Export Journal CSV
        </button>
      </div>

      {/* Mandatory honest disclosure & privacy reminder */}
      <div className="rounded-lg border border-amber-300/70 bg-amber-50/70 p-4 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="space-y-1">
            <div className="font-semibold">Standalone Coach Notice &amp; Recording Privacy Checklist</div>
            <p className="leading-relaxed text-amber-800 dark:text-amber-200">
              Loggy3 is a separate recording application. JKcode AI does not connect to, control, or access your private Loggy3 account or recordings, and includes zero bots, auto-clickers, mouse jigglers, or activity simulation. Before starting any recording session, close banking tabs, API keys, passwords, client PII, and personal messages.
            </p>
          </div>
        </div>
      </div>

      {/* Summary metrics */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          ['Logged Hours (Manual)', `${totalHours.toFixed(2)} hrs`, 'Self-entered sessions only'],
          ['Estimated Payouts', `USD ${totalEstimated.toFixed(2)}`, 'Not guaranteed — verify in Loggy3'],
          ['Practice Completed', `${completedCount}/${state.practiceProjects.length}`, 'Skill exercises finished'],
          ['Portfolio Ready', `${portfolioCount}`, 'Marked ready to showcase'],
        ].map(([label, val, note]) => (
          <div key={label} className="rounded-lg border border-slate-200 bg-white p-4 dark:border-[#1E2736] dark:bg-[#11161F]">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</div>
            <div className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {val}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">{note}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Daily Learning & Work Plan */}
        <div className="xl:col-span-6 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Daily Learning &amp; Work Plan</h3>
          <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white dark:divide-[#1E2736] dark:border-[#1E2736] dark:bg-[#11161F]">
            {state.dailyPlan.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => void handleToggleDaily(d.id)}
                className="flex w-full items-start gap-3 p-3.5 text-left hover:bg-slate-50 dark:hover:bg-[#161C27]"
              >
                {d.done ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                ) : (
                  <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                )}
                <div className="min-w-0 flex-1">
                  <div className={`text-xs font-medium ${d.done ? 'line-through text-slate-400' : 'text-slate-900 dark:text-slate-100'}`}>
                    {d.task}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {d.block} · {CAT_LABELS[d.category]} · {d.minutes} min
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Reference Tier Rates (editable, clearly non-guaranteed) */}
        <div className="xl:col-span-6 space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Configurable Reference Tier Rates
            </h3>
            <p className="text-[11px] text-slate-500">
              Reference values only — adjust them to match what Loggy3 displays in your account. Promotions are not guaranteed.
            </p>
          </div>
          <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4 dark:border-[#1E2736] dark:bg-[#11161F]">
            {state.loggy3Tiers.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5 last:border-b-0 last:pb-0 dark:border-[#1A2230]">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-slate-900 dark:text-slate-100">{t.tierName}</div>
                  <div className="text-[11px] text-slate-500">{t.notes}</div>
                </div>
                <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <span>USD/hr</span>
                  <input
                    type="number"
                    min="0"
                    step="0.25"
                    value={t.hourlyRateUsd}
                    onChange={(e) => void handleUpdateTierRate(t.id, e.target.value)}
                    className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-right font-mono tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
                  />
                </label>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Loggy3 Manual Journal Form */}
      <form
        onSubmit={handleLogSession}
        className="rounded-lg border border-slate-200 bg-white p-4 space-y-3 dark:border-[#1E2736] dark:bg-[#11161F]"
      >
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Log Manual Work Session</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          />
          <input
            type="number"
            required
            min="0.1"
            step="0.1"
            placeholder="Hours worked"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          />
          <input
            type="text"
            list="loggy3-tiers-list"
            value={tier}
            onChange={(e) => setTier(e.target.value)}
            placeholder="Displayed tier"
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          />
          <datalist id="loggy3-tiers-list">
            {state.loggy3Tiers.map((t) => (
              <option key={t.id} value={t.tierName} />
            ))}
          </datalist>
          <input
            type="number"
            min="0"
            step="0.01"
            placeholder="Est. payout USD (optional)"
            value={estimatedPayout}
            onChange={(e) => setEstimatedPayout(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={!hours}
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Save Session
          </button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <input
            type="text"
            placeholder="Skill practiced (e.g. Excel SUMIF reconciliation, CAD lighting sheet)"
            value={skillFocus}
            onChange={(e) => setSkillFocus(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          />
          <input
            type="text"
            placeholder="Session notes (optional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          />
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <input
            type="checkbox"
            checked={privacyChecked}
            onChange={(e) => setPrivacyChecked(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-blue-600"
          />
          <span>I verified no passwords, API keys, banking screens, or private client info were visible.</span>
        </label>
      </form>

      {/* Journal Table */}
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-[#1E2736] dark:bg-[#11161F]">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500 dark:border-[#1E2736] dark:text-slate-400">
              <th className="px-3 py-2.5">Date</th>
              <th className="px-3 py-2.5 text-right">Hours</th>
              <th className="px-3 py-2.5">Displayed Tier</th>
              <th className="px-3 py-2.5">Skill Focus</th>
              <th className="px-3 py-2.5 text-right">Est. Payout</th>
              <th className="px-3 py-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#1A2230]">
            {state.loggy3Journal.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-slate-500">
                  No manual sessions logged yet. Record genuine completed sessions above.
                </td>
              </tr>
            ) : (
              state.loggy3Journal.map((j) => (
                <tr key={j.id} className="hover:bg-slate-50 dark:hover:bg-[#161C27]">
                  <td className="px-3 py-2.5 font-mono tabular-nums text-slate-600 dark:text-slate-400">{j.date}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {j.hoursWorked.toFixed(2)}
                  </td>
                  <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">{j.displayedTier}</td>
                  <td className="px-3 py-2.5 text-slate-900 dark:text-slate-100">
                    {j.skillFocus}
                    {!j.privacyChecked && (
                      <span className="ml-2 text-[10px] text-amber-600 dark:text-amber-400">Privacy unchecked</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    USD {j.estimatedPayoutUsd.toFixed(2)}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        void onUpdate({ loggy3Journal: state.loggy3Journal.filter((x) => x.id !== j.id) })
                      }
                      aria-label="Delete session"
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Practice Projects & Portfolio */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Practice Projects &amp; Portfolio Tracker
        </h3>
        <form onSubmit={handleAddPractice} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
          <input
            type="text"
            placeholder="New practice project title..."
            value={newPracTitle}
            onChange={(e) => setNewPracTitle(e.target.value)}
            className="sm:col-span-4 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          />
          <select
            value={newPracCat}
            onChange={(e) => setNewPracCat(e.target.value as PracticeCategory)}
            className="sm:col-span-2 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          >
            {Object.entries(CAT_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <select
            value={newPracLevel}
            onChange={(e) => setNewPracLevel(e.target.value as CoachLevel)}
            className="sm:col-span-2 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs capitalize text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          >
            {(['beginner', 'intermediate', 'advanced', 'professional'] as const).map((lvl) => (
              <option key={lvl} value={lvl}>
                {lvl}
              </option>
            ))}
          </select>
          <input
            type="text"
            placeholder="Short description..."
            value={newPracDesc}
            onChange={(e) => setNewPracDesc(e.target.value)}
            className="sm:col-span-3 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={!newPracTitle.trim()}
            className="sm:col-span-1 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Add
          </button>
        </form>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {state.practiceProjects.map((p) => (
            <div
              key={p.id}
              className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-[#1E2736] dark:bg-[#11161F]"
            >
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{p.title}</div>
                <div className="mt-0.5 text-[11px] text-slate-500 capitalize">
                  {CAT_LABELS[p.category]} · {p.level}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{p.description}</p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-[#1A2230]">
                <div className="flex items-center gap-3 text-[11px]">
                  <button
                    type="button"
                    onClick={() => void handleTogglePractice(p.id, 'completed')}
                    className={`font-medium ${p.completed ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-600 hover:text-blue-600 dark:text-slate-300'}`}
                  >
                    {p.completed ? 'Completed' : 'Mark Complete'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleTogglePractice(p.id, 'portfolioReady')}
                    className={`font-medium ${p.portfolioReady ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 hover:text-blue-600 dark:text-slate-400'}`}
                  >
                    {p.portfolioReady ? 'In Portfolio' : 'Add to Portfolio'}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void onUpdate({ practiceProjects: state.practiceProjects.filter((x) => x.id !== p.id) })
                  }
                  aria-label={`Remove ${p.title}`}
                  className="text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
