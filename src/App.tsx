import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  Check,
  Cloud,
  Copy,
  Database,
  Eye,
  FileDown,
  FolderTree,
  GitBranch,
  GraduationCap,
  History,
  LayoutGrid,
  ListChecks,
  Loader2,
  Moon,
  Package,
  PanelLeft,
  PanelRight,
  Plus,
  Save,
  Search,
  Send,
  Settings as SettingsIcon,
  ShieldCheck,
  Sun,
  UserCircle2,
  X,
} from 'lucide-react';
import { api } from './lib/api';
import { auth, onAuthStateChanged, testConnection, type User } from './lib/firebase';
import { AccountModal } from './components/AccountModal';
import { BottomPanel, type BottomTab } from './components/BottomPanel';
import { CodeEditor } from './components/CodeEditor';
import { DiffReviewPanel } from './components/DiffReviewPanel';
import { DownloadMenu } from './components/DownloadMenu';
import { LeftSidebar, type LeftSidebarView, type ReadinessCheckItem } from './components/LeftSidebar';
import { LiveBuildDashboard } from './components/LiveBuildDashboard';
import { LivePreviewPane } from './components/LivePreviewPane';
import {
  DeleteProjectModal,
  NewProjectModal,
  RenameProjectModal,
  RestartProjectModal,
  SettingsModal,
  type HealthInfo,
} from './components/Modals';
import { RightAssistantPanel, type RightPanelTab } from './components/RightAssistantPanel';
import { WorkIncomeCentre } from './components/work/WorkIncomeCentre';
import { WorkspaceLayoutBar } from './components/WorkspaceLayoutBar';
import type {
  AppSettings,
  AuditLogEntry,
  BackupSnapshot,
  BuildRunMode,
  CodingSpeed,
  CompanionFile,
  DevelopmentSessionState,
  DifficultyLevel,
  ExecutionLearningMode,
  FileNode,
  GitStatusInfo,
  LearningTrackerState,
  PendingFileChange,
  ProjectSummary,
  SearchMatch,
  SecurityFinding,
  ServerConfigInfo,
  SupportedLanguage,
  TerminalEntry,
  TestCheckResult,
  WorkspaceLayoutMode,
} from './types/ide';

interface OpenTab {
  path: string;
  content: string;
  savedContent: string;
  language: SupportedLanguage;
  readOnly?: boolean;
  isCompanion?: boolean;
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  aiModel: 'gemini-3.5-flash-lite',
  defaultLanguage: 'python',
  maxAutonomousTasks: 6,
  maxRepairAttempts: 2,
  autoApplySafeChanges: false,
  commandPolicy: 'ask',
  autoBackupOnWrite: true,
  autoRunChecks: true,
  editorFontSize: 13,
  editorWordWrap: false,
  editorTabSize: 2,
  agentVerbosity: 'concise',
};

const EMPTY_SESSION = (projectId: string): DevelopmentSessionState => ({
  projectId,
  tasks: [],
  activity: [],
  messages: [],
  pendingChanges: [],
  pendingCommands: [],
  lastPlanSummary: '',
  updatedAt: new Date().toISOString(),
});

const DEFAULT_LEARNING_STATE = (): LearningTrackerState => ({
  difficulty: 'beginner',
  codingSpeed: 'normal',
  runMode: 'auto',
  learnModeEnabled: true,
  goalPrompt: '',
  architectureSummary: '',
  selectedStack: [],
  stages: [],
  fileQueue: [],
  currentFileIndex: 0,
  activeActivity: 'Ready to analyze your prompt and write code automatically.',
  explanations: {},
  conceptsEncountered: [],
  conceptsUnderstood: [],
  conceptsNeedsReview: [],
  filesStudied: [],
  questionsAsked: 0,
  quizzes: [],
  finalSummary: '',
  errorsDetected: 0,
  testsCompleted: 0,
  updatedAt: new Date().toISOString(),
});

