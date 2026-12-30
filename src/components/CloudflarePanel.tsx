import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  ExternalLink,
  FileCode2,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { auth, onAuthStateChanged, signInWithGoogle, type User } from '../lib/firebase';
import { ensureUserProfile } from '../lib/cloudSync';
import type {
  CloudflarePagesProject,
  CloudflareStatusInfo,
  CloudflareWorkerScript,
  ProjectSummary,
} from '../types/ide';

interface CloudflarePanelProps {
  activeProject?: ProjectSummary;
  onProjectUpdated: (project: ProjectSummary) => void;
  onFilesGenerated: () => void;
  onLog: (level: 'info' | 'success' | 'warning' | 'error', title: string, body: string) => void;
}

function toDefaultSlug(project?: ProjectSummary): string {
  if (!project) return '';
  if (project.cloudflareProject) return project.cloudflareProject;
  return project.id
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function formatVerifiedTime(iso?: string): string {
  if (!iso) return 'Not yet verified';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
}

export function CloudflarePanel({
  activeProject,
  onProjectUpdated,
  onFilesGenerated,
  onLog,
}: CloudflarePanelProps) {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [status, setStatus] = useState<CloudflareStatusInfo | null>(null);
  const [pagesProjects, setPagesProjects] = useState<CloudflarePagesProject[]>([]);
  const [workers, setWorkers] = useState<CloudflareWorkerScript[]>([]);
  const [workersError, setWorkersError] = useState('');
  const [pagesError, setPagesError] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [targetName, setTargetName] = useState(() => toDefaultSlug(activeProject));
  const [newProjectName, setNewProjectName] = useState('');
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [error, setError] = useState('');

  // Personal Cloudflare vault form (cleared immediately after submit, never prefilled with stored secrets)
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [accountIdInput, setAccountIdInput] = useState('');
  const [apiTokenInput, setApiTokenInput] = useState('');

  useEffect(() => {
    return onAuthStateChanged(auth, (next) => setUser(next));
  }, []);

  useEffect(() => {
    setTargetName(toDefaultSlug(activeProject));
  }, [activeProject?.id, activeProject?.cloudflareProject]);

  const loadCloudflareResources = useCallback(async (st: CloudflareStatusInfo) => {
    setPagesError('');
    setWorkersError('');

    if (st.permissions?.pages.allowed) {
      try {
        const list = await api.listCloudflarePages();
        setPagesProjects(list.projects);
      } catch (err) {
        setPagesProjects([]);
        setPagesError((err as Error).message);
      }
    } else {
      setPagesProjects([]);
    }

    if (st.permissions?.workers.allowed) {
      try {
        const wList = await api.listCloudflareWorkers();
        setWorkers(wList.workers);
      } catch (err) {
        setWorkers([]);
        setWorkersError((err as Error).message);
      }
    } else {
      setWorkers([]);
    }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const st = await api.getCloudflareStatus();
      setStatus(st.status);
      if (st.status.configured && st.status.tokenValid) {
        await loadCloudflareResources(st.status);
      } else {
        setPagesProjects([]);
        setWorkers([]);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [loadCloudflareResources]);

  useEffect(() => {
    void refresh();
  }, [refresh, user?.uid]);

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setError('');
    try {
      const signedIn = await signInWithGoogle();
      await ensureUserProfile(signedIn);
      onLog('success', 'Google connected', `Signed in as ${signedIn.email || signedIn.displayName}`);
      await refresh();
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg);
      onLog('error', 'Sign-in failed', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleSavePersonalCloudflare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountIdInput.trim() || !apiTokenInput.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.saveCloudflareAccount({
        accountId: accountIdInput.trim(),
        apiToken: apiTokenInput.trim(),
      });
      // Immediately wipe raw inputs from component state
      setApiTokenInput('');
      setAccountIdInput('');
      setShowLinkForm(false);
      setStatus(res.status);
      await loadCloudflareResources(res.status);
      onLog(
        'success',
        'Cloudflare account linked',
        `Verified & encrypted under your account (${res.status.accountIdMasked}).`
      );
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg);
      onLog('error', 'Cloudflare link failed', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyPersonalCloudflare = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api.verifyCloudflareAccount();
      setStatus(res.status);
      if (res.status.tokenValid) {
        await loadCloudflareResources(res.status);
        onLog('success', 'Cloudflare verified', res.status.message);
      } else {
        setPagesProjects([]);
        setWorkers([]);
        onLog('warning', 'Cloudflare verification issue', res.status.message);
      }
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg);
      onLog('error', 'Cloudflare verification failed', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnectPersonalCloudflare = async () => {
    setBusy(true);
    setError('');
    try {
      await api.disconnectCloudflareAccount();
      setPagesProjects([]);
      setWorkers([]);
      setShowLinkForm(false);
      onLog('info', 'Cloudflare disconnected', 'Your encrypted Cloudflare credentials were removed.');
      await refresh();
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg);
      onLog('error', 'Disconnect failed', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleLink = async (name: string, url?: string) => {
    if (!activeProject || !name.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.linkProjectCloudflare(activeProject.id, { name: name.trim(), url });
      onProjectUpdated(res.project);
      onLog('success', 'Cloudflare linked', `Linked ${activeProject.name} to ${res.project.cloudflareProject}`);
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg);
      onLog('error', 'Cloudflare link failed', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateConfig = async () => {
    if (!activeProject || !targetName.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.generateCloudflareConfig(activeProject.id, { name: targetName.trim() });
      onProjectUpdated(res.project);
      onFilesGenerated();
      onLog(
        'success',
        'Cloudflare config created',
        `Generated ${res.files.join(', ')} in ${activeProject.name}.`
      );
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg);
      onLog('error', 'Cloudflare config failed', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePages = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.createCloudflarePages({ name: newProjectName.trim() });
      setPagesProjects((prev) => [res.project, ...prev.filter((p) => p.name !== res.project.name)]);
      setNewProjectName('');
      if (activeProject) {
        const linked = await api.linkProjectCloudflare(activeProject.id, {
          name: res.project.name,
          url: res.project.url,
        });
        onProjectUpdated(linked.project);
      }
      onLog('success', 'Cloudflare Pages created', `${res.project.name} (${res.project.url})`);
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg);
      onLog('error', 'Cloudflare create failed', msg);
    } finally {
      setBusy(false);
    }
  };

  const linkedSlug = activeProject?.cloudflareProject || targetName.trim() || 'my-app';
  const deployCmd = `npx wrangler pages deploy . --project-name=${linkedSlug}`;

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(deployCmd);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const isUserVault = status?.source === 'user_vault';
  const sec = status?.secretAvailability;

  return (
    <div className="p-3 space-y-4">
      {/* Connection status & verification summary */}
      <div className="rounded-md border border-slate-200 bg-white p-2.5 text-xs dark:border-[#1E2736] dark:bg-[#131924]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
            <Cloud className="h-3.5 w-3.5 text-orange-500" />
            <span>Cloudflare Connection</span>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
            title="Verify live Cloudflare connection"
            aria-label="Verify live Cloudflare connection"
            className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1B2434]"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
          {loading && !status ? 'Checking live Cloudflare API...' : status?.message}
        </p>

        {status?.deprecatedAccountBlocked && (
          <div className="mt-2 rounded border border-amber-400/70 bg-amber-50 p-2 text-[10px] leading-snug text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            Retired account detected. Update <span className="font-mono font-semibold">CLOUDFLARE_ACCOUNT_ID</span> to the official account before creating or deploying resources.
          </div>
        )}

        {/* Connected account details */}
        {status?.accountIdMasked && (
          <div className="mt-2 space-y-0.5 rounded border border-slate-200 bg-slate-50 p-2 text-[10px] dark:border-[#1E2736] dark:bg-[#0D131C]">
            {status.accountName && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Account</span>
                <span className="truncate font-medium text-slate-800 dark:text-slate-200">{status.accountName}</span>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Account ID</span>
              <span className="font-mono text-slate-800 dark:text-slate-200">{status.accountIdMasked}</span>
            </div>
            {status.workersSubdomain && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Workers domain</span>
                <span className="truncate font-mono text-slate-800 dark:text-slate-200">{status.workersSubdomain}</span>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Source</span>
              <span className="text-slate-800 dark:text-slate-200">
                {isUserVault ? 'Personal Encrypted Vault' : status.source === 'server_env' ? 'Shared Server Secret' : 'None'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Last verified</span>
              <span className="truncate text-slate-800 dark:text-slate-200">
                {formatVerifiedTime(status.lastVerifiedAt)}
              </span>
            </div>
          </div>
        )}

        {/* Permission check results */}
        {status?.permissions && (
          <div className="mt-2 space-y-1 text-[10px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Deployment permissions</span>
              <span className="text-[9px] text-slate-500">Read-only check</span>
            </div>
            {(
              [
                ['Account Read', status.permissions.accountRead],
                ['Pages', status.permissions.pages],
                ['Workers', status.permissions.workers],
              ] as const
            ).map(([label, perm]) => (
              <div key={label} className="flex items-start gap-1.5">
                {perm.allowed ? (
                  <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-500" />
                ) : (
                  <XCircle className="mt-0.5 h-3 w-3 shrink-0 text-amber-500" />
                )}
                <div className="min-w-0">
                  <span className="font-medium text-slate-800 dark:text-slate-200">{label}: </span>
                  <span className="text-slate-500 dark:text-slate-400 break-words">{perm.message}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Backend secret presence checklist (boolean only, never values) */}
        {sec && (
          <div className="mt-2.5 border-t border-slate-200 pt-2 text-[10px] dark:border-[#1E2736]">
            <div className="mb-1 font-semibold text-slate-700 dark:text-slate-300">Backend secrets</div>
            {(
              [
                ['CLOUDFLARE_VAULT_KEY', sec.vaultKeyConfigured],
                ['CLOUDFLARE_API_TOKEN', sec.apiTokenConfigured],
                ['CLOUDFLARE_ACCOUNT_ID', sec.accountIdConfigured],
              ] as const
            ).map(([name, ok]) => (
              <div key={name} className="flex items-center justify-between gap-2 py-0.5">
                <span className="font-mono text-slate-600 dark:text-slate-400">{name}</span>
                <span className={ok ? 'font-medium text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                  {ok ? 'Set' : 'Missing'}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Per-user account actions */}
        <div className="mt-2.5 space-y-2 border-t border-slate-200 pt-2.5 dark:border-[#1E2736]">
          {!user ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGoogleSignIn()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Sign in with Google to Link Account
            </button>
          ) : (
            <div className="space-y-1.5">
              <div className="truncate text-[10px] text-slate-500">
                Signed in: <span className="font-medium text-slate-700 dark:text-slate-300">{user.email}</span>
              </div>
              {status && status.vaultConfigured === false && (
                <div className="rounded border border-amber-300/70 bg-amber-50 p-2 text-[10px] leading-snug text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                  Add <span className="font-mono font-semibold">CLOUDFLARE_VAULT_KEY</span> (16+ random chars) in AI Studio Secrets to enable encrypted per-user Cloudflare linking.
                </div>
              )}

              {isUserVault && !showLinkForm ? (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleVerifyPersonalCloudflare()}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-[#283448] dark:bg-[#171E2B] dark:text-slate-200"
                  >
                    <ShieldCheck className="h-3 w-3 text-emerald-500" />
                    Verify
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setShowLinkForm(true)}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-[#283448] dark:bg-[#171E2B] dark:text-slate-200"
                  >
                    <KeyRound className="h-3 w-3" />
                    Update
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDisconnectPersonalCloudflare()}
                    title="Disconnect personal Cloudflare account"
                    aria-label="Disconnect personal Cloudflare account"
                    className="inline-flex items-center justify-center rounded border border-rose-300 px-2 py-1 text-[10px] font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                !showLinkForm && (
                  <button
                    type="button"
                    disabled={busy || status?.vaultConfigured === false}
                    onClick={() => setShowLinkForm(true)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-orange-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-orange-700 disabled:opacity-50"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Connect My Cloudflare Account
                  </button>
                )
              )}

              {showLinkForm && (
                <form onSubmit={handleSavePersonalCloudflare} className="space-y-2 rounded border border-slate-200 bg-slate-50 p-2 dark:border-[#1E2736] dark:bg-[#0E131B]">
                  <div className="text-[10px] leading-snug text-slate-600 dark:text-slate-400">
                    Minimum token scopes: <strong>Account Settings: Read</strong>, <strong>Cloudflare Pages: Edit</strong>, and/or <strong>Workers Scripts: Read</strong>. Credentials are encrypted on the server and never shown again.
                  </div>
                  <input
                    type="text"
                    value={accountIdInput}
                    onChange={(e) => setAccountIdInput(e.target.value)}
                    placeholder="Cloudflare Account ID (hex)"
                    autoComplete="off"
                    className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
                  />
                  <input
                    type="password"
                    value={apiTokenInput}
                    onChange={(e) => setApiTokenInput(e.target.value)}
                    placeholder="Scoped Cloudflare API Token"
                    autoComplete="new-password"
                    className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
                  />
                  <div className="flex gap-1.5">
                    <button
                      type="submit"
                      disabled={busy || !accountIdInput.trim() || !apiTokenInput.trim()}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-orange-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-orange-700 disabled:opacity-50"
                    >
                      {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <ShieldCheck className="h-3 w-3" />}
                      Verify &amp; Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowLinkForm(false);
                        setApiTokenInput('');
                        setAccountIdInput('');
                      }}
                      className="rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-rose-300 bg-rose-50 p-2 text-[11px] text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Available Workers */}
      {status?.configured && status.permissions?.workers.allowed && (
        <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-[#1E2736]">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Available Workers ({workers.length})
          </div>
          {workersError && <p className="text-[11px] text-rose-600 dark:text-rose-400">{workersError}</p>}
          {workers.length === 0 ? (
            <p className="text-[11px] text-slate-500">No Workers scripts found in this account.</p>
          ) : (
            <div className="space-y-1.5">
              {workers.map((w) => (
                <div
                  key={w.id}
                  className="rounded-md border border-slate-200 bg-white p-2 text-[11px] dark:border-[#1E2736] dark:bg-[#131924]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono font-medium text-slate-900 dark:text-slate-100">
                      {w.id}
                    </span>
                    <span className="shrink-0 text-[10px] capitalize text-slate-500">
                      {w.usageModel}
                    </span>
                  </div>
                  {w.modifiedOn && (
                    <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                      Updated {new Date(w.modifiedOn).toLocaleDateString()}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Active project deployment target */}
      {activeProject && (
        <div className="space-y-2.5 border-t border-slate-200 pt-3 dark:border-[#1E2736]">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Active Project Target
          </div>

          {activeProject.cloudflareProject && activeProject.cloudflareUrl && (
            <div className="rounded-md border border-emerald-300/60 bg-emerald-50/70 p-2 text-[11px] dark:border-emerald-900/50 dark:bg-emerald-950/30">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-mono font-medium text-emerald-800 dark:text-emerald-200">
                  {activeProject.cloudflareProject}
                </span>
                <a
                  href={activeProject.cloudflareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 font-medium text-emerald-700 hover:underline dark:text-emerald-300"
                >
                  <ExternalLink className="h-3 w-3" />
                  Open
                </a>
              </div>
              <div className="mt-0.5 truncate font-mono text-[10px] text-emerald-700/80 dark:text-emerald-300/80">
                {activeProject.cloudflareUrl}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-[11px] text-slate-600 dark:text-slate-400">
              Pages project slug
            </label>
            <input
              type="text"
              value={targetName}
              onChange={(e) => setTargetName(e.target.value)}
              placeholder="my-awesome-app"
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
            />
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={busy || !targetName.trim()}
                onClick={() => void handleLink(targetName)}
                className="flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-[#283448] dark:bg-[#171E2B] dark:text-slate-100 dark:hover:bg-[#1F293B]"
              >
                Link Target
              </button>
              <button
                type="button"
                disabled={busy || !targetName.trim()}
                onClick={() => void handleGenerateConfig()}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-md bg-blue-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
              >
                {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <FileCode2 className="h-3 w-3" />}
                Write Config
              </button>
            </div>
            <p className="text-[10px] leading-snug text-slate-500">
              Writes <span className="font-mono">wrangler.toml</span>, <span className="font-mono">_headers</span>, and <span className="font-mono">_redirects</span> into this project.
            </p>
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50 p-2 dark:border-[#1E2736] dark:bg-[#10151F]">
            <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500">
              <span>Deploy command</span>
              <button
                type="button"
                onClick={() => void handleCopyCommand()}
                className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              >
                {copiedCmd ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                {copiedCmd ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="mt-1 break-all font-mono text-[10px] text-slate-800 dark:text-slate-200">
              {deployCmd}
            </div>
          </div>
        </div>
      )}

      {/* Live Cloudflare Pages projects */}
      {status?.configured && status.permissions?.pages.allowed && (
        <div className="space-y-2.5 border-t border-slate-200 pt-3 dark:border-[#1E2736]">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Cloudflare Pages ({pagesProjects.length})
          </div>
          {pagesError && <p className="text-[11px] text-rose-600 dark:text-rose-400">{pagesError}</p>}

          <form onSubmit={handleCreatePages} className="flex gap-1.5">
            <input
              type="text"
              value={newProjectName}
              onChange={(e) => setNewProjectName(e.target.value)}
              placeholder="new-pages-site"
              className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={busy || !newProjectName.trim()}
              className="inline-flex shrink-0 items-center gap-1 rounded-md bg-orange-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-orange-700 disabled:opacity-50"
            >
              <Plus className="h-3 w-3" />
              Create
            </button>
          </form>

          {pagesProjects.length === 0 ? (
            <p className="text-[11px] text-slate-500">No Pages projects found in this account yet.</p>
          ) : (
            <div className="space-y-1.5">
              {pagesProjects.map((p) => (
                <div
                  key={p.name}
                  className="rounded-md border border-slate-200 bg-white p-2 text-[11px] dark:border-[#1E2736] dark:bg-[#131924]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono font-medium text-slate-900 dark:text-slate-100">
                      {p.name}
                    </span>
                    <span className="shrink-0 text-[10px] capitalize text-slate-500">
                      {p.latestStatus}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <a
                      href={p.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 truncate font-mono text-[10px] text-blue-600 hover:underline dark:text-blue-400"
                    >
                      <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                      {p.subdomain}
                    </a>
                    {activeProject && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleLink(p.name, p.url)}
                        className="shrink-0 text-[10px] font-medium text-slate-700 hover:text-blue-600 hover:underline dark:text-slate-300 dark:hover:text-blue-400"
                      >
                        Link
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
