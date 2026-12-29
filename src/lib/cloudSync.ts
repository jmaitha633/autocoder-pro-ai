import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';

const SAFE_ID_RE = /^[a-zA-Z0-9_-]+$/;

function sanitizeId(raw: string, fallback = 'item'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  const candidate = cleaned.slice(0, 120) || fallback;
  return SAFE_ID_RE.test(candidate) ? candidate : fallback;
}

function clamp(str: string | undefined, max: number): string {
  return (str || '').slice(0, max);
}

function clampInt(n: number | undefined, max: number): number {
  const val = Math.floor(Number(n || 0));
  if (!Number.isFinite(val) || val < 0) return 0;
  return Math.min(val, max);
}

export interface CloudProjectRecord {
  projectId: string;
  ownerId: string;
  name: string;
  description: string;
  stack: string;
  fileCount: number;
  githubRepoUrl?: string;
  lastGoalPrompt?: string;
  learningSummary?: string;
  conceptsMasteredCount?: number;
  testsCompleted?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CloudBackupRecord {
  backupId: string;
  projectId: string;
  ownerId: string;
  note: string;
  fileCount: number;
  filePaths: string;
  githubRepoUrl?: string;
  snapshotText?: string;
  createdAt?: unknown;
}

export async function ensureUserProfile(user: User): Promise<void> {
  const uid = sanitizeId(user.uid);
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        uid,
        displayName: clamp(user.displayName || user.email?.split('@')[0] || 'Developer', 120),
        email: clamp(user.email || '', 200),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: clamp(user.displayName || user.email?.split('@')[0] || 'Developer', 120),
        email: clamp(user.email || '', 200),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncProjectToCloud(
  user: User,
  params: {
    projectId: string;
    name: string;
    description: string;
    stack: string;
    fileCount: number;
    githubRepoUrl?: string;
    lastGoalPrompt?: string;
    learningSummary?: string;
    conceptsMasteredCount?: number;
    testsCompleted?: number;
  }
): Promise<string> {
  const uid = sanitizeId(user.uid);
  const projectId = sanitizeId(params.projectId, 'project');
  const path = `users/${uid}/projects/${projectId}`;
  const ref = doc(db, 'users', uid, 'projects', projectId);

  try {
    const existing = await getDoc(ref);
    const mutable = {
      name: clamp(params.name || 'Untitled Project', 120),
      description: clamp(params.description, 600),
      stack: clamp(params.stack || 'Web', 120),
      fileCount: clampInt(params.fileCount, 5000),
      githubRepoUrl: clamp(params.githubRepoUrl, 300),
      lastGoalPrompt: clamp(params.lastGoalPrompt, 2000),
      learningSummary: clamp(params.learningSummary, 4000),
      conceptsMasteredCount: clampInt(params.conceptsMasteredCount, 10000),
      testsCompleted: clampInt(params.testsCompleted, 10000),
      updatedAt: serverTimestamp(),
    };
    if (!existing.exists()) {
      await setDoc(ref, {
        projectId,
        ownerId: uid,
        ...mutable,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, mutable);
    }
    return projectId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveBackupToCloud(
  user: User,
  params: {
    projectId: string;
    note: string;
    fileCount: number;
    filePaths: string[];
    githubRepoUrl?: string;
    snapshotText?: string;
  }
): Promise<string> {
  const uid = sanitizeId(user.uid);
  const projectId = sanitizeId(params.projectId, 'project');
  const backupId = sanitizeId(`bkp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, 'backup');
  const path = `users/${uid}/projects/${projectId}/backups/${backupId}`;
  const ref = doc(db, 'users', uid, 'projects', projectId, 'backups', backupId);

  try {
    await setDoc(ref, {
      backupId,
      projectId,
      ownerId: uid,
      note: clamp(params.note.trim() || 'Manual cloud backup', 280),
      fileCount: clampInt(params.fileCount, 5000),
      filePaths: clamp(params.filePaths.join('\n'), 4000),
      githubRepoUrl: clamp(params.githubRepoUrl, 300),
      snapshotText: clamp(params.snapshotText, 120000),
      createdAt: serverTimestamp(),
    });
    return backupId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function listCloudProjects(uidRaw: string): Promise<CloudProjectRecord[]> {
  const uid = sanitizeId(uidRaw);
  const path = `users/${uid}/projects`;
  try {
    const q = query(
      collection(db, 'users', uid, 'projects'),
      where('ownerId', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CloudProjectRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listCloudBackups(uidRaw: string, projectIdRaw: string): Promise<CloudBackupRecord[]> {
  const uid = sanitizeId(uidRaw);
  const projectId = sanitizeId(projectIdRaw, 'project');
  const path = `users/${uid}/projects/${projectId}/backups`;
  try {
    const q = query(
      collection(db, 'users', uid, 'projects', projectId, 'backups'),
      where('ownerId', '==', uid),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as CloudBackupRecord)
      .sort((a, b) => String(b.backupId).localeCompare(String(a.backupId)));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function deleteCloudBackup(
  uidRaw: string,
  projectIdRaw: string,
  backupIdRaw: string
): Promise<void> {
  const uid = sanitizeId(uidRaw);
  const projectId = sanitizeId(projectIdRaw, 'project');
  const backupId = sanitizeId(backupIdRaw, 'backup');
  const path = `users/${uid}/projects/${projectId}/backups/${backupId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'projects', projectId, 'backups', backupId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
