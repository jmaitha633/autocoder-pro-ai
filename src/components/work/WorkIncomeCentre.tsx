import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Briefcase,
  Compass,
  FileSpreadsheet,
  Laptop,
  Loader2,
  Lock,
  Package,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { User } from '../../lib/firebase';
import { workApi } from '../../lib/workApi';
import type { LegacyWorkFileStatus, SavedWorkbook, WorkIncomeState, WorkSection } from '../../types/work';
import { AiCareerCoachView } from './AiCareerCoachView';
import { CadEngineeringView } from './CadEngineeringView';
import { ClientsBusinessView } from './ClientsBusinessView';
import { ExcelDataStudioView } from './ExcelDataStudioView';
import { FreelanceStudioView } from './FreelanceStudioView';
import { IncomeDashboardView } from './IncomeDashboardView';
import { Loggy3CoachView } from './Loggy3CoachView';
import { ProductsSaaSView } from './ProductsSaaSView';

interface WorkIncomeCentreProps {
  user: User | null;
  onRequireSignIn: () => void;
  onClose: () => void;
  aiModel?: string;
  onCreateIdeProject: (payload: {
    name: string;
    description: string;
    stack: string;
    defaultLanguage: string;
    template: 'web' | 'python_api' | 'blank';
  }) => Promise<string | null>;
  onOpenIdeProject: (projectId: string) => void;
}

const SECTIONS: Array<{
  id: WorkSection;
  label: string;
  icon: typeof TrendingUp;
}> = [
  { id: 'overview', label: 'Overview & Income', icon: TrendingUp },
  { id: 'loggy3', label: 'Loggy3 Coach', icon: Compass },
  { id: 'excel', label: 'Excel Studio', icon: FileSpreadsheet },
  { id: 'freelance', label: 'Freelance Studio', icon: Laptop },
  { id: 'cad', label: 'CAD & Engineering', icon: Briefcase },
  { id: 'products', label: 'Products & SaaS', icon: Package },
  { id: 'clients', label: 'Clients & CRM', icon: Users },
  { id: 'coach', label: 'AI Career Coach', icon: Bot },
];

