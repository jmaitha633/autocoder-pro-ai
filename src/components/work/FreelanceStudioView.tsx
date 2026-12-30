import { useState } from 'react';
import { CheckCircle2, Circle, Code2, Download, Plus, Trash2 } from 'lucide-react';
import type { FreelanceEngagement, WorkIncomeState } from '../../types/work';

interface FreelanceStudioViewProps {
  state: WorkIncomeState;
  onUpdate: (patch: Partial<WorkIncomeState>) => Promise<void>;
  onCreateIdeProject: (payload: {
    name: string;
    description: string;
    stack: string;
    defaultLanguage: string;
    template: 'web' | 'python_api' | 'blank';
  }) => Promise<string | null>;
  onOpenIdeProject: (projectId: string) => void;
}

const SERVICE_PRESETS = [
  'Business Website',
  'E-Commerce Storefront',
  'Booking & Appointment System',
  'School Management System',
  'Church Management System',
  'Inventory & Accounting App',
  'REST API Backend',
];

export function FreelanceStudioView({
  state,
  onUpdate,
  onCreateIdeProject,
  onOpenIdeProject,
}: FreelanceStudioViewProps) {
  const [title, setTitle] = useState('');
  const [clientName, setClientName] = useState('');
  const [serviceType, setServiceType] = useState(SERVICE_PRESETS[0]);
  const [requirements, setRequirements] = useState('');
  const [estimatedPrice, setEstimatedPrice] = useState('');
  const [deadline, setDeadline] = useState('');
  const [creatingIdeId, setCreatingIdeId] = useState<string | null>(null);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const item: FreelanceEngagement = {
      id: `fr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim(),
      clientName: clientName.trim() || 'Prospective Client',
      serviceType,
      requirements: requirements.trim(),
      proposalSummary: `Build ${title.trim()} (${serviceType}) with responsive UI, testing, and downloadable deliverables.`,
      estimatedPrice: Number(estimatedPrice) || 0,
      currency: state.currency,
      deadline,
      status: 'scoping',
      milestones: [
        { id: 'ms-1', title: 'Requirements & scope sign-off', dueDate: '', done: false },
        { id: 'ms-2', title: 'Prototype & live preview review', dueDate: '', done: false },
        { id: 'ms-3', title: 'Testing, security scan & delivery ZIP', dueDate: deadline, done: false },
      ],
      publishedToPortfolio: false,
      createdAt: new Date().toISOString(),
    };
    await onUpdate({ freelanceEngagements: [item, ...state.freelanceEngagements] });
    setTitle('');
    setClientName('');
    setRequirements('');
    setEstimatedPrice('');
    setDeadline('');
  };

  const handleLaunchIde = async (eng: FreelanceEngagement) => {
    setCreatingIdeId(eng.id);
    try {
      const isApi = eng.serviceType.toLowerCase().includes('api');
      const createdId = await onCreateIdeProject({
        name: eng.title.slice(0, 60),
        description: eng.requirements || `${eng.serviceType} for ${eng.clientName}`,
        stack: isApi ? 'Python · FastAPI · Pytest' : 'HTML · CSS · JavaScript',
        defaultLanguage: isApi ? 'python' : 'javascript',
        template: isApi ? 'python_api' : 'web',
      });
      if (createdId) {
        await onUpdate({
          freelanceEngagements: state.freelanceEngagements.map((x) =>
            x.id === eng.id ? { ...x, linkedProjectId: createdId, status: 'in_progress' } : x
          ),
        });
        onOpenIdeProject(createdId);
      }
    } finally {
      setCreatingIdeId(null);
    }
  };

  const toggleMilestone = async (engId: string, msId: string) => {
    await onUpdate({
      freelanceEngagements: state.freelanceEngagements.map((x) =>
        x.id === engId
          ? {
              ...x,
              milestones: x.milestones.map((m) => (m.id === msId ? { ...m, done: !m.done } : m)),
            }
          : x
      ),
    });
  };

  const updateStatus = async (engId: string, status: FreelanceEngagement['status']) => {
    await onUpdate({
      freelanceEngagements: state.freelanceEngagements.map((x) =>
        x.id === engId ? { ...x, status } : x
      ),
    });
  };

  const togglePortfolio = async (engId: string) => {
    await onUpdate({
      freelanceEngagements: state.freelanceEngagements.map((x) =>
        x.id === engId ? { ...x, publishedToPortfolio: !x.publishedToPortfolio } : x
      ),
    });
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-4 dark:border-[#1E2736]">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Freelance Website &amp; Software Studio
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Plan client requirements, price estimates, and milestones — then launch directly into JKcode AI&apos;s 8-phase build engine to generate, preview, scan, and export real code.
        </p>
      </div>

      {/* Add Engagement Form */}
      <form
        onSubmit={handleAdd}
        className="rounded-lg border border-slate-200 bg-white p-4 space-y-3 dark:border-[#1E2736] dark:bg-[#11161F]"
      >
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">New Client Engagement</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input
            type="text"
            required
            placeholder="Project title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          />
          <input
            type="text"
            placeholder="Client name"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          />
          <select
            value={serviceType}
            onChange={(e) => setServiceType(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          >
            {SERVICE_PRESETS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <input
            type="number"
            min="0"
            step="1"
            placeholder={`Est. price (${state.currency})`}
            value={estimatedPrice}
            onChange={(e) => setEstimatedPrice(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <textarea
            rows={2}
            placeholder="Client requirements & deliverables..."
            value={requirements}
            onChange={(e) => setRequirements(e.target.value)}
            className="sm:col-span-8 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          />
          <div className="sm:col-span-4 flex flex-col justify-between gap-2">
            <input
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              aria-label="Target delivery date"
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={!title.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Engagement
            </button>
          </div>
        </div>
      </form>

      {/* Engagements List */}
      {state.freelanceEngagements.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500 dark:border-[#242F42]">
          No freelance engagements added yet. Create a client brief above to track proposals, milestones, and launch its live IDE project.
        </div>
      ) : (
        <div className="space-y-4">
          {state.freelanceEngagements.map((eng) => (
            <div
              key={eng.id}
              className="rounded-lg border border-slate-200 bg-white p-4 space-y-4 dark:border-[#1E2736] dark:bg-[#11161F]"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{eng.title}</h3>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {eng.clientName} · {eng.serviceType} · Est.{' '}
                    <span className="font-mono tabular-nums">
                      {eng.currency} {eng.estimatedPrice.toFixed(2)}
                    </span>
                    {eng.deadline ? ` · Due ${eng.deadline}` : ''}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Engagement status"
                    value={eng.status}
                    onChange={(e) => void updateStatus(eng.id, e.target.value as FreelanceEngagement['status'])}
                    className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs capitalize text-slate-700 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-200"
                  >
                    <option value="scoping">Scoping</option>
                    <option value="proposal_sent">Proposal Sent</option>
                    <option value="in_progress">In Progress</option>
                    <option value="review">Review</option>
                    <option value="delivered">Delivered</option>
                  </select>
                  {eng.linkedProjectId ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenIdeProject(eng.linkedProjectId!)}
                        className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap"
                      >
                        <Code2 className="h-3.5 w-3.5" />
                        Open in IDE
                      </button>
                      <a
                        href={`/api/projects/${encodeURIComponent(eng.linkedProjectId)}/export`}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5" />
                        ZIP
                      </a>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={creatingIdeId === eng.id}
                      onClick={() => void handleLaunchIde(eng)}
                      className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Code2 className="h-3.5 w-3.5" />
                      {creatingIdeId === eng.id ? 'Creating...' : 'Build in IDE'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      void onUpdate({
                        freelanceEngagements: state.freelanceEngagements.filter((x) => x.id !== eng.id),
                      })
                    }
                    aria-label={`Delete ${eng.title}`}
                    className="rounded p-1 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {eng.requirements && (
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">{eng.requirements}</p>
              )}

              <div className="space-y-1.5 border-t border-slate-100 pt-3 dark:border-[#1A2230]">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                  <span>Milestones</span>
                  <button
                    type="button"
                    onClick={() => void togglePortfolio(eng.id)}
                    className="text-blue-600 hover:underline dark:text-blue-400"
                  >
                    {eng.publishedToPortfolio ? 'Listed in Portfolio' : 'Mark Portfolio Ready'}
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                  {eng.milestones.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => void toggleMilestone(eng.id, m.id)}
                      className="flex items-center gap-2 rounded border border-slate-200 px-2.5 py-1.5 text-left text-[11px] hover:bg-slate-50 dark:border-[#1E2736] dark:hover:bg-[#161C27]"
                    >
                      {m.done ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      ) : (
                        <Circle className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      )}
                      <span className={m.done ? 'line-through text-slate-400' : 'text-slate-700 dark:text-slate-300'}>
                        {m.title}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