function loadStoredSettings(): AppSettings {
  try {
    const raw = localStorage.getItem('autocoder_pro_settings_v1');
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    // ignore storage errors
  }
  return DEFAULT_SETTINGS;
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(loadStoredSettings);
  const [serverConfig, setServerConfig] = useState<ServerConfigInfo | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [tree, setTree] = useState<FileNode[]>([]);
  const [tabs, setTabs] = useState<OpenTab[]>([]);
  const [activeTabPath, setActiveTabPath] = useState<string | null>(null);
  const [centerMode, setCenterMode] = useState<'code' | 'split' | 'preview'>('code');
  const [activeDiff, setActiveDiff] = useState<PendingFileChange | null>(null);

  const [leftView, setLeftView] = useState<LeftSidebarView>('explorer');
  const [bottomTab, setBottomTab] = useState<BottomTab>('terminal');
  const [bottomCollapsed, setBottomCollapsed] = useState(false);

  const [leftWidth, setLeftWidth] = useState(256);
  const [rightWidth, setRightWidth] = useState(460);
  const [bottomHeight, setBottomHeight] = useState(196);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState<SearchMatch[]>([]);
  const [gitStatus, setGitStatus] = useState<GitStatusInfo | null>(null);
  const [backups, setBackups] = useState<BackupSnapshot[]>([]);
  const [companionFiles, setCompanionFiles] = useState<CompanionFile[]>([]);
  const [securityFindings, setSecurityFindings] = useState<SecurityFinding[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [testResults, setTestResults] = useState<TestCheckResult[]>([]);
  const [terminalEntries, setTerminalEntries] = useState<TerminalEntry[]>([]);
  const [session, setSession] = useState<DevelopmentSessionState>(EMPTY_SESSION('default'));
  const [learning, setLearning] = useState<LearningTrackerState>(DEFAULT_LEARNING_STATE);

  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [saveMessage, setSaveMessage] = useState('Saved');
  const [previewRefreshToken, setPreviewRefreshToken] = useState(0);
  const [isAiBusy, setIsAiBusy] = useState(false);
  const [isStreamingCode, setIsStreamingCode] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [currentStreamingPath, setCurrentStreamingPath] = useState<string | null>(null);
  const [streamingHighlightLine, setStreamingHighlightLine] = useState<number | null>(null);
  const [streamingChangeStatus, setStreamingChangeStatus] = useState<'new' | 'modified' | null>(null);
  const [forceRightTab, setForceRightTab] = useState<RightPanelTab | null>(null);
  const [rightActiveTab, setRightActiveTab] = useState<RightPanelTab>('preview');
  const [promptMode, setPromptMode] = useState<'live_learn' | 'build' | 'ask'>('live_learn');
  const [heroPrompt, setHeroPrompt] = useState('');
  const [previewMinimized, setPreviewMinimized] = useState(false);
  const [copiedActive, setCopiedActive] = useState(false);
  const [runningCheck, setRunningCheck] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [lastErrorText, setLastErrorText] = useState('');

  const [showNewProject, setShowNewProject] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [showWorkCentre, setShowWorkCentre] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(auth.currentUser);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceLayoutMode>('normal');
  const [restartTarget, setRestartTarget] = useState<ProjectSummary | null>(null);
  const [restartTargetHasPlan, setRestartTargetHasPlan] = useState(false);
  const [renameTarget, setRenameTarget] = useState<ProjectSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const [healthInfo, setHealthInfo] = useState<HealthInfo | null>(null);
  const [readinessChecks, setReadinessChecks] = useState<ReadinessCheckItem[] | null>(null);
  const [readinessLoading, setReadinessLoading] = useState(false);
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [mobileRightOpen, setMobileRightOpen] = useState(false);

  useEffect(() => {
    return onAuthStateChanged(auth, (next) => setCurrentUser(next));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setWorkspaceMode((m) => (m === 'fullscreen' ? 'normal' : 'fullscreen'));
      } else if (e.key === 'F11') {
        e.preventDefault();
        setWorkspaceMode((m) => (m === 'fullscreen' ? 'normal' : 'fullscreen'));
      } else if (e.key === 'Escape' && workspaceMode === 'fullscreen') {
        setWorkspaceMode('normal');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [workspaceMode]);

  const dragRef = useRef<{ type: 'left' | 'right' | 'bottom'; startX: number; startY: number; startSize: number } | null>(null);
  const learningRef = useRef<LearningTrackerState>(learning);
  const abortRef = useRef<AbortController | null>(null);
  const pausedRef = useRef(false);
  const speedRef = useRef<CodingSpeed>('normal');
  const bufferRef = useRef('');
  const streamDoneRef = useRef(false);
  const stopRequestedRef = useRef(false);

  useEffect(() => {
    learningRef.current = learning;
    speedRef.current = learning.codingSpeed;
  }, [learning]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId),
    [projects, activeProjectId]
  );

  const activeTab = useMemo(
    () => tabs.find((t) => t.path === activeTabPath) || null,
    [tabs, activeTabPath]
  );

  const pushLog = useCallback(
    (channel: TerminalEntry['channel'], level: TerminalEntry['level'], title: string, body: string) => {
      setTerminalEntries((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          channel,
          level,
          title,
          body,
          timestamp: new Date().toISOString(),
        },
        ...prev.slice(0, 149),
      ]);
      if (level === 'error' && body) setLastErrorText(body);
    },
    []
  );

  // Sync Tailwind v4 dark class & persist preferences
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('autocoder_pro_settings_v1', JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  // Global mouse drag handler for resizable panels
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      if (drag.type === 'left') {
        setLeftWidth(Math.min(420, Math.max(190, drag.startSize + (e.clientX - drag.startX))));
      } else if (drag.type === 'right') {
        setRightWidth(Math.min(780, Math.max(300, drag.startSize - (e.clientX - drag.startX))));
      } else if (drag.type === 'bottom') {
        setBottomHeight(Math.min(420, Math.max(110, drag.startSize - (e.clientY - drag.startY))));
      }
    };
    const onUp = () => {
      dragRef.current = null;
      document.body.style.cursor = '';
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  const persistLearning = useCallback(
    async (projectId: string, next: LearningTrackerState) => {
      learningRef.current = next;
      speedRef.current = next.codingSpeed;
      setLearning(next);
      if (!projectId) return;
      try {
        await api.saveLearningState(projectId, next);
      } catch {
        // non-fatal persistence warning
      }
    },
    []
  );

  const refreshProjectData = useCallback(async (projectId: string) => {
    const [treeRes, sessionRes, gitRes, backupRes, secRes, auditRes, learnRes] = await Promise.allSettled([
      api.getTree(projectId),
      api.getSession(projectId),
      api.getGit(projectId),
      api.getBackups(projectId),
      api.getSecurity(projectId),
      api.getAudit(projectId),
      api.getLearningState(projectId),
    ]);
    if (treeRes.status === 'fulfilled') {
      setTree(treeRes.value.tree);
      setProjects((prev) =>
        prev.map((p) => (p.id === projectId && treeRes.value.project ? treeRes.value.project : p))
      );
    }
    if (sessionRes.status === 'fulfilled') setSession(sessionRes.value.session);
    if (gitRes.status === 'fulfilled') setGitStatus(gitRes.value.git);
    if (backupRes.status === 'fulfilled') setBackups(backupRes.value.backups);
    if (secRes.status === 'fulfilled') setSecurityFindings(secRes.value.findings);
    if (auditRes.status === 'fulfilled') setAuditLogs(auditRes.value.logs);
    if (learnRes.status === 'fulfilled') {
      setLearning(learnRes.value.learning);
      learningRef.current = learnRes.value.learning;
      speedRef.current = learnRes.value.learning.codingSpeed;
    }
  }, []);

  const openFile = useCallback(
    async (projectId: string, relPath: string) => {
      setActiveDiff(null);
      if (centerMode === 'preview') setCenterMode('code');
      const existing = tabs.find((t) => t.path === relPath && !t.isCompanion);
      if (existing) {
        setActiveTabPath(relPath);
        return;
      }
      try {
        const res = await api.readFile(projectId, relPath);
        setTabs((prev) => {
          if (prev.some((t) => t.path === relPath && !t.isCompanion)) return prev;
          return [
            ...prev,
            {
              path: relPath,
              content: res.content,
              savedContent: res.content,
              language: res.language,
            },
          ];
        });
        setActiveTabPath(relPath);
      } catch (err) {
        pushLog('errors', 'error', 'Open file failed', (err as Error).message);
      }
    },
    [centerMode, pushLog, tabs]
  );

  // Initial public config load (safe without sign-in)
  useEffect(() => {
    void testConnection();
    let cancelled = false;
    (async () => {
      try {
        const cfg = await api.getConfig();
        if (!cancelled) setServerConfig(cfg);
      } catch (err) {
        if (!cancelled) pushLog('errors', 'error', 'Configuration error', (err as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pushLog]);

  // Load authenticated user's projects & companion files; clear immediately on sign-out or account switch
  useEffect(() => {
    let cancelled = false;
    setProjects([]);
    setActiveProjectId('');
    setTree([]);
    setTabs([]);
    setActiveTabPath(null);
    setActiveDiff(null);
    setCompanionFiles([]);
    setBackups([]);
    setSecurityFindings([]);
    setAuditLogs([]);
    setGitStatus(null);
    setReadinessChecks(null);

    if (!currentUser) {
      return;
    }

    (async () => {
      try {
        const [projRes, compRes] = await Promise.all([
          api.listProjects(),
          api.getCompanionFiles(),
        ]);
        if (cancelled) return;
        setProjects(projRes.projects);
        setCompanionFiles(compRes.files);
        if (projRes.projects.length > 0) {
          const initial = projRes.projects[0];
          setActiveProjectId(initial.id);
          await refreshProjectData(initial.id);
          if (initial.entryFile) {
            try {
              const file = await api.readFile(initial.id, initial.entryFile);
              if (!cancelled) {
                setTabs([
                  {
                    path: initial.entryFile,
                    content: file.content,
                    savedContent: file.content,
                    language: file.language,
                  },
                ]);
                setActiveTabPath(initial.entryFile);
              }
            } catch {
              // ignore missing entry file
            }
          }
          pushLog(
            'terminal',
            'info',
            'Workspace ready',
            `Loaded ${initial.name} (${initial.fileCount} files). Run Syntax Check, Security Scan, or open Desktop & Sublime to download the Phase 1 bundle.`
          );
        }
      } catch (err) {
        if (!cancelled) pushLog('errors', 'error', 'Initialization error', (err as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentUser?.uid, pushLog, refreshProjectData]);

  // Switch active project
  const handleSelectProject = async (projectId: string) => {
    if (projectId === activeProjectId) return;
    if (abortRef.current) {
      stopRequestedRef.current = true;
      abortRef.current.abort();
      abortRef.current = null;
    }
    setIsStreamingCode(false);
    setIsPaused(false);
    pausedRef.current = false;
    setCurrentStreamingPath(null);
    setStreamingHighlightLine(null);
    setStreamingChangeStatus(null);
    setActiveProjectId(projectId);
    setTabs([]);
    setActiveTabPath(null);
    setActiveDiff(null);
    setSearchQuery('');
    setSearchMatches([]);
    setLastErrorText('');
    setReadinessChecks(null);
    await refreshProjectData(projectId);
    const target = projects.find((p) => p.id === projectId);
    if (target?.entryFile) {
      try {
        const file = await api.readFile(projectId, target.entryFile);
        setTabs([
          {
            path: target.entryFile,
            content: file.content,
            savedContent: file.content,
            language: file.language,
          },
        ]);
        setActiveTabPath(target.entryFile);
      } catch {
        // ignore
      }
    }
    setCenterMode('code');
    setPreviewMinimized(false);
    setForceRightTab('preview');
    setRightActiveTab('preview');
    setPreviewRefreshToken((n) => n + 1);
    pushLog('terminal', 'info', 'Switched project', `Active workspace: ${target?.name || projectId}`);
  };

  // Debounced search
  useEffect(() => {
    if (!activeProjectId || !searchQuery.trim()) {
      setSearchMatches([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await api.search(activeProjectId, searchQuery);
        setSearchMatches(res.matches);
      } catch {
        setSearchMatches([]);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [activeProjectId, searchQuery]);

  const handleSaveTab = async () => {
    if (!activeProjectId || !activeTab || activeTab.readOnly) return;
    setSaveMessage('Saving...');
    try {
      await api.writeFile(
        activeProjectId,
        activeTab.path,
        activeTab.content,
        settings.autoBackupOnWrite,
        'Manual save from IDE editor'
      );
      setTabs((prev) =>
        prev.map((t) => (t.path === activeTab.path ? { ...t, savedContent: t.content } : t))
      );
      setSaveMessage('Saved');
      setPreviewRefreshToken((n) => n + 1);
      await refreshProjectData(activeProjectId);
      pushLog('build', 'success', 'File saved', `Saved ${activeTab.path}`);
    } catch (err) {
      setSaveMessage('Save failed');
      pushLog('errors', 'error', 'Save failed', (err as Error).message);
    }
  };

  const handleCloseTab = (path: string) => {
    setTabs((prev) => {
      const next = prev.filter((t) => t.path !== path);
      if (activeTabPath === path) {
        setActiveTabPath(next.length > 0 ? next[next.length - 1].path : null);
      }
      return next;
    });
  };

  const handleCreateFile = async (relPath: string) => {
    if (!activeProjectId) return;
    try {
      await api.writeFile(activeProjectId, relPath, '', false, 'Created new file');
      await refreshProjectData(activeProjectId);
      await openFile(activeProjectId, relPath);
      pushLog('terminal', 'info', 'File created', relPath);
    } catch (err) {
      pushLog('errors', 'error', 'Create file failed', (err as Error).message);
    }
  };

  const handleCreateFolder = async (relPath: string) => {
    if (!activeProjectId) return;
    try {
      await api.createFolder(activeProjectId, relPath);
      await refreshProjectData(activeProjectId);
      pushLog('terminal', 'info', 'Folder created', relPath);
    } catch (err) {
      pushLog('errors', 'error', 'Create folder failed', (err as Error).message);
    }
  };

  const handleRenameEntry = async (from: string, to: string) => {
    if (!activeProjectId) return;
    try {
      await api.renameEntry(activeProjectId, from, to);
      setTabs((prev) => prev.map((t) => (t.path === from ? { ...t, path: to } : t)));
      if (activeTabPath === from) setActiveTabPath(to);
      await refreshProjectData(activeProjectId);
      pushLog('terminal', 'info', 'Renamed entry', `${from} -> ${to}`);
    } catch (err) {
      pushLog('errors', 'error', 'Rename failed', (err as Error).message);
    }
  };

  const handleSyncCompanion = async () => {
    if (!activeProjectId) return;
    try {
      const res = await api.syncCompanion(activeProjectId);
      await refreshProjectData(activeProjectId);
      pushLog('build', 'success', 'Synced Phases 1–8 bundle', `Synced ${res.synced} files into ${activeProject?.name || activeProjectId}`);
    } catch (err) {
      pushLog('errors', 'error', 'Sync failed', (err as Error).message);
    }
  };

  const handleDeleteEntry = async (relPath: string) => {
    if (!activeProjectId) return;
    try {
      await api.deleteEntry(activeProjectId, relPath);
      handleCloseTab(relPath);
      await refreshProjectData(activeProjectId);
      pushLog('terminal', 'warning', 'Deleted entry', `${relPath} (backup saved for files)`);
    } catch (err) {
      pushLog('errors', 'error', 'Delete failed', (err as Error).message);
    }
  };

  const handleCreateProject = async (payload: {
    name: string;
    description: string;
    stack: string;
    defaultLanguage: string;
    template: 'blank' | 'web' | 'python_api' | 'phase1_desktop';
  }) => {
    try {
      const { project } = await api.createProject(payload);
      setProjects((prev) => [project, ...prev]);
      setActiveProjectId(project.id);
      setTabs([]);
      setActiveTabPath(null);
      setActiveDiff(null);
      await refreshProjectData(project.id);
      if (project.entryFile) {
        const file = await api.readFile(project.id, project.entryFile);
        setTabs([
          {
            path: project.entryFile,
            content: file.content,
            savedContent: file.content,
            language: file.language,
          },
        ]);
        setActiveTabPath(project.entryFile);
      }
      setCenterMode('code');
      setPreviewMinimized(false);
      setForceRightTab('preview');
      setRightActiveTab('preview');
      pushLog('terminal', 'success', 'Project created', `Created ${project.name}`);
    } catch (err) {
      pushLog('errors', 'error', 'Create project failed', (err as Error).message);
    }
  };

  const handleCreateProjectFromWork = async (payload: {
    name: string;
    description: string;
    stack: string;
    defaultLanguage: string;
    template: 'web' | 'python_api' | 'blank';
  }): Promise<string | null> => {
    try {
      const { project } = await api.createProject(payload);
      setProjects((prev) => [project, ...prev]);
      pushLog('terminal', 'success', 'Project created from Work Centre', `Created ${project.name}`);
      return project.id;
    } catch (err) {
      pushLog('errors', 'error', 'Create project failed', (err as Error).message);
      return null;
    }
  };

  const openRestartModal = async (project: ProjectSummary) => {
    let hasPlan = project.id === activeProjectId ? learningRef.current.fileQueue.length > 0 : false;
    if (project.id !== activeProjectId) {
      try {
        const res = await api.getLearningState(project.id);
        hasPlan = res.learning.fileQueue.length > 0;
      } catch {
        hasPlan = false;
      }
    }
    setRestartTargetHasPlan(hasPlan);
    setRestartTarget(project);
  };

  const handleConfirmRestartProject = async (
    project: ProjectSummary,
    mode: 'replay' | 'fresh',
    clearFiles: boolean
  ) => {
    // Stop any active streaming first
    if (abortRef.current) {
      stopRequestedRef.current = true;
      abortRef.current.abort();
      abortRef.current = null;
    }
    setIsStreamingCode(false);
    setIsPaused(false);
    pausedRef.current = false;
    setCurrentStreamingPath(null);
    setStreamingHighlightLine(null);
    setStreamingChangeStatus(null);
    setActiveDiff(null);

    const switchingProject = project.id !== activeProjectId;
    try {
      const res = await api.restartProject(project.id, { mode, clearFiles });
      setProjects((prev) => prev.map((p) => (p.id === project.id ? res.project : p)));
      setActiveProjectId(project.id);
      setLearning(res.learning);
      learningRef.current = res.learning;
      speedRef.current = res.learning.codingSpeed;
      setSession(res.session);
      setLastErrorText('');
      if (switchingProject || (mode === 'fresh' && clearFiles)) {
        setTabs([]);
        setActiveTabPath(null);
      }
      if (mode === 'fresh') {
        setHeroPrompt('');
      }
      await refreshProjectData(project.id);
      setPreviewRefreshToken((n) => n + 1);
      setCenterMode('code');
      setBottomCollapsed(false);

      if (mode === 'replay' && res.learning.fileQueue.length > 0) {
        setLeftView('stages');
        setForceRightTab('learn');
        setRightActiveTab('learn');
        pushLog('build', 'info', 'Project restarted', `Replaying ${project.name} from file 1...`);
        stopRequestedRef.current = false;
        void streamFileAtIndex(project.id, 0);
      } else {
        setLeftView(clearFiles ? 'explorer' : 'projects');
        setForceRightTab('preview');
        setRightActiveTab('preview');
        pushLog(
          'terminal',
          'success',
          'Project reset',
          clearFiles
            ? `${project.name} cleared and reset (${res.backupsCreated} backup(s) saved).`
            : `${project.name} progress reset and ready for a new prompt.`
        );
      }
    } catch (err) {
      pushLog('errors', 'error', 'Restart project failed', (err as Error).message);
    }
  };

  const handleConfirmRenameProject = async (project: ProjectSummary, name: string, description: string) => {
    try {
      const { project: updated } = await api.renameProject(project.id, { name, description });
      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      pushLog('terminal', 'success', 'Project renamed', `${project.name} → ${updated.name}`);
    } catch (err) {
      pushLog('errors', 'error', 'Rename project failed', (err as Error).message);
    }
  };

  const handleDuplicateProject = async (project: ProjectSummary) => {
    try {
      const { project: copy } = await api.duplicateProject(project.id);
      setProjects((prev) => [copy, ...prev]);
      pushLog('terminal', 'success', 'Project duplicated', `Created copy: ${copy.name} (${copy.fileCount} files)`);
    } catch (err) {
      pushLog('errors', 'error', 'Duplicate project failed', (err as Error).message);
    }
  };

  const handleConfirmDeleteProject = async (project: ProjectSummary) => {
    try {
      const res = await api.deleteProject(project.id);
      const remaining = projects.filter((p) => p.id !== project.id);
      setProjects(remaining);
      if (project.id === activeProjectId) {
        if (abortRef.current) {
          stopRequestedRef.current = true;
          abortRef.current.abort();
          abortRef.current = null;
        }
        setTabs([]);
        setActiveTabPath(null);
        setActiveDiff(null);
        setReadinessChecks(null);
        if (remaining.length > 0) {
          const next = remaining[0];
          setActiveProjectId(next.id);
          await refreshProjectData(next.id);
          if (next.entryFile) {
            try {
              const file = await api.readFile(next.id, next.entryFile);
              setTabs([{ path: next.entryFile, content: file.content, savedContent: file.content, language: file.language }]);
              setActiveTabPath(next.entryFile);
            } catch {
              // ignore if missing entry
            }
          }
        } else {
          setActiveProjectId('');
          setTree([]);
        }
      }
      pushLog(
        'terminal',
        'warning',
        'Project deleted',
        `Removed ${project.name} (${res.backupsCreated} backup snapshot(s) archived).`
      );
    } catch (err) {
      pushLog('errors', 'error', 'Delete project failed', (err as Error).message);
    }
  };

  const handleReplaceInFile = async (filePath: string, query: string, replacement: string) => {
    if (!activeProjectId || !query) return;
    try {
      const current = await api.readFile(activeProjectId, filePath);
      const updatedContent = current.content.split(query).join(replacement);
      if (updatedContent === current.content) {
        pushLog('terminal', 'info', 'No replacement made', `No exact matches for "${query}" in ${filePath}`);
        return;
      }
      await api.writeFile(activeProjectId, filePath, updatedContent, true, `Find & Replace: "${query}" -> "${replacement}"`);
      setTabs((prev) =>
        prev.map((t) =>
          t.path === filePath && !t.isCompanion
            ? { ...t, content: updatedContent, savedContent: updatedContent }
            : t
        )
      );
      const res = await api.search(activeProjectId, searchQuery);
      setSearchMatches(res.matches);
      await refreshProjectData(activeProjectId);
      setPreviewRefreshToken((n) => n + 1);
      pushLog('build', 'success', 'Replaced in file', `Updated ${filePath} (backup saved).`);
    } catch (err) {
      pushLog('errors', 'error', 'Replace failed', (err as Error).message);
    }
  };

  const handleCheckReadiness = async () => {
    if (!activeProjectId) return;
    setReadinessLoading(true);
    try {
      const res = await api.getProjectReadiness(activeProjectId);
      setReadinessChecks(res.checks);
      const passedCount = res.checks.filter((c) => c.passed).length;
      pushLog(
        'build',
        passedCount === res.checks.length ? 'success' : 'warning',
        'Deployment readiness checked',
        `${passedCount}/${res.checks.length} checks passed for ${activeProject?.name || activeProjectId}.`
      );
    } catch (err) {
      pushLog('errors', 'error', 'Readiness check failed', (err as Error).message);
    } finally {
      setReadinessLoading(false);
    }
  };

  const handleRunCheck = async (
    commandKey: 'syntax_check' | 'node_test' | 'python_compile' | 'python_unittest' | 'security_scan' | 'json_validate'
  ) => {
    if (!activeProjectId) return;
    setRunningCheck(true);
    setBottomCollapsed(false);
    setBottomTab('tests');
    try {
      const { result } = await api.runCheck(activeProjectId, commandKey);
      setTestResults((prev) => [result, ...prev.slice(0, 39)]);
      if (result.status === 'failed') {
        setLastErrorText(result.output);
        pushLog('errors', 'error', `Check failed: ${result.command}`, result.output);
      } else {
        pushLog('build', 'success', `Check ${result.status}: ${result.command}`, result.output);
      }
      const [secRes, auditRes] = await Promise.all([
        api.getSecurity(activeProjectId),
        api.getAudit(activeProjectId),
      ]);
      setSecurityFindings(secRes.findings);
      setAuditLogs(auditRes.logs);
      const nextLearn: LearningTrackerState = {
        ...learningRef.current,
        testsCompleted: learningRef.current.testsCompleted + 1,
        errorsDetected:
          result.status === 'failed'
            ? learningRef.current.errorsDetected + 1
            : learningRef.current.errorsDetected,
        activeActivity:
          result.status === 'failed'
            ? `Check failed: ${result.command}`
            : `Check passed: ${result.command}`,
        updatedAt: new Date().toISOString(),
      };
      await persistLearning(activeProjectId, nextLearn);
    } catch (err) {
      pushLog('errors', 'error', 'Check execution error', (err as Error).message);
    } finally {
      setRunningCheck(false);
    }
  };

  const handleRunAutonomousBuild = async (prompt: string) => {
    if (!activeProjectId) return;
    setIsAiBusy(true);
    setBottomCollapsed(false);
    pushLog('build', 'info', 'Autonomous cycle started', `Goal: ${prompt}`);
    try {
      const res = await api.runAgent(activeProjectId, {
        prompt,
        activeFilePath: activeTab?.path,
        model: settings.aiModel,
        maxTasks: settings.maxAutonomousTasks,
        autoApply: settings.autoApplySafeChanges,
      });
      setSession(res.session);
      await refreshProjectData(activeProjectId);
      setPreviewRefreshToken((n) => n + 1);
      if (res.proposals.length > 0 && !settings.autoApplySafeChanges) {
        setActiveDiff(res.proposals[0]);
      }
      pushLog(
        'build',
        'success',
        'Autonomous cycle completed',
        `Staged ${res.proposals.length} file proposal(s). Review changes in the center diff view or right Review tab.`
      );
    } catch (err) {
      pushLog('errors', 'error', 'Autonomous build failed', (err as Error).message);
    } finally {
      setIsAiBusy(false);
    }
  };

  const handleExplainFile = useCallback(
    async (projectId: string, filePath: string, codeOverride?: string) => {
      if (!projectId || !filePath) return;
      try {
        const res = await api.explainCode(projectId, {
          filePath,
          code: codeOverride,
          difficulty: learningRef.current.difficulty,
          model: settings.aiModel,
        });
        setLearning(res.learning);
        learningRef.current = res.learning;
        pushLog('build', 'info', 'Teacher note ready', `Explained ${filePath}`);
      } catch (err) {
        pushLog('errors', 'error', 'Explanation failed', (err as Error).message);
      }
    },
    [pushLog, settings.aiModel]
  );

  const streamFileAtIndex = useCallback(
    async (projectId: string, index: number) => {
      const queue = learningRef.current.fileQueue;
      const item = queue[index];
      if (!item) return;

      stopRequestedRef.current = false;
      pausedRef.current = false;
      setIsPaused(false);
      setIsStreamingCode(true);
      setCurrentStreamingPath(item.path);
      setStreamingHighlightLine(1);
      setStreamingChangeStatus(item.action === 'modify' ? 'modified' : 'new');
      setActiveDiff(null);
      if (centerMode === 'preview') setCenterMode('code');

      bufferRef.current = '';
      streamDoneRef.current = false;

      // Mark file & stage as active locally
      const startState: LearningTrackerState = {
        ...learningRef.current,
        currentFileIndex: index,
        activeActivity: `Writing ${item.path}...`,
        fileQueue: learningRef.current.fileQueue.map((f, i) =>
          i === index ? { ...f, status: 'streaming' } : f
        ),
        stages: learningRef.current.stages.map((s) =>
          s.id === item.stageId && s.status !== 'completed' ? { ...s, status: 'in_progress' } : s
        ),
        updatedAt: new Date().toISOString(),
      };
      setLearning(startState);
      learningRef.current = startState;

      // Ensure tab exists and starts fresh for streaming
      setTabs((prev) => {
        const existingIdx = prev.findIndex((t) => t.path === item.path && !t.isCompanion);
        if (existingIdx >= 0) {
          return prev.map((t, i) =>
            i === existingIdx ? { ...t, content: '', language: item.language, readOnly: false } : t
          );
        }
        return [
          ...prev,
          {
            path: item.path,
            content: '',
            savedContent: '',
            language: item.language,
          },
        ];
      });
      setActiveTabPath(item.path);

      let written = '';
      let serverDoneContent: string | null = null;
      let serverDoneLearning: LearningTrackerState | null = null;
      let streamError: Error | null = null;

      const takeSlice = (buf: string, speed: CodingSpeed): string => {
        if (!buf) return '';
        if (speed === 'instant') return buf;
        const nl = buf.indexOf('\n');
        if (speed === 'very_slow') {
          // Reveal one tiny readable piece at a time and always stop cleanly at end of each line
          if (nl !== -1 && nl <= 6) return buf.slice(0, nl + 1);
          const space = buf.indexOf(' ');
          if (space !== -1 && space <= 8 && (nl === -1 || space < nl)) {
            return buf.slice(0, space + 1);
          }
          const limit = nl !== -1 ? Math.min(6, nl) : Math.min(6, buf.length);
          return buf.slice(0, Math.max(1, limit));
        }
        if (speed === 'slow') {
          if (nl !== -1 && nl <= 16) return buf.slice(0, nl + 1);
          const limit = nl !== -1 ? Math.min(16, nl) : Math.min(16, buf.length);
          return buf.slice(0, Math.max(1, limit));
        }
        if (speed === 'normal') {
          if (nl !== -1 && nl <= 40) return buf.slice(0, nl + 1);
          return buf.slice(0, Math.min(40, buf.length));
        }
        return buf.slice(0, Math.min(140, buf.length));
      };

      const delayFor = (speed: CodingSpeed, chunk: string): number => {
        const endedLine = chunk.endsWith('\n');
        switch (speed) {
          case 'very_slow':
            return endedLine ? 950 : 210;
          case 'slow':
            return endedLine ? 450 : 120;
          case 'normal':
            return endedLine ? 140 : 60;
          case 'fast':
            return 22;
          case 'instant':
          default:
            return 0;
        }
      };

      const controller = new AbortController();
      abortRef.current = controller;

      const flushPromise = (async () => {
        while (true) {
          if (stopRequestedRef.current) break;
          if (pausedRef.current) {
            await new Promise((r) => setTimeout(r, 120));
            continue;
          }
          if (bufferRef.current.length > 0) {
            const speed = speedRef.current;
            const chunk = takeSlice(bufferRef.current, speed);
            bufferRef.current = bufferRef.current.slice(chunk.length);
            written += chunk;
            const nextWritten = written;
            const lineNum = nextWritten.split('\n').length;
            setStreamingHighlightLine(lineNum);
            setTabs((prev) =>
              prev.map((t) =>
                t.path === item.path && !t.isCompanion ? { ...t, content: nextWritten } : t
              )
            );
            const waitMs = delayFor(speed, chunk);
            if (waitMs > 0) {
              await new Promise((r) => setTimeout(r, waitMs));
            }
          } else if (streamDoneRef.current) {
            break;
          } else {
            await new Promise((r) => setTimeout(r, 35));
          }
        }
      })();

      try {
        await api.streamLearningFile(
          projectId,
          { fileIndex: index, model: settings.aiModel },
          {
            signal: controller.signal,
            onStart: (p, lang) => {
              setCurrentStreamingPath(p);
              setTabs((prev) =>
                prev.map((t) => (t.path === p && !t.isCompanion ? { ...t, language: lang } : t))
              );
              pushLog('build', 'info', 'Writing file', `Streaming ${p}...`);
            },
            onDelta: (text) => {
              bufferRef.current += text;
            },
            onDone: (_p, content, updatedLearn) => {
              serverDoneContent = content;
              serverDoneLearning = updatedLearn;
              streamDoneRef.current = true;
            },
          }
        );
        streamDoneRef.current = true;
        await flushPromise;
      } catch (err) {
        streamDoneRef.current = true;
        if (controller.signal.aborted || stopRequestedRef.current) {
          pushLog('build', 'warning', 'Generation stopped', `Kept partial code for ${item.path}`);
        } else {
          streamError = err as Error;
          pushLog('errors', 'error', `Failed writing ${item.path}`, streamError.message);
        }
      } finally {
        abortRef.current = null;
      }

      if (streamError) {
        const failedState: LearningTrackerState = {
          ...learningRef.current,
          activeActivity: `Error while writing ${item.path}`,
          errorsDetected: learningRef.current.errorsDetected + 1,
          fileQueue: learningRef.current.fileQueue.map((f, i) =>
            i === index ? { ...f, status: 'error', partialContent: written } : f
          ),
          updatedAt: new Date().toISOString(),
        };
        await persistLearning(projectId, failedState);
        setIsStreamingCode(false);
        setIsPaused(false);
        setCurrentStreamingPath(null);
        setStreamingHighlightLine(null);
        setStreamingChangeStatus(null);
        return;
      }

      if (stopRequestedRef.current) {
        setTabs((prev) =>
          prev.map((t) =>
            t.path === item.path && !t.isCompanion ? { ...t, savedContent: t.content } : t
          )
        );
        const stoppedState: LearningTrackerState = {
          ...learningRef.current,
          activeActivity: `Paused at ${item.path} (partial code saved)`,
          fileQueue: learningRef.current.fileQueue.map((f, i) =>
            i === index ? { ...f, status: 'pending', partialContent: written } : f
          ),
          updatedAt: new Date().toISOString(),
        };
        await persistLearning(projectId, stoppedState);
        await refreshProjectData(projectId);
        setIsStreamingCode(false);
        setIsPaused(false);
        setCurrentStreamingPath(null);
        setStreamingHighlightLine(null);
        setStreamingChangeStatus(null);
        return;
      }

      // Finalize completed file with canonical server-cleaned code
      const finalContent = serverDoneContent ?? written;
      setTabs((prev) =>
        prev.map((t) =>
          t.path === item.path && !t.isCompanion
            ? { ...t, content: finalContent, savedContent: finalContent }
            : t
        )
      );

      if (serverDoneLearning) {
        setLearning(serverDoneLearning);
        learningRef.current = serverDoneLearning;
      }

      setPreviewRefreshToken((n) => n + 1);
      await refreshProjectData(projectId);
      setIsStreamingCode(false);
      setIsPaused(false);
      setCurrentStreamingPath(null);
      setStreamingHighlightLine(null);
      setStreamingChangeStatus(null);
      pushLog('build', 'success', 'File completed', `${item.path} (${finalContent.split('\n').length} lines)`);

      const activeExecMode = learningRef.current.executionMode || (learningRef.current.learnModeEnabled ? 'learn' : 'execute');

      if (activeExecMode !== 'execute' && learningRef.current.learnModeEnabled) {
        void handleExplainFile(projectId, item.path, finalContent);
      }

      if (activeExecMode === 'guided' && !stopRequestedRef.current) {
        const guidedState: LearningTrackerState = {
          ...learningRef.current,
          activeActivity: `Guided Work paused after ${item.path} — review the explanation, then click Write Next.`,
          updatedAt: new Date().toISOString(),
        };
        await persistLearning(projectId, guidedState);
        setForceRightTab('learn');
      } else if (learningRef.current.runMode === 'auto' && !stopRequestedRef.current) {
        const nextIdx = learningRef.current.fileQueue.findIndex(
          (f, i) => i > index && f.status !== 'completed'
        );
        if (nextIdx !== -1) {
          const betweenFileMs =
            speedRef.current === 'very_slow'
              ? 2000
              : speedRef.current === 'slow'
              ? 1100
              : speedRef.current === 'normal'
              ? 450
              : speedRef.current === 'fast'
              ? 200
              : 100;
          setTimeout(() => {
            if (!stopRequestedRef.current) {
              void streamFileAtIndex(projectId, nextIdx);
            }
          }, betweenFileMs);
        } else if (learningRef.current.fileQueue.length > 0 && learningRef.current.fileQueue.every((f) => f.status === 'completed')) {
          // Automatic post-build analysis: syntax check, security scan, final stages, and learning summary
          void (async () => {
            const checkingState: LearningTrackerState = {
              ...learningRef.current,
              activeActivity: 'All files written — running automatic syntax & security analysis...',
              stages: learningRef.current.stages.map((s) =>
                s.category === 'testing' ? { ...s, status: 'in_progress' } : s
              ),
              updatedAt: new Date().toISOString(),
            };
            await persistLearning(projectId, checkingState);
            let passedCount = 0;
            let errorCountDelta = 0;
            try {
              const syntaxRes = await api.runCheck(projectId, 'syntax_check');
              setTestResults((prev) => [syntaxRes.result, ...prev.slice(0, 39)]);
              passedCount += 1;
              if (syntaxRes.result.status === 'failed') {
                errorCountDelta += 1;
                setLastErrorText(syntaxRes.result.output);
                pushLog('errors', 'error', 'Auto syntax check failed', syntaxRes.result.output);
              } else {
                pushLog('build', 'success', 'Auto syntax check passed', syntaxRes.result.output);
              }
            } catch {
              // ignore non-applicable syntax check
            }
            try {
              const secRes = await api.runCheck(projectId, 'security_scan');
              setTestResults((prev) => [secRes.result, ...prev.slice(0, 39)]);
              passedCount += 1;
              if (secRes.result.status === 'failed') {
                errorCountDelta += 1;
              }
              const refreshedSec = await api.getSecurity(projectId);
              setSecurityFindings(refreshedSec.findings);
              pushLog(
                'build',
                refreshedSec.findings.length > 0 ? 'warning' : 'success',
                'Auto security scan complete',
                `${refreshedSec.findings.length} finding(s) detected.`
              );
            } catch {
              // ignore
            }
            let summaryText = learningRef.current.finalSummary;
            try {
              const sumRes = await api.generateLearningSummary(projectId, { model: settings.aiModel });
              summaryText = sumRes.summary;
            } catch {
              // ignore
            }
            const completedState: LearningTrackerState = {
              ...learningRef.current,
              finalSummary: summaryText,
              testsCompleted: learningRef.current.testsCompleted + passedCount,
              errorsDetected: learningRef.current.errorsDetected + errorCountDelta,
              stages: learningRef.current.stages.map((s) =>
                s.category === 'testing' || s.category === 'debugging' || s.category === 'final' || s.category === 'integration'
                  ? { ...s, status: 'completed' }
                  : s
              ),
              activeActivity: 'Project complete — analyzed, written, explained, and checked.',
              updatedAt: new Date().toISOString(),
            };
            await persistLearning(projectId, completedState);
            setPreviewRefreshToken((n) => n + 1);
            const hasHtml = learningRef.current.fileQueue.some((f) => f.path.toLowerCase().endsWith('.html'));
            if (hasHtml) {
              setCenterMode('code');
              setPreviewMinimized(false);
              setForceRightTab('preview');
              setRightActiveTab('preview');
              const liveUrl = `${window.location.origin}/api/preview/${encodeURIComponent(projectId)}`;
              pushLog('build', 'success', 'Live app URL ready', `Open or share your built website/app: ${liveUrl}`);
            }
            pushLog('build', 'success', 'Auto-build finished', 'All project files are written, analyzed, and ready.');
          })();
        }
      }
    },
    [centerMode, handleExplainFile, persistLearning, pushLog, refreshProjectData, settings.aiModel]
  );

  const handleStartLearningBuild = async (prompt: string) => {
    const cleaned = prompt.trim();
    if (!activeProjectId || !cleaned) return;
    stopRequestedRef.current = false;
    setIsAiBusy(true);
    setBottomCollapsed(false);
    setLeftView('stages');
    setForceRightTab('learn');
    setLearning((prev) => ({
      ...prev,
      runMode: 'auto',
      goalPrompt: cleaned,
      activeActivity: 'Analyzing project requirements & designing architecture...',
      updatedAt: new Date().toISOString(),
    }));
    pushLog('build', 'info', 'Auto-build started', `Analyzing: ${cleaned}`);
    try {
      const { learning: planned } = await api.createLearningPlan(activeProjectId, {
        prompt: cleaned,
        difficulty: learningRef.current.difficulty,
        model: settings.aiModel,
      });
      const autoPlanned: LearningTrackerState = { ...planned, runMode: 'auto' };
      setLearning(autoPlanned);
      learningRef.current = autoPlanned;
      await refreshProjectData(activeProjectId);
      pushLog(
        'build',
        'success',
        'Blueprint ready',
        `Planned ${autoPlanned.stages.length} stages and ${autoPlanned.fileQueue.length} files. Starting automatic code writing...`
      );
      setIsAiBusy(false);
      if (autoPlanned.fileQueue.length > 0) {
        void streamFileAtIndex(activeProjectId, 0);
      } else {
        setLearning((prev) => ({
          ...prev,
          activeActivity: 'Plan returned no files to generate. Try describing specific features or files.',
          updatedAt: new Date().toISOString(),
        }));
      }
    } catch (err) {
      const msg = (err as Error).message || 'Blueprint planning failed.';
      setLearning((prev) => ({
        ...prev,
        activeActivity: `Failed: ${msg}`,
        errorsDetected: prev.errorsDetected + 1,
        updatedAt: new Date().toISOString(),
      }));
      setBottomCollapsed(false);
      setBottomTab('errors');
      pushLog('errors', 'error', 'Blueprint planning failed', msg);
      setIsAiBusy(false);
    }
  };

  const handleDashboardStart = () => {
    if (!activeProjectId || isStreamingCode) return;
    const queue = learningRef.current.fileQueue;
    if (queue.length === 0) return;
    const currentIdx = learningRef.current.currentFileIndex;
    const targetIdx =
      queue[currentIdx] && queue[currentIdx].status !== 'completed'
        ? currentIdx
        : queue.findIndex((f) => f.status !== 'completed');
    if (targetIdx >= 0) {
      void streamFileAtIndex(activeProjectId, targetIdx);
    }
  };

  const handlePauseStream = () => {
    pausedRef.current = true;
    setIsPaused(true);
  };

  const handleResumeStream = () => {
    pausedRef.current = false;
    setIsPaused(false);
  };

  const handleStopStream = () => {
    stopRequestedRef.current = true;
    pausedRef.current = false;
    setIsPaused(false);
    if (abortRef.current) {
      abortRef.current.abort();
    }
  };

  const handlePrevQueueFile = () => {
    if (!activeProjectId || isStreamingCode) return;
    const nextIdx = Math.max(0, learningRef.current.currentFileIndex - 1);
    const nextState: LearningTrackerState = {
      ...learningRef.current,
      currentFileIndex: nextIdx,
      updatedAt: new Date().toISOString(),
    };
    void persistLearning(activeProjectId, nextState);
    const item = nextState.fileQueue[nextIdx];
    if (item && item.status === 'completed') void openFile(activeProjectId, item.path);
  };

  const handleNextQueueFile = () => {
    if (!activeProjectId || isStreamingCode) return;
    const maxIdx = Math.max(0, learningRef.current.fileQueue.length - 1);
    const nextIdx = Math.min(maxIdx, learningRef.current.currentFileIndex + 1);
    const nextState: LearningTrackerState = {
      ...learningRef.current,
      currentFileIndex: nextIdx,
      updatedAt: new Date().toISOString(),
    };
    void persistLearning(activeProjectId, nextState);
    const item = nextState.fileQueue[nextIdx];
    if (item && item.status === 'completed') void openFile(activeProjectId, item.path);
  };

  const handleRestartCurrentFile = () => {
    if (!activeProjectId || isStreamingCode) return;
    const idx = learningRef.current.currentFileIndex;
    if (learningRef.current.fileQueue[idx]) {
      void streamFileAtIndex(activeProjectId, idx);
    }
  };

  const handleSelectQueueFile = (index: number) => {
    if (!activeProjectId) return;
    const item = learningRef.current.fileQueue[index];
    if (!item) return;
    const nextState: LearningTrackerState = {
      ...learningRef.current,
      currentFileIndex: index,
      updatedAt: new Date().toISOString(),
    };
    void persistLearning(activeProjectId, nextState);
    if (item.status === 'completed') {
      void openFile(activeProjectId, item.path);
    } else if (!isStreamingCode) {
      void streamFileAtIndex(activeProjectId, index);
    }
  };

  const handleChangeSpeed = (codingSpeed: CodingSpeed) => {
    speedRef.current = codingSpeed;
    const nextState: LearningTrackerState = {
      ...learningRef.current,
      codingSpeed,
      updatedAt: new Date().toISOString(),
    };
    void persistLearning(activeProjectId, nextState);
  };

  const handleChangeRunMode = (runMode: BuildRunMode) => {
    const nextState: LearningTrackerState = {
      ...learningRef.current,
      runMode,
      updatedAt: new Date().toISOString(),
    };
    void persistLearning(activeProjectId, nextState);
  };

  const handleChangeExecutionMode = (executionMode: ExecutionLearningMode) => {
    const nextState: LearningTrackerState = {
      ...learningRef.current,
      executionMode,
      learnModeEnabled: executionMode !== 'execute',
      runMode: executionMode === 'guided' ? 'step' : learningRef.current.runMode,
      updatedAt: new Date().toISOString(),
    };
    void persistLearning(activeProjectId, nextState);
    if (executionMode !== 'execute') setForceRightTab('learn');
  };

  const handleChangeDifficulty = (difficulty: DifficultyLevel) => {
    const nextState: LearningTrackerState = {
      ...learningRef.current,
      difficulty,
      updatedAt: new Date().toISOString(),
    };
    void persistLearning(activeProjectId, nextState);
  };

  const handleMarkFile = (filePath: string, mark: 'understood' | 'review') => {
    const prev = learningRef.current;
    const exp = prev.explanations[filePath];
    const concepts = exp?.concepts || [];
    const understood = new Set(prev.conceptsUnderstood);
    const review = new Set(prev.conceptsNeedsReview);
    for (const c of concepts) {
      if (mark === 'understood') {
        understood.add(c);
        review.delete(c);
      } else {
        review.add(c);
        understood.delete(c);
      }
    }
    const nextState: LearningTrackerState = {
      ...prev,
      explanations: exp ? { ...prev.explanations, [filePath]: { ...exp, mark } } : prev.explanations,
      conceptsUnderstood: Array.from(understood),
      conceptsNeedsReview: Array.from(review),
      updatedAt: new Date().toISOString(),
    };
    void persistLearning(activeProjectId, nextState);
  };

  const handleGenerateQuiz = async () => {
    if (!activeProjectId) return;
    setIsAiBusy(true);
    try {
      const res = await api.generateQuiz(activeProjectId, {
        difficulty: learningRef.current.difficulty,
        model: settings.aiModel,
      });
      setLearning(res.learning);
      learningRef.current = res.learning;
      pushLog('build', 'success', 'Quiz generated', `Created ${res.quizzes.length} coding quiz question(s).`);
    } catch (err) {
      pushLog('errors', 'error', 'Quiz generation failed', (err as Error).message);
    } finally {
      setIsAiBusy(false);
    }
  };

  const handleAnswerQuiz = (questionId: string, optionIndex: number) => {
    const nextState: LearningTrackerState = {
      ...learningRef.current,
      quizzes: learningRef.current.quizzes.map((q) =>
        q.id === questionId ? { ...q, selectedIndex: optionIndex } : q
      ),
      updatedAt: new Date().toISOString(),
    };
    void persistLearning(activeProjectId, nextState);
  };

  const handleGenerateSummary = async () => {
    if (!activeProjectId) return;
    setIsAiBusy(true);
    try {
      const res = await api.generateLearningSummary(activeProjectId, {
        model: settings.aiModel,
      });
      setLearning(res.learning);
      learningRef.current = res.learning;
      pushLog('build', 'success', 'Learning summary ready', 'Updated your project learning recap.');
    } catch (err) {
      pushLog('errors', 'error', 'Summary failed', (err as Error).message);
    } finally {
      setIsAiBusy(false);
    }
  };

  const handleCopyActiveFile = async () => {
    if (!activeTab) return;
    try {
      await navigator.clipboard.writeText(activeTab.content);
      setCopiedActive(true);
      setTimeout(() => setCopiedActive(false), 1600);
    } catch {
      pushLog('errors', 'error', 'Copy failed', 'Clipboard permission unavailable.');
    }
  };

  const handleSendChat = async (prompt: string) => {
    if (!activeProjectId) return;
    setIsAiBusy(true);
    setStreamingText('');
    try {
      await api.streamChat(
        activeProjectId,
        { prompt, activeFilePath: activeTab?.path, model: settings.aiModel },
        (delta) => setStreamingText((prev) => prev + delta)
      );
      const { session: updated } = await api.getSession(activeProjectId);
      setSession(updated);
      const nextLearn: LearningTrackerState = {
        ...learningRef.current,
        questionsAsked: learningRef.current.questionsAsked + 1,
        updatedAt: new Date().toISOString(),
      };
      void persistLearning(activeProjectId, nextLearn);
    } catch (err) {
      pushLog('errors', 'error', 'AI chat error', (err as Error).message);
    } finally {
      setStreamingText('');
      setIsAiBusy(false);
    }
  };

  const submitPrompt = (raw: string) => {
    const cleaned = raw.trim();
    if (!cleaned || isAiBusy || isStreamingCode) return;
    setHeroPrompt('');
    if (promptMode === 'live_learn') {
      void handleStartLearningBuild(cleaned);
    } else if (promptMode === 'build') {
      setForceRightTab('review');
      setRightActiveTab('review');
      void handleRunAutonomousBuild(cleaned);
    } else {
      setForceRightTab('assistant');
      setRightActiveTab('assistant');
      void handleSendChat(cleaned);
    }
  };

  const handleDecideChange = async (changeId: string, decision: 'approve' | 'reject' | 'revert') => {
    if (!activeProjectId) return;
    try {
      const { session: updated, change } = await api.decideChange(activeProjectId, changeId, decision);
      setSession(updated);
      if (activeDiff?.id === changeId) setActiveDiff(change);
      await refreshProjectData(activeProjectId);
      setPreviewRefreshToken((n) => n + 1);
      if (decision === 'approve' && change.action !== 'delete') {
        const refreshed = await api.readFile(activeProjectId, change.path);
        setTabs((prev) =>
          prev.some((t) => t.path === change.path)
            ? prev.map((t) =>
                t.path === change.path ? { ...t, content: refreshed.content, savedContent: refreshed.content } : t
              )
            : prev
        );
      }
      pushLog('build', 'success', `Change ${decision}d`, change.path);
    } catch (err) {
      pushLog('errors', 'error', 'Change decision failed', (err as Error).message);
    }
  };

  const handleRepairLastError = async () => {
    if (!activeProjectId || !lastErrorText) return;
    setIsAiBusy(true);
    try {
      const res = await api.runRepair(activeProjectId, {
        errorOutput: lastErrorText,
        userGoal: 'Resolve failure cleanly while preserving existing behavior.',
        model: settings.aiModel,
      });
      setSession(res.session);
      if (res.proposals.length > 0) setActiveDiff(res.proposals[0]);
      pushLog('build', 'warning', 'Debugger patch staged', res.repair.rootCause);
    } catch (err) {
      pushLog('errors', 'error', 'Repair attempt failed', (err as Error).message);
    } finally {
      setIsAiBusy(false);
    }
  };

  const handleOpenCompanionFile = (file: CompanionFile) => {
    setActiveDiff(null);
    const virtualPath = `companion/${file.path}`;
    setTabs((prev) => {
      if (prev.some((t) => t.path === virtualPath)) return prev;
      return [
        ...prev,
        {
          path: virtualPath,
          content: file.content,
          savedContent: file.content,
          language: file.language,
          readOnly: true,
          isCompanion: true,
        },
      ];
    });
    setActiveTabPath(virtualPath);
    if (centerMode === 'preview') setCenterMode('code');
  };

  const handleRestoreBackup = async (backupId: string) => {
    if (!activeProjectId) return;
    try {
      const { restored } = await api.restoreBackup(activeProjectId, backupId);
      await refreshProjectData(activeProjectId);
      await openFile(activeProjectId, restored.path);
      pushLog('terminal', 'success', 'Backup restored', restored.path);
    } catch (err) {
      pushLog('errors', 'error', 'Restore failed', (err as Error).message);
    }
  };

  const isDirty = Boolean(activeTab && activeTab.content !== activeTab.savedContent);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-white text-slate-900 dark:bg-[#0B0E14] dark:text-[#E6EDF5]">
      {/* Top Workbench Header */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 dark:border-[#1E2736] dark:bg-[#0E131B]">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
            JKcode AI
          </span>
          <span className="hidden h-4 w-px bg-slate-200 sm:block dark:bg-[#232D3F]" aria-hidden="true" />
          <select
            aria-label="Active project"
            value={activeProjectId}
            onChange={(e) => handleSelectProject(e.target.value)}
            className="max-w-[180px] xl:max-w-[240px] truncate rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-800 outline-none focus:border-blue-500 dark:border-[#242F42] dark:bg-[#151C27] dark:text-slate-100"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowNewProject(true)}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#171F2C] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">New Project</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="hidden md:flex items-center rounded-md bg-slate-100 p-0.5 dark:bg-[#151C27]">
            {(
              [
                ['code', 'Editor', null],
                ['preview', 'Preview', Eye],
              ] as const
            ).map(([modeId, label, Icon]) => (
              <button
                key={modeId}
                type="button"
                onClick={() => {
                  setActiveDiff(null);
                  setCenterMode(modeId);
                  if (modeId === 'preview') {
                    setPreviewMinimized(false);
                    if (workspaceMode === 'fullscreen' || workspaceMode === 'expanded' || workspaceMode === 'split') {
                      setWorkspaceMode('normal');
                    }
                  }
                }}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                  centerMode === modeId && !activeDiff
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#243044] dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {Icon && <Icon className="h-3.5 w-3.5" />}
                {label}
              </button>
            ))}
          </div>

          <WorkspaceLayoutBar
            mode={workspaceMode}
            onChange={(nextMode) => {
              setWorkspaceMode(nextMode);
              if (nextMode === 'split') {
                setCenterMode('code');
                setPreviewMinimized(false);
              } else if (nextMode === 'fullscreen' || nextMode === 'expanded') {
                setCenterMode('code');
              }
            }}
          />

          <button
            type="button"
            onClick={() => {
              const nextEnabled = !learning.learnModeEnabled;
              const nextState: LearningTrackerState = {
                ...learningRef.current,
                learnModeEnabled: nextEnabled,
                executionMode: nextEnabled ? 'learn' : 'execute',
                updatedAt: new Date().toISOString(),
              };
              void persistLearning(activeProjectId, nextState);
              if (nextEnabled) setForceRightTab('learn');
            }}
            className={`hidden sm:inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              learning.learnModeEnabled
                ? 'border-blue-500/40 bg-blue-50 text-blue-700 dark:border-blue-500/40 dark:bg-blue-950/50 dark:text-blue-300'
                : 'border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-[#2A3548] dark:text-slate-300 dark:hover:bg-[#182130]'
            }`}
          >
            <GraduationCap className="h-3.5 w-3.5" />
            Learn Mode
          </button>

          <button
            type="button"
            onClick={() => setShowWorkCentre((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              showWorkCentre
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-[#2A3548] dark:text-slate-200 dark:hover:bg-[#182130]'
            }`}
          >
            <Briefcase className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Work &amp; Income</span>
          </button>

          <DownloadMenu
            projectId={activeProjectId}
            projectName={activeProject?.name}
            activeFilePath={activeTab?.path || null}
            activeFileIsCompanion={activeTab?.isCompanion}
          />

          <button
            type="button"
            onClick={() => setShowAccountModal(true)}
            title={currentUser ? `Account: ${currentUser.email}` : 'Sign in with Google'}
            aria-label={currentUser ? 'Open account settings' : 'Sign in with Google'}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              currentUser
                ? 'border-emerald-500/40 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-[#2A3548] dark:text-slate-200 dark:hover:bg-[#182130]'
            }`}
          >
            <UserCircle2 className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">
              {currentUser ? (currentUser.displayName?.split(' ')[0] || 'Account') : 'Sign in'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMobileLeftOpen((v) => !v)}
            title="Toggle sidebar"
            aria-label="Toggle sidebar"
            className="lg:hidden rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#182130] dark:hover:text-white"
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              setPreviewMinimized(false);
              setMobileRightOpen((v) => !v);
            }}
            title="Toggle Live App & Tools"
            aria-label="Toggle Live App & Tools"
            className="xl:hidden rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#182130] dark:hover:text-white"
          >
            <PanelRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setSettings((s) => ({ ...s, theme: s.theme === 'dark' ? 'light' : 'dark' }))}
            title="Toggle light/dark theme"
            aria-label="Toggle light/dark theme"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#182130] dark:hover:text-white"
          >
            {settings.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setShowSettings(true);
              void api.getHealth().then(setHealthInfo).catch(() => {});
            }}
            title="IDE settings"
            aria-label="IDE settings"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#182130] dark:hover:text-white"
          >
            <SettingsIcon className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Work & Income Centre (keeps IDE mounted to preserve live editor & session state) */}
      {showWorkCentre && (
        <WorkIncomeCentre
          user={currentUser}
          onRequireSignIn={() => setShowAccountModal(true)}
          onClose={() => setShowWorkCentre(false)}
          aiModel={settings.aiModel}
          onCreateIdeProject={handleCreateProjectFromWork}
          onOpenIdeProject={(projectId) => {
            setShowWorkCentre(false);
            void handleSelectProject(projectId);
          }}
        />
      )}

      {/* Main 3-column Resizable IDE Shell */}
      <div className={showWorkCentre ? 'hidden' : 'flex min-h-0 flex-1 overflow-hidden'}>
        {/* Left Activity Rail */}
        {workspaceMode === 'normal' && (
        <nav
          aria-label="Sidebar sections"
          className="flex w-12 shrink-0 flex-col items-center gap-1 border-r border-slate-200 bg-slate-50 py-2 dark:border-[#1E2736] dark:bg-[#0B0E14]"
        >
          {(
            [
              ['explorer', FolderTree, 'Explorer'],
              ['projects', LayoutGrid, 'My Apps & Projects'],
              ['stages', ListChecks, 'Development Stages'],
              ['search', Search, 'Search'],
              ['git', GitBranch, 'Source Control & GitHub'],
              ['cloud', Database, 'Cloud Database'],
              ['cloudflare', Cloud, 'Cloudflare Hosting'],
              ['history', History, 'Backup History'],
              ['companion', Package, 'Desktop & Sublime Bundle'],
              ['security', ShieldCheck, 'Security Audit'],
            ] as const
          ).map(([id, Icon, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setLeftView(id)}
              title={label}
              aria-label={label}
              className={`flex h-9 w-9 items-center justify-center rounded-md transition-colors ${
                leftView === id
                  ? 'bg-blue-600/12 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400'
                  : 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#171D28] dark:hover:text-slate-100'
              }`}
            >
              <Icon className="h-4 w-4" />
            </button>
          ))}
        </nav>
        )}

        {/* Left Sidebar (Desktop pinned + mobile drawer overlay) */}
        <div
          className={`${
            workspaceMode !== 'normal'
              ? 'hidden'
              : mobileLeftOpen
              ? 'fixed inset-y-12 left-12 z-40 block shadow-xl'
              : 'hidden lg:static lg:block lg:shadow-none'
          } h-full shrink-0`}
          style={{ width: leftWidth }}
        >
          <LeftSidebar
            activeView={leftView}
            projectId={activeProjectId}
            projectName={activeProject?.name || 'Workspace'}
            tree={tree}
            activeFilePath={activeTab?.path || null}
            searchQuery={searchQuery}
            searchMatches={searchMatches}
            gitStatus={gitStatus}
            backups={backups}
            companionFiles={companionFiles}
            securityFindings={securityFindings}
            learning={learning}
            onSelectQueueFile={(idx) => {
              handleSelectQueueFile(idx);
              setMobileLeftOpen(false);
            }}
            onOpenFile={(p) => {
              openFile(activeProjectId, p);
              setMobileLeftOpen(false);
            }}
            onCreateFile={handleCreateFile}
            onCreateFolder={handleCreateFolder}
            onRenameEntry={handleRenameEntry}
            onDeleteEntry={handleDeleteEntry}
            onSearchChange={setSearchQuery}
            onGitInit={async () => {
              const { git } = await api.gitInit(activeProjectId);
              setGitStatus(git);
              pushLog('terminal', 'success', 'Git initialized', 'Created branch main');
            }}
            onGitCommit={async (msg) => {
              const out = await api.gitCommit(activeProjectId, msg);
              setGitStatus(out.status);
              pushLog('terminal', 'info', 'Git commit', out.output);
            }}
            onGitSetRemote={async (remoteUrl) => {
              try {
                const { git } = await api.gitSetRemote(activeProjectId, remoteUrl);
                setGitStatus(git);
                pushLog('terminal', 'success', 'GitHub remote linked', remoteUrl);
              } catch (err) {
                pushLog('errors', 'error', 'GitHub link failed', (err as Error).message);
              }
            }}
            onGitRefresh={async () => {
              const { git } = await api.getGit(activeProjectId);
              setGitStatus(git);
            }}
            onRestoreBackup={handleRestoreBackup}
            onOpenCompanionFile={(f) => {
              handleOpenCompanionFile(f);
              setMobileLeftOpen(false);
            }}
            onSyncCompanion={handleSyncCompanion}
            onRefreshSecurity={async () => {
              const { findings } = await api.getSecurity(activeProjectId);
              setSecurityFindings(findings);
              pushLog('build', findings.length ? 'warning' : 'success', 'Security scan refreshed', `${findings.length} finding(s)`);
            }}
            onExportProject={() => {
              if (activeProjectId) {
                void api.downloadProjectZip(activeProjectId).catch((err) => {
                  pushLog('errors', 'error', 'Export failed', (err as Error).message);
                });
              }
            }}
            onExportCompanion={() => {
              void api.downloadCompanionZip().catch((err) => {
                pushLog('errors', 'error', 'Companion export failed', (err as Error).message);
              });
            }}
            activeProject={activeProject}
            projects={projects}
            onSelectProject={(id) => {
              void handleSelectProject(id);
              setMobileLeftOpen(false);
            }}
            onRestartProject={(project) => {
              void openRestartModal(project);
              setMobileLeftOpen(false);
            }}
            onRenameProject={(project) => {
              setRenameTarget(project);
              setMobileLeftOpen(false);
            }}
            onDuplicateProject={(project) => {
              void handleDuplicateProject(project);
            }}
            onDeleteProject={(project) => {
              setDeleteTarget(project);
              setMobileLeftOpen(false);
            }}
            onReplaceInFile={(filePath, query, replacement) => {
              void handleReplaceInFile(filePath, query, replacement);
            }}
            testResults={testResults}
            readinessChecks={readinessChecks}
            readinessLoading={readinessLoading}
            onCheckReadiness={() => {
              void handleCheckReadiness();
            }}
            onNewProject={() => {
              setShowNewProject(true);
              setMobileLeftOpen(false);
            }}
            onProjectUpdated={(updated) => {
              setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
            }}
            onFilesGenerated={() => {
              if (activeProjectId) void refreshProjectData(activeProjectId);
            }}
            onCloudLog={(level, title, body) => pushLog('terminal', level, title, body)}
          />
        </div>

        {/* Left Resizer */}
        {workspaceMode === 'normal' && (
          <div
            className="hidden lg:block w-1 shrink-0 cursor-col-resize hover:bg-blue-500/40"
            onMouseDown={(e) => {
              dragRef.current = { type: 'left', startX: e.clientX, startY: e.clientY, startSize: leftWidth };
              document.body.style.cursor = 'col-resize';
            }}
          />
        )}

        {/* Center Editor + Preview + Bottom Panel */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Open File Tabs */}
          <div className="flex h-9 shrink-0 items-center justify-between border-b border-slate-200 bg-slate-50 dark:border-[#1E2736] dark:bg-[#0C1017]">
            <div className="flex h-full min-w-0 flex-1 items-center overflow-x-auto">
              {tabs.map((tab) => {
                const tabDirty = tab.content !== tab.savedContent;
                const isActive = tab.path === activeTabPath && !activeDiff;
                const shortName = tab.path.split('/').pop() || tab.path;
                return (
                  <div
                    key={tab.path}
                    className={`flex h-full items-center gap-1.5 border-r border-slate-200 px-3 text-xs dark:border-[#1E2736] ${
                      isActive
                        ? 'bg-white font-medium text-slate-900 dark:bg-[#0E1219] dark:text-white'
                        : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#141A24]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDiff(null);
                        setActiveTabPath(tab.path);
                      }}
                      className="flex items-center gap-1.5 font-mono text-[11px] whitespace-nowrap"
                    >
                      <span>{shortName}</span>
                      {tabDirty && <span className="text-amber-500">•</span>}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCloseTab(tab.path)}
                      aria-label={`Close ${shortName}`}
                      className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-800 dark:hover:bg-slate-700 dark:hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>

            {activeTab && !activeDiff && (
              <div className="mr-2 flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={handleCopyActiveFile}
                  title="Copy file code"
                  aria-label="Copy file code"
                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-[#182130] whitespace-nowrap"
                >
                  {copiedActive ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                  {copiedActive ? 'Copied' : 'Copy'}
                </button>
                {!activeTab.isCompanion && activeProjectId && (
                  <button
                    type="button"
                    onClick={() => {
                      void api.downloadProjectFile(activeProjectId, activeTab.path).catch((err) => {
                        pushLog('errors', 'error', 'Download failed', (err as Error).message);
                      });
                    }}
                    title="Download active file"
                    aria-label="Download active file"
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-[#182130] whitespace-nowrap"
                  >
                    <FileDown className="h-3 w-3" />
                    File
                  </button>
                )}
                {!activeTab.readOnly && (
                  <button
                    type="button"
                    onClick={handleSaveTab}
                    disabled={!isDirty || isStreamingCode}
                    className="inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-[#182130] whitespace-nowrap"
                  >
                    <Save className="h-3 w-3" />
                    Save
                  </button>
                )}
              </div>
            )}
          </div>

          <LiveBuildDashboard
            projectName={activeProject?.name || 'Workspace'}
            learning={learning}
            isStreaming={isStreamingCode}
            isPaused={isPaused}
            currentStreamingPath={currentStreamingPath}
            errorCount={learning.errorsDetected}
            testsCompleted={learning.testsCompleted}
            appUrl={
              activeProjectId &&
              (activeProject?.previewable ||
                learning.fileQueue.some((f) => f.path.toLowerCase() === 'index.html' && f.status === 'completed'))
                ? `/api/preview/${encodeURIComponent(activeProjectId)}`
                : null
            }
            onStartCoding={handleDashboardStart}
            onPause={handlePauseStream}
            onResume={handleResumeStream}
            onStop={handleStopStream}
            onRestartStage={handleRestartCurrentFile}
            onRestartProject={() => {
              if (activeProject) void openRestartModal(activeProject);
            }}
            onPrevFile={handlePrevQueueFile}
            onNextFile={handleNextQueueFile}
            onChangeSpeed={handleChangeSpeed}
            onChangeRunMode={handleChangeRunMode}
            onChangeExecutionMode={handleChangeExecutionMode}
          />

          {/* Center Viewport */}
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {activeDiff ? (
              <div className="flex-1 overflow-hidden">
                <DiffReviewPanel
                  change={activeDiff}
                  onDecision={handleDecideChange}
                  onClose={() => setActiveDiff(null)}
                />
              </div>
            ) : (
              <>
                {centerMode !== 'preview' && (
                  <div className="min-w-0 flex-1 overflow-hidden bg-white dark:bg-[#0E1219]">
                    {activeTab ? (
                      <CodeEditor
                        value={activeTab.content}
                        language={activeTab.language}
                        theme={settings.theme}
                        fontSize={settings.editorFontSize}
                        tabSize={settings.editorTabSize}
                        wordWrap={settings.editorWordWrap}
                        readOnly={activeTab.readOnly || (isStreamingCode && currentStreamingPath === activeTab.path)}
                        highlightLine={currentStreamingPath === activeTab.path ? streamingHighlightLine : null}
                        lineChangeStatus={currentStreamingPath === activeTab.path ? streamingChangeStatus : null}
                        onChange={(next) => {
                          setSaveMessage('Unsaved changes');
                          setTabs((prev) =>
                            prev.map((t) => (t.path === activeTab.path ? { ...t, content: next } : t))
                          );
                        }}
                        onSave={handleSaveTab}
                        onCursorChange={setCursorPos}
                      />
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center p-8 text-center">
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                          {activeProject?.name || 'JKcode AI'}
                        </h3>
                        <p className="mt-2 max-w-lg text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                          Describe what you want to build and JKcode AI will automatically analyze the requirements, plan the architecture and folders, write every file live in front of you, explain each file, and run checks.
                        </p>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            submitPrompt(heroPrompt);
                          }}
                          className="mt-5 w-full max-w-xl text-left"
                        >
                          <div className="mb-2 flex items-center gap-0.5 w-fit rounded-md bg-slate-100 p-0.5 text-[11px] dark:bg-[#171D28]">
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
                                onClick={() => setPromptMode(mId)}
                                className={`rounded px-2.5 py-1 font-medium whitespace-nowrap ${
                                  promptMode === mId
                                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#253044] dark:text-white'
                                    : 'text-slate-500'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                          <textarea
                            value={heroPrompt}
                            onChange={(e) => setHeroPrompt(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                submitPrompt(heroPrompt);
                              }
                            }}
                            rows={3}
                            placeholder={
                              promptMode === 'live_learn'
                                ? 'e.g. Build a responsive personal finance tracker with categories, charts, and localStorage...'
                                : promptMode === 'build'
                                ? 'Describe edits to stage for line-by-line diff review...'
                                : 'Ask a question about your project or code...'
                            }
                            className="w-full resize-none rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-[#242F42] dark:bg-[#141A24] dark:text-slate-100"
                          />
                          <div className="mt-2.5 flex items-center justify-between gap-3">
                            <span className="text-[11px] text-slate-400">
                              Enter to start · Shift+Enter newline
                            </span>
                            <button
                              type="submit"
                              disabled={!heroPrompt.trim() || isAiBusy || isStreamingCode}
                              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                            >
                              {isAiBusy || isStreamingCode ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Send className="h-3.5 w-3.5" />
                              )}
                              {promptMode === 'live_learn'
                                ? 'Analyze & Build Automatically'
                                : promptMode === 'build'
                                ? 'Run Agents'
                                : 'Ask AI'}
                            </button>
                          </div>
                        </form>
                      </div>
                    )}
                  </div>
                )}

                {(centerMode === 'preview' || workspaceMode === 'split') && !previewMinimized && (
                  <div className={`min-w-0 flex-1 overflow-hidden ${workspaceMode === 'split' ? 'border-l border-slate-200 dark:border-[#1E2736]' : ''}`}>
                    <LivePreviewPane
                      project={activeProject}
                      refreshToken={previewRefreshToken}
                      isMaximized={centerMode === 'preview' && workspaceMode !== 'split'}
                      isMinimized={false}
                      learning={learning}
                      onToggleMaximize={() => {
                        if (workspaceMode === 'split') {
                          setWorkspaceMode('normal');
                          setCenterMode('preview');
                        } else {
                          setCenterMode('code');
                          setForceRightTab('preview');
                          setRightActiveTab('preview');
                        }
                      }}
                      onToggleMinimize={() => {
                        setPreviewMinimized(true);
                        setCenterMode('code');
                        if (workspaceMode === 'split') setWorkspaceMode('normal');
                      }}
                      onInspectFile={(filePath) => {
                        if (activeProjectId) {
                          setCenterMode('code');
                          setPreviewMinimized(false);
                          setForceRightTab('preview');
                          setRightActiveTab('preview');
                          void openFile(activeProjectId, filePath);
                        }
                      }}
                      onRuntimeLog={(level, msg) =>
                        pushLog(level === 'error' ? 'errors' : 'terminal', level, 'Preview console', msg)
                      }
                      onSwitchToPreviewProject={() => handleSelectProject('taskflow-studio')}
                    />
                  </div>
                )}
              </>
            )}
          </div>

          {/* Single compact prompt bar when a file tab is open (never duplicates hero prompt) */}
          {activeTab && !activeDiff && centerMode !== 'preview' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitPrompt(heroPrompt);
              }}
              className="flex shrink-0 items-center gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2 dark:border-[#1E2736] dark:bg-[#0E131B]"
            >
              <div className="hidden sm:flex items-center gap-0.5 shrink-0 rounded-md bg-slate-200/70 p-0.5 text-[11px] dark:bg-[#171D28]">
                {(
                  [
                    ['live_learn', 'Auto Build'],
                    ['build', 'Diff'],
                    ['ask', 'Ask'],
                  ] as const
                ).map(([mId, label]) => (
                  <button
                    key={mId}
                    type="button"
                    onClick={() => setPromptMode(mId)}
                    className={`rounded px-2 py-0.5 font-medium whitespace-nowrap ${
                      promptMode === mId
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-[#253044] dark:text-white'
                        : 'text-slate-500'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={heroPrompt}
                onChange={(e) => setHeroPrompt(e.target.value)}
                placeholder={
                  promptMode === 'live_learn'
                    ? 'Describe a new app or feature — JKcode AI will analyze and write the code automatically...'
                    : promptMode === 'build'
                    ? 'Describe edits to stage for line-by-line diff review...'
                    : 'Ask about the active code without losing progress...'
                }
                className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-[#242F42] dark:bg-[#141A24] dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={!heroPrompt.trim() || isAiBusy || isStreamingCode}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
              >
                {isAiBusy || isStreamingCode ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                {promptMode === 'live_learn' ? 'Build' : promptMode === 'build' ? 'Run' : 'Ask'}
              </button>
            </form>
          )}

          {previewMinimized && (
            <div className="shrink-0">
              <LivePreviewPane
                project={activeProject}
                refreshToken={previewRefreshToken}
                isMinimized={true}
                onToggleMinimize={() => {
                  setPreviewMinimized(false);
                  setForceRightTab('preview');
                  setRightActiveTab('preview');
                }}
                onRuntimeLog={(level, msg) =>
                  pushLog(level === 'error' ? 'errors' : 'terminal', level, 'Preview console', msg)
                }
                onSwitchToPreviewProject={() => handleSelectProject('taskflow-studio')}
              />
            </div>
          )}

          {/* Bottom Panel Resizer */}
          {workspaceMode === 'normal' && !bottomCollapsed && (
            <div
              className="h-1 shrink-0 cursor-row-resize hover:bg-blue-500/40"
              onMouseDown={(e) => {
                dragRef.current = { type: 'bottom', startX: e.clientX, startY: e.clientY, startSize: bottomHeight };
                document.body.style.cursor = 'row-resize';
              }}
            />
          )}

          {/* Bottom Panel */}
          {workspaceMode === 'normal' && (
          <div className="shrink-0" style={{ height: bottomCollapsed ? 36 : bottomHeight }}>
            <BottomPanel
              activeTab={bottomTab}
              collapsed={bottomCollapsed}
              entries={terminalEntries}
              testResults={testResults}
              auditLogs={auditLogs}
              runningCheck={runningCheck}
              onTabChange={setBottomTab}
              onToggleCollapse={() => setBottomCollapsed((c) => !c)}
              onClearEntries={() => setTerminalEntries([])}
              onRunCheck={handleRunCheck}
            />
          </div>
          )}
        </main>

        {/* Right Resizer */}
        {workspaceMode === 'normal' && !(previewMinimized && rightActiveTab === 'preview') && (
          <div
            className="hidden xl:block w-1 shrink-0 cursor-col-resize hover:bg-blue-500/40"
            onMouseDown={(e) => {
              dragRef.current = { type: 'right', startX: e.clientX, startY: e.clientY, startSize: rightWidth };
              document.body.style.cursor = 'col-resize';
            }}
          />
        )}

        {/* Right Live App Preview & Learning Tools Sidebar */}
        <div
          className={`${
            workspaceMode !== 'normal'
              ? 'hidden'
              : mobileRightOpen
              ? 'fixed inset-y-12 right-0 z-40 block shadow-xl'
              : previewMinimized && rightActiveTab === 'preview'
              ? 'hidden'
              : 'hidden xl:static xl:block xl:shadow-none'
          } h-full shrink-0`}
          style={{ width: rightWidth }}
        >
          <RightAssistantPanel
            project={activeProject}
            refreshToken={previewRefreshToken}
            previewMaximized={centerMode === 'preview'}
            session={session}
            learning={learning}
            activeFilePath={activeTab?.path || null}
            isBusy={isAiBusy}
            streamingText={streamingText}
            aiConfigured={serverConfig?.aiConfigured ?? true}
            lastErrorText={lastErrorText}
            forceTab={forceRightTab}
            onForceTabConsumed={() => setForceRightTab(null)}
            onTabChange={(nextTab) => {
              setRightActiveTab(nextTab);
              if (nextTab === 'preview') setPreviewMinimized(false);
            }}
            onToggleMaximizePreview={() => {
              setPreviewMinimized(false);
              setCenterMode((m) => (m === 'preview' ? 'code' : 'preview'));
            }}
            onMinimizePreview={() => {
              setPreviewMinimized(true);
              setRightActiveTab('preview');
              if (centerMode === 'preview') setCenterMode('code');
            }}
            onInspectFile={(filePath) => {
              if (activeProjectId) {
                setCenterMode('code');
                setPreviewMinimized(false);
                void openFile(activeProjectId, filePath);
              }
            }}
            onRuntimeLog={(level, msg) =>
              pushLog(level === 'error' ? 'errors' : 'terminal', level, 'Preview console', msg)
            }
            onSwitchToPreviewProject={() => handleSelectProject('taskflow-studio')}
            onSelectDiff={setActiveDiff}
            onDecideChange={handleDecideChange}
            onRunCommand={handleRunCheck}
            onRepairLastError={handleRepairLastError}
            onChangeDifficulty={handleChangeDifficulty}
            onExplainActiveFile={() => {
              if (activeTab && activeProjectId) {
                setForceRightTab('learn');
                void handleExplainFile(activeProjectId, activeTab.path, activeTab.content);
              }
            }}
            onMarkFile={handleMarkFile}
            onGenerateQuiz={handleGenerateQuiz}
            onAnswerQuiz={handleAnswerQuiz}
            onGenerateSummary={handleGenerateSummary}
          />
        </div>
      </div>

      {/* Subtle Grounded Footer Bar (real editor facts only) */}
      <footer className="flex h-6 shrink-0 items-center justify-between border-t border-slate-200 bg-slate-50 px-3 text-[11px] text-slate-500 dark:border-[#1E2736] dark:bg-[#0B0E14] dark:text-slate-400">
        <div className="flex items-center gap-3">
          <span>{activeProject ? `${activeProject.fileCount} files` : 'No workspace'}</span>
          {activeTab && (
            <>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{activeTab.language}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Ln {cursorPos.line}, Col {cursorPos.col}
              </span>
            </>
          )}
        </div>
        <div className="flex items-center gap-3">
          <span>{activeTab?.readOnly ? 'Read-only companion view' : isDirty ? 'Unsaved changes' : saveMessage}</span>
          <span aria-hidden="true">·</span>
          <span>{settings.aiModel === 'gemini-helium' ? 'Gemini Helium' : 'Gemini Flash Lite'}</span>
        </div>
      </footer>

      <NewProjectModal
        open={showNewProject}
        onClose={() => setShowNewProject(false)}
        onCreate={handleCreateProject}
      />

      <SettingsModal
        open={showSettings}
        settings={settings}
        serverConfig={serverConfig}
        health={healthInfo}
        onClose={() => setShowSettings(false)}
        onChange={setSettings}
      />

      <RestartProjectModal
        key={restartTarget ? `${restartTarget.id}-${restartTargetHasPlan ? 'plan' : 'empty'}` : 'none'}
        project={restartTarget}
        hasPlanQueue={restartTargetHasPlan}
        onClose={() => setRestartTarget(null)}
        onConfirm={(project, mode, clearFiles) => {
          void handleConfirmRestartProject(project, mode, clearFiles);
        }}
      />

      <RenameProjectModal
        key={renameTarget ? `rename-${renameTarget.id}` : 'rename-none'}
        project={renameTarget}
        onClose={() => setRenameTarget(null)}
        onConfirm={(project, name, description) => {
          void handleConfirmRenameProject(project, name, description);
        }}
      />

      <DeleteProjectModal
        project={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={(project) => {
          void handleConfirmDeleteProject(project);
        }}
      />

      <AccountModal
        open={showAccountModal}
        user={currentUser}
        onClose={() => setShowAccountModal(false)}
        onOpenCloudflare={() => {
          setWorkspaceMode('normal');
          setLeftView('cloudflare');
          setMobileLeftOpen(true);
        }}
        onOpenCloudDb={() => {
          setWorkspaceMode('normal');
          setLeftView('cloud');
          setMobileLeftOpen(true);
        }}
        onLog={(level, title, body) => pushLog('terminal', level, title, body)}
      />
    </div>
  );
}
