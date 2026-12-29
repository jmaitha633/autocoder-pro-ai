import { useCallback, useEffect, useState } from 'react';
import { Cloud, CloudUpload, Database, LogOut, RefreshCw, Trash2 } from 'lucide-react';
import {
  firebaseMeta,
  onAuthStateChanged,
  signInWithGoogle,
  signOutCloud,
  auth,
  type User,
} from '../lib/firebase';
import {
  deleteCloudBackup,
  ensureUserProfile,
  listCloudBackups,
  listCloudProjects,
  saveBackupToCloud,
  syncProjectToCloud,
  type CloudBackupRecord,
  type CloudProjectRecord,
} from '../lib/cloudSync';
import { api } from '../lib/api';
import type { LearningTrackerState, ProjectSummary } from '../types/ide';

interface CloudBackupPanelProps {
  activeProject: ProjectSummary | undefined;
  learning: LearningTrackerState;
  githubRemoteUrl?: string;
  onLog: (level: 'info' | 'success' | 'warning' | 'error', title: string, body: string) => void;
}

export function CloudBackupPanel({
  activeProject,
  learning,
  githubRemoteUrl,
  onLog,
}: CloudBackupPanelProps) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [cloudProjects, setCloudProjects] = useState<CloudProjectRecord[]>([]);
  const [cloudBackups, setCloudBackups] = useState<CloudBackupRecord[]>([]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (next) => {
      setUser(next);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const refreshCloud = useCallback(async (u: User, projId?: string) => {
    setErrorMsg('');
    try {
      const projs = await listCloudProjects(u.uid);
      setCloudProjects(projs);
      if (projId) {
        const bkps = await listCloudBackups(u.uid, projId);
        setCloudBackups(bkps);
      } else {
        setCloudBackups([]);
      }
    } catch (err) {
      setErrorMsg((err as Error).message.slice(0, 260));
    }
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    void refreshCloud(user, activeProject?.id);
  }, [authReady, user, activeProject?.id, refreshCloud]);

  const handleSignIn = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      const signedIn = await signInWithGoogle();
      await ensureUserProfile(signedIn);
      await refreshCloud(signedIn, activeProject?.id);
      onLog('success', 'Cloud connected', `Signed in as ${signedIn.email || signedIn.displayName}`);
    } catch (err) {
      const msg = (err as Error).message;
      setErrorMsg(msg);
      onLog('error', 'Cloud sign-in failed', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleSyncProject = async () => {
    if (!user || !activeProject) return;
    setBusy(true);
    setErrorMsg('');
    try {
      await ensureUserProfile(user);
      await syncProjectToCloud(user, {
        projectId: activeProject.id,
        name: activeProject.name,
        description: activeProject.description,
        stack: activeProject.stack,
        fileCount: activeProject.fileCount,
        githubRepoUrl: githubRemoteUrl || '',
        lastGoalPrompt: learning.goalPrompt,
        learningSummary: learning.finalSummary,
        conceptsMasteredCount: learning.conceptsUnderstood.length,
        testsCompleted: learning.testsCompleted,
      });
      await refreshCloud(user, activeProject.id);
      onLog('success', 'Synced to cloud DB', `${activeProject.name} saved to Firestore.`);
    } catch (err) {
      const msg = (err as Error).message;
      setErrorMsg(msg);
      onLog('error', 'Cloud sync failed', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCloudBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeProject) return;
    setBusy(true);
    setErrorMsg('');
    try {
      await ensureUserProfile(user);
      await syncProjectToCloud(user, {
        projectId: activeProject.id,
        name: activeProject.name,
        description: activeProject.description,
        stack: activeProject.stack,
        fileCount: activeProject.fileCount,
        githubRepoUrl: githubRemoteUrl || '',
        lastGoalPrompt: learning.goalPrompt,
        learningSummary: learning.finalSummary,
        conceptsMasteredCount: learning.conceptsUnderstood.length,
        testsCompleted: learning.testsCompleted,
      });
      const snap = await api.getProjectSnapshot(activeProject.id);
      await saveBackupToCloud(user, {
        projectId: activeProject.id,
        note: note.trim() || `Snapshot (${snap.fileCount} files)`,
        fileCount: snap.fileCount,
        filePaths: snap.filePaths,
        githubRepoUrl: githubRemoteUrl || '',
        snapshotText: snap.snapshotText,
      });
      setNote('');
      await refreshCloud(user, activeProject.id);
      onLog('success', 'Cloud backup saved', `Backed up ${snap.fileCount} file(s) to Firestore.`);
    } catch (err) {
      const msg = (err as Error).message;
      setErrorMsg(msg);
      onLog('error', 'Cloud backup failed', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteBackup = async (backupId: string) => {
    if (!user || !activeProject) return;
    setBusy(true);
    try {
      await deleteCloudBackup(user.uid, activeProject.id, backupId);
      await refreshCloud(user, activeProject.id);
      onLog('info', 'Cloud backup removed', backupId);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-3 space-y-4">
      <div className="space-y-1">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
          <Database className="h-3.5 w-3.5 text-blue-500" />
          Cloud Database
        </div>
        <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          Connected to Firebase Firestore (<span className="font-mono">{firebaseMeta.projectId}</span>) for private project sync and snapshots.
        </p>
      </div>

      {!authReady ? (
        <div className="text-xs text-slate-500">Checking session...</div>
      ) : !user ? (
        <div className="space-y-2.5 rounded-md border border-slate-200 bg-white p-3 dark:border-[#1E2736] dark:bg-[#131924]">
          <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
            Sign in with Google to sync your JKcode AI projects, learning progress, and cloud backups privately to your account.
          </p>
          <button
            type="button"
            onClick={handleSignIn}
            disabled={busy}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Cloud className="h-3.5 w-3.5" />
            {busy ? 'Connecting...' : 'Sign in with Google'}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-2 text-[11px] dark:border-[#1E2736] dark:bg-[#131924]">
            <div className="min-w-0">
              <div className="truncate font-medium text-slate-900 dark:text-slate-100">
                {user.displayName || 'Connected'}
              </div>
              <div className="truncate text-slate-500">{user.email}</div>
            </div>
            <button
              type="button"
              onClick={async () => {
                await signOutCloud();
                setCloudProjects([]);
                setCloudBackups([]);
              }}
              title="Sign out"
              aria-label="Sign out"
              className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>

          {activeProject && (
            <div className="space-y-2 border-b border-slate-200 pb-3 dark:border-[#1E2736]">
              <button
                type="button"
                onClick={handleSyncProject}
                disabled={busy}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-[#283448] dark:bg-[#171E2B] dark:text-slate-100 dark:hover:bg-[#1E2738]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Sync Project Metadata
              </button>

              <form onSubmit={handleSaveCloudBackup} className="space-y-1.5">
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Backup note (optional)..."
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <CloudUpload className="h-3.5 w-3.5" />
                  Save Cloud Backup
                </button>
              </form>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-md border border-rose-300 bg-rose-50 px-2.5 py-2 text-[11px] text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200 break-words">
              {errorMsg}
            </div>
          )}

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              Cloud Backups ({cloudBackups.length})
            </div>
            {cloudBackups.length === 0 ? (
              <div className="text-[11px] text-slate-500">No cloud snapshots for this project yet.</div>
            ) : (
              cloudBackups.map((b) => (
                <div
                  key={b.backupId}
                  className="flex items-start justify-between gap-2 border-b border-slate-200 pb-2 text-[11px] dark:border-[#1E2736]"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-800 dark:text-slate-200">{b.note}</div>
                    <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                      {b.fileCount} files · {b.backupId.slice(0, 14)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteBackup(b.backupId)}
                    title="Delete backup"
                    aria-label="Delete backup"
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              Synced Projects ({cloudProjects.length})
            </div>
            {cloudProjects.length === 0 ? (
              <div className="text-[11px] text-slate-500">No projects synced yet.</div>
            ) : (
              cloudProjects.map((cp) => (
                <div key={cp.projectId} className="border-b border-slate-200 pb-1.5 text-[11px] dark:border-[#1E2736]">
                  <div className="truncate font-medium text-slate-800 dark:text-slate-200">{cp.name}</div>
                  <div className="truncate font-mono text-[10px] text-slate-500">
                    {cp.stack} · {cp.fileCount} files
                    {cp.githubRepoUrl ? ' · GitHub linked' : ''}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
