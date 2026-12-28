import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Columns2,
  Download,
  Eye,
  FolderTree,
  GitBranch,
  History,
  Moon,
  Package,
  PanelLeft,
  PanelRight,
  Plus,
  Save,
  Search,
  Settings as SettingsIcon,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { api } from './lib/api';
import { BottomPanel, type BottomTab } from './components/BottomPanel';
import { CodeEditor } from './components/CodeEditor';
import { DiffReviewPanel } from './components/DiffReviewPanel';
import { LeftSidebar, type LeftSidebarView } from './components/LeftSidebar';
import { LivePreviewPane } from './components/LivePreviewPane';
import { NewProjectModal, SettingsModal } from './components/Modals';
import { RightAssistantPanel } from './components/RightAssistantPanel';
import type {
  AppSettings,
  AuditLogEntry,
  BackupSnapshot,
  CompanionFile,
  DevelopmentSessionState,
  FileNode,
  GitStatusInfo,
  PendingFileChange,
  ProjectSummary,
  SearchMatch,
  SecurityFinding,
  ServerConfigInfo,
  SupportedLanguage,
  TerminalEntry,
  TestCheckResult,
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
  aiModel: 'gemini-helium',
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
  const [rightWidth, setRightWidth] = useState(360);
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

  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [saveMessage, setSaveMessage] = useState('Saved');
  const [previewRefreshToken, setPreviewRefreshToken] = useState(0);
  const [isAiBusy, setIsAiBusy] = useState(false);
  const [runningCheck, setRunningCheck] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [lastErrorText, setLastErrorText] = useState('');

  const [showNewProject, setShowNewProject] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [mobileRightOpen, setMobileRightOpen] = useState(false);

  const dragRef = useRef<{ type: 'left' | 'right' | 'bottom'; startX: number; startY: number; startSize: number } | null>(null);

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
        setRightWidth(Math.min(540, Math.max(280, drag.startSize - (e.clientX - drag.startX))));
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

  const refreshProjectData = useCallback(async (projectId: string) => {
    const [treeRes, sessionRes, gitRes, backupRes, secRes, auditRes] = await Promise.allSettled([
      api.getTree(projectId),
      api.getSession(projectId),
      api.getGit(projectId),
      api.getBackups(projectId),
      api.getSecurity(projectId),
      api.getAudit(projectId),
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
  }, []);

  const openFile = useCallback(
    async (projectId: string, relPath: string) => {
      setActiveDiff(null);
      if (centerMode === 'preview') setCenterMode('split');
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

  // Initial load: config, projects, companion files
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [cfg, projRes, compRes] = await Promise.all([
          api.getConfig(),
          api.listProjects(),
          api.getCompanionFiles(),
        ]);
        if (cancelled) return;
        setServerConfig(cfg);
        setProjects(projRes.projects);
        setCompanionFiles(compRes.files);
        if (projRes.projects.length > 0) {
          const initial = projRes.projects[0];
          setActiveProjectId(initial.id);
          await refreshProjectData(initial.id);
          if (initial.entryFile) {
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
          }
          pushLog(
            'terminal',
            'info',
            'Workspace ready',
            `Loaded ${initial.name} (${initial.fileCount} files). Run Syntax Check, Security Scan, or open Desktop & Sublime to download the Phase 1 bundle.`
          );
        }
      } catch (err) {
        pushLog('errors', 'error', 'Initialization error', (err as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pushLog, refreshProjectData]);

  // Switch active project
  const handleSelectProject = async (projectId: string) => {
    if (projectId === activeProjectId) return;
    setActiveProjectId(projectId);
    setTabs([]);
    setActiveTabPath(null);
    setActiveDiff(null);
    setSearchQuery('');
    setSearchMatches([]);
    setLastErrorText('');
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
    if (target?.previewable) {
      setCenterMode('split');
    } else {
      setCenterMode('code');
    }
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
      setCenterMode(project.previewable ? 'split' : 'code');
      pushLog('terminal', 'success', 'Project created', `Created ${project.name}`);
    } catch (err) {
      pushLog('errors', 'error', 'Create project failed', (err as Error).message);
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
    } catch (err) {
      pushLog('errors', 'error', 'AI chat error', (err as Error).message);
    } finally {
      setStreamingText('');
      setIsAiBusy(false);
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
      <header className="flex h-12 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 dark:border-[#1E2736] dark:bg-[#0E131B]">
        <div className="flex min-w-0 items-center gap-4">
          <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
            AutoCoder Pro AI
          </span>
          <span className="hidden h-4 w-px bg-slate-200 sm:block dark:bg-[#232D3F]" aria-hidden="true" />
          <select
            aria-label="Active project"
            value={activeProjectId}
            onChange={(e) => handleSelectProject(e.target.value)}
            className="max-w-[260px] truncate rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 outline-none focus:border-blue-500 dark:border-[#242F42] dark:bg-[#151C27] dark:text-slate-100"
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
            className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#171F2C] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            New Project
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden md:flex items-center rounded-md bg-slate-100 p-0.5 dark:bg-[#151C27]">
            {(
              [
                ['code', 'Editor', null],
                ['split', 'Split', Columns2],
                ['preview', 'Preview', Eye],
              ] as const
            ).map(([modeId, label, Icon]) => (
              <button
                key={modeId}
                type="button"
                onClick={() => {
                  setActiveDiff(null);
                  setCenterMode(modeId);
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

          <a
            href={activeProjectId ? `/api/projects/${encodeURIComponent(activeProjectId)}/export` : '#'}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#2A3548] dark:text-slate-200 dark:hover:bg-[#182130] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export ZIP
          </a>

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
            onClick={() => setMobileRightOpen((v) => !v)}
            title="Toggle AI Assistant"
            aria-label="Toggle AI Assistant"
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
            onClick={() => setShowSettings(true)}
            title="IDE settings"
            aria-label="IDE settings"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#182130] dark:hover:text-white"
          >
            <SettingsIcon className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main 3-column Resizable IDE Shell */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Activity Rail */}
        <nav
          aria-label="Sidebar sections"
          className="flex w-12 shrink-0 flex-col items-center gap-1 border-r border-slate-200 bg-slate-50 py-2 dark:border-[#1E2736] dark:bg-[#0B0E14]"
        >
          {(
            [
              ['explorer', FolderTree, 'Explorer'],
              ['search', Search, 'Search'],
              ['git', GitBranch, 'Source Control'],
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

        {/* Left Sidebar (Desktop pinned + mobile drawer overlay) */}
        <div
          className={`${
            mobileLeftOpen ? 'fixed inset-y-12 left-12 z-40 block shadow-xl' : 'hidden'
          } lg:static lg:block lg:shadow-none h-full shrink-0`}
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
              if (activeProjectId) window.location.assign(`/api/projects/${encodeURIComponent(activeProjectId)}/export`);
            }}
            onExportCompanion={() => {
              window.location.assign('/api/companion/export');
            }}
          />
        </div>

        {/* Left Resizer */}
        <div
          className="hidden lg:block w-1 shrink-0 cursor-col-resize hover:bg-blue-500/40"
          onMouseDown={(e) => {
            dragRef.current = { type: 'left', startX: e.clientX, startY: e.clientY, startSize: leftWidth };
            document.body.style.cursor = 'col-resize';
          }}
        />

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

            {activeTab && !activeTab.readOnly && !activeDiff && (
              <button
                type="button"
                onClick={handleSaveTab}
                disabled={!isDirty}
                className="mr-2 inline-flex shrink-0 items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-[#182130] whitespace-nowrap"
              >
                <Save className="h-3 w-3" />
                Save
              </button>
            )}
          </div>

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
                        readOnly={activeTab.readOnly}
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
                        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                          {activeProject?.name || 'AutoCoder Pro AI'}
                        </h3>
                        <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-500">
                          Select a file from the Explorer to edit, open Desktop &amp; Sublime to inspect or download the Phase 1 PySide6 + FastAPI bundle, or describe a build goal in the AI panel.
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {centerMode === 'split' && (
                  <div className="w-px shrink-0 bg-slate-200 dark:bg-[#1E2736]" />
                )}

                {(centerMode === 'split' || centerMode === 'preview') && (
                  <div className="min-w-0 flex-1 overflow-hidden">
                    <LivePreviewPane
                      project={activeProject}
                      refreshToken={previewRefreshToken}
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

          {/* Bottom Panel Resizer */}
          {!bottomCollapsed && (
            <div
              className="h-1 shrink-0 cursor-row-resize hover:bg-blue-500/40"
              onMouseDown={(e) => {
                dragRef.current = { type: 'bottom', startX: e.clientX, startY: e.clientY, startSize: bottomHeight };
                document.body.style.cursor = 'row-resize';
              }}
            />
          )}

          {/* Bottom Panel */}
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
        </main>

        {/* Right Resizer */}
        <div
          className="hidden xl:block w-1 shrink-0 cursor-col-resize hover:bg-blue-500/40"
          onMouseDown={(e) => {
            dragRef.current = { type: 'right', startX: e.clientX, startY: e.clientY, startSize: rightWidth };
            document.body.style.cursor = 'col-resize';
          }}
        />

        {/* Right AI Autonomous Assistant Sidebar (Desktop pinned + mobile drawer overlay) */}
        <div
          className={`${
            mobileRightOpen ? 'fixed inset-y-12 right-0 z-40 block shadow-xl' : 'hidden'
          } xl:static xl:block xl:shadow-none h-full shrink-0`}
          style={{ width: rightWidth }}
        >
          <RightAssistantPanel
            session={session}
            activeFilePath={activeTab?.path || null}
            isBusy={isAiBusy}
            streamingText={streamingText}
            aiConfigured={serverConfig?.aiConfigured ?? true}
            lastErrorText={lastErrorText}
            onRunAutonomousBuild={handleRunAutonomousBuild}
            onSendChat={handleSendChat}
            onSelectDiff={setActiveDiff}
            onDecideChange={handleDecideChange}
            onRunCommand={handleRunCheck}
            onRepairLastError={handleRepairLastError}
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
        onClose={() => setShowSettings(false)}
        onChange={setSettings}
      />
    </div>
  );
}