export function WorkIncomeCentre({
  user,
  onRequireSignIn,
  onClose,
  aiModel,
  onCreateIdeProject,
  onOpenIdeProject,
}: WorkIncomeCentreProps) {
  const [section, setSection] = useState<WorkSection>('overview');
  const [state, setState] = useState<WorkIncomeState | null>(null);
  const [legacyStatus, setLegacyStatus] = useState<LegacyWorkFileStatus | null>(null);
  const [loading, setLoading] = useState(Boolean(user));
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const loadState = useCallback(async () => {
    if (!user) {
      setState(null);
      setLegacyStatus(null);
      setLoadError('');
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError('');
    try {
      const res = await workApi.getState();
      setState(res.state);
      setLegacyStatus(res.legacy || null);
    } catch (err) {
      setState(null);
      setLoadError((err as Error).message || 'Failed to load Work & Income Centre data.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    // Clear previous account's in-memory state immediately when user identity changes
    setState(null);
    setSaveError('');
    void loadState();
  }, [user?.uid, loadState]);

  const handleUpdate = useCallback(async (patch: Partial<WorkIncomeState>) => {
    setSaving(true);
    setSaveError('');
    try {
      const res = await workApi.saveState(patch);
      setState(res.state);
    } catch (err) {
      const msg = (err as Error).message || 'Failed to save changes.';
      setSaveError(msg);
      throw err;
    } finally {
      setSaving(false);
    }
  }, []);

  const handleWorkbooksSynced = useCallback((nextWorkbooks: SavedWorkbook[]) => {
    setState((prev) => (prev ? { ...prev, workbooks: nextWorkbooks, updatedAt: new Date().toISOString() } : prev));
  }, []);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#0B0E14] dark:text-[#E6EDF5]">
      {/* Centre Header + Navigation Tabs */}
      <div className="shrink-0 border-b border-slate-200 bg-white dark:border-[#1E2736] dark:bg-[#0E131B]">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#242F42] dark:bg-[#141A24] dark:text-slate-200 dark:hover:bg-[#1B2432] whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to IDE
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                JK Work &amp; Income Centre
              </h1>
              <p className="hidden sm:block text-[11px] text-slate-500 dark:text-slate-400">
                Private per-account workspace for income records, saved Excel workbooks, freelance delivery, engineering calcs, CRM, and AI coaching
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            {saving && (
              <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400">
                <Loader2 className="h-3 w-3 animate-spin" />
                Saving...
              </span>
            )}
            {!saving && state && !saveError && (
              <span className="hidden sm:inline tabular-nums">
                Saved {new Date(state.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
            {user && (
              <button
                type="button"
                onClick={() => void loadState()}
                title="Reload your account data"
                aria-label="Reload your account data"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#171F2C] dark:hover:text-white"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Single-row horizontally scrollable section navigation */}
        <nav
          aria-label="Work and Income sections"
          className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-4 pb-2 sm:px-6"
        >
          {SECTIONS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#171F2C] dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Scrollable Workspace Content */}
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
          {!user ? (
            <div className="mx-auto max-w-lg rounded-lg border border-slate-200 bg-white p-8 text-center dark:border-[#1E2736] dark:bg-[#0E131B]">
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400">
                <Lock className="h-5 w-5" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
                Sign in to access your private workspace
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Your Work &amp; Income records, Excel workbooks, clients, invoices, and coaching history are isolated per verified Google account so other users can never read or modify them.
              </p>
              <button
                type="button"
                onClick={onRequireSignIn}
                className="mt-5 inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                Sign in with Google
              </button>
            </div>
          ) : (
            <>
              {legacyStatus?.requiresManualAssignment && (
                <div className="mb-4 flex items-start gap-2.5 rounded-md border border-amber-300/70 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>
                    An earlier shared legacy Work &amp; Income file was preserved safely untouched on the server because its owner could not be determined automatically. It is not shown to any user account and requires manual ownership assignment.
                  </span>
                </div>
              )}

              {saveError && (
                <div className="mb-4 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                  Could not save changes: {saveError}
                </div>
              )}

              {loading ? (
                <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500 dark:text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading your private Work &amp; Income Centre...
                </div>
              ) : loadError ? (
                <div className="mx-auto max-w-md rounded-lg border border-rose-200 bg-white p-6 text-center dark:border-rose-900/60 dark:bg-[#0E131B]">
                  <p className="text-sm font-medium text-rose-700 dark:text-rose-300">{loadError}</p>
                  <button
                    type="button"
                    onClick={() => void loadState()}
                    className="mt-4 rounded-md bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                  >
                    Retry
                  </button>
                </div>
              ) : state ? (
                <>
                  {section === 'overview' && (
                    <IncomeDashboardView state={state} onUpdate={handleUpdate} />
                  )}
                  {section === 'loggy3' && (
                    <Loggy3CoachView state={state} onUpdate={handleUpdate} />
                  )}
                  {section === 'excel' && (
                    <ExcelDataStudioView
                      workbooks={state.workbooks || []}
                      currency={state.currency}
                      onWorkbooksChange={handleWorkbooksSynced}
                    />
                  )}
                  {section === 'freelance' && (
                    <FreelanceStudioView
                      state={state}
                      onUpdate={handleUpdate}
                      onCreateIdeProject={onCreateIdeProject}
                      onOpenIdeProject={onOpenIdeProject}
                    />
                  )}
                  {section === 'cad' && (
                    <CadEngineeringView state={state} onUpdate={handleUpdate} />
                  )}
                  {section === 'products' && (
                    <ProductsSaaSView
                      state={state}
                      onUpdate={handleUpdate}
                      onCreateIdeProject={onCreateIdeProject}
                      onOpenIdeProject={onOpenIdeProject}
                    />
                  )}
                  {section === 'clients' && (
                    <ClientsBusinessView state={state} onUpdate={handleUpdate} />
                  )}
                  {section === 'coach' && (
                    <AiCareerCoachView
                      state={state}
                      aiModel={aiModel}
                      onUpdate={handleUpdate}
                      onStateReplaced={setState}
                    />
                  )}
                </>
              ) : null}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
