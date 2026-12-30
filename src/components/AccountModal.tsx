import { useState } from 'react';
import { Cloud, Database, Loader2, LogOut, ShieldCheck, UserCircle2, X } from 'lucide-react';
import { signInWithGoogle, signOutCloud, type User } from '../lib/firebase';
import { ensureUserProfile } from '../lib/cloudSync';

interface AccountModalProps {
  open: boolean;
  user: User | null;
  onClose: () => void;
  onOpenCloudflare: () => void;
  onOpenCloudDb: () => void;
  onLog: (level: 'info' | 'success' | 'warning' | 'error', title: string, body: string) => void;
}

export function AccountModal({
  open,
  user,
  onClose,
  onOpenCloudflare,
  onOpenCloudDb,
  onLog,
}: AccountModalProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSignIn = async () => {
    setBusy(true);
    setError('');
    try {
      const signedIn = await signInWithGoogle();
      await ensureUserProfile(signedIn);
      onLog('success', 'Signed in', `Connected as ${signedIn.email || signedIn.displayName}`);
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg);
      onLog('error', 'Sign-in failed', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    setError('');
    try {
      await signOutCloud();
      onLog('info', 'Signed out', 'Your session has been closed.');
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-modal-title"
        className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-[#243044] dark:bg-[#111722]"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-[#1E2736]">
          <div className="flex items-center gap-2">
            <UserCircle2 className="h-4 w-4 text-blue-500" />
            <h2 id="account-modal-title" className="text-sm font-semibold text-slate-900 dark:text-white">
              Account &amp; Connected Services
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account modal"
            className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-[#1A2332] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          {!user ? (
            <div className="space-y-3">
              <p className="leading-relaxed text-slate-600 dark:text-slate-300">
                Sign in with your Google account to sync your projects privately to Cloud Database and link your own encrypted Cloudflare Pages account.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSignIn()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                {busy ? 'Signing in...' : 'Continue with Google'}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#1E2736] dark:bg-[#0D131C]">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-slate-900 dark:text-white">
                    {user.displayName || 'Google User'}
                  </div>
                  <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {user.email}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSignOut()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-[#283448] dark:bg-[#171E2B] dark:text-slate-200 dark:hover:bg-[#1F293B]"
                >
                  <LogOut className="h-3 w-3" />
                  Sign out
                </button>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    onOpenCloudDb();
                    onClose();
                  }}
                  className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 text-left transition-colors hover:border-blue-500/50 hover:bg-slate-50 dark:border-[#1E2736] dark:bg-[#151C28] dark:hover:bg-[#1A2434]"
                >
                  <Database className="h-4 w-4 shrink-0 text-blue-500" />
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 dark:text-slate-100">Cloud Database</div>
                    <div className="text-[10px] text-slate-500">Sync &amp; backups</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenCloudflare();
                    onClose();
                  }}
                  className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 text-left transition-colors hover:border-orange-500/50 hover:bg-slate-50 dark:border-[#1E2736] dark:bg-[#151C28] dark:hover:bg-[#1A2434]"
                >
                  <Cloud className="h-4 w-4 shrink-0 text-orange-500" />
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 dark:text-slate-100">Cloudflare</div>
                    <div className="text-[10px] text-slate-500">Encrypted per-user link</div>
                  </div>
                </button>
              </div>

              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                Your Cloudflare credentials are verified live, encrypted strictly on the server under your user ID, and never displayed back in the interface.
              </p>
            </div>
          )}

          {error && (
            <div className="rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-[11px] text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
