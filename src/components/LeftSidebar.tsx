import { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FilePlus,
  Folder,
  FolderOpen,
  FolderPlus,
  GitBranch,
  History,
  LayoutGrid,
  Loader2,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import { CloudBackupPanel } from './CloudBackupPanel';
import { CloudflarePanel } from './CloudflarePanel';
import type {
  BackupSnapshot,
  CompanionFile,
  FileNode,
  GitStatusInfo,
  LearningTrackerState,
  ProjectSummary,
  SearchMatch,
  SecurityFinding,
  TestCheckResult,
} from '../types/ide';

export interface ReadinessCheckItem {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export type LeftSidebarView = 'explorer' | 'projects' | 'stages' | 'search' | 'git' | 'cloud' | 'cloudflare' | 'history' | 'companion' | 'security';

interface LeftSidebarProps {
  activeView: LeftSidebarView;
  projectId: string;
  projectName: string;
  projects: ProjectSummary[];
  tree: FileNode[];
  activeFilePath: string | null;
  searchQuery: string;
  searchMatches: SearchMatch[];
  gitStatus: GitStatusInfo | null;
  backups: BackupSnapshot[];
  companionFiles: CompanionFile[];
  securityFindings: SecurityFinding[];
  learning: LearningTrackerState;
  onSelectQueueFile: (index: number) => void;
  onOpenFile: (path: string) => void;
  onCreateFile: (path: string) => void;
  onCreateFolder: (path: string) => void;
  onRenameEntry: (from: string, to: string) => void;
  onDeleteEntry: (path: string) => void;
  onSearchChange: (q: string) => void;
  onGitInit: () => void;
  onGitCommit: (message: string) => void;
  onGitSetRemote: (remoteUrl: string) => void;
  onGitRefresh: () => void;
  onRestoreBackup: (backupId: string) => void;
  onOpenCompanionFile: (file: CompanionFile) => void;
  onSyncCompanion: () => void;
  onRefreshSecurity: () => void;
  onExportProject: () => void;
  onExportCompanion: () => void;
  onSelectProject: (projectId: string) => void;
  onRestartProject: (project: ProjectSummary) => void;
  onRenameProject: (project: ProjectSummary) => void;
  onDuplicateProject: (project: ProjectSummary) => void;
  onDeleteProject: (project: ProjectSummary) => void;
  onReplaceInFile: (filePath: string, query: string, replacement: string) => void;
  testResults: TestCheckResult[];
  readinessChecks: ReadinessCheckItem[] | null;
  readinessLoading: boolean;
  onCheckReadiness: () => void;
  onNewProject: () => void;
  onProjectUpdated: (project: ProjectSummary) => void;
  onFilesGenerated: () => void;
  activeProject?: ProjectSummary;
  onCloudLog: (level: 'info' | 'success' | 'warning' | 'error', title: string, body: string) => void;
}

export function LeftSidebar(props: LeftSidebarProps) {
  const { activeView } = props;
  const [expandedDirs, setExpandedDirs] = useState<Set<string>>(
    () => new Set(['backend', 'desktop', 'sublime_plugin', 'tests', 'packaging'])
  );
  const [creatingMode, setCreatingMode] = useState<'file' | 'folder' | null>(null);
  const [newPath, setNewPath] = useState('');
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [commitMsg, setCommitMsg] = useState('');
  const [remoteUrlInput, setRemoteUrlInput] = useState('');
  const [replaceValue, setReplaceValue] = useState('');

  const toggleDir = (dirPath: string) => {
    setExpandedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(dirPath)) next.delete(dirPath);
      else next.add(dirPath);
      return next;
    });
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPath.trim();
    if (!trimmed) return;
    if (creatingMode === 'file') props.onCreateFile(trimmed);
    if (creatingMode === 'folder') props.onCreateFolder(trimmed);
    setNewPath('');
    setCreatingMode(null);
  };

  const renderTree = (nodes: FileNode[], depth = 0) =>
    nodes.map((node) => {
      const isDir = node.type === 'directory';
      const isOpen = expandedDirs.has(node.path);
      const isSelected = props.activeFilePath === node.path;

      return (
        <div key={node.path}>
          <div
            className={`group flex items-center gap-1.5 px-2 py-1 text-xs transition-colors ${
              isSelected
                ? 'bg-blue-600/12 text-blue-700 dark:bg-blue-500/18 dark:text-blue-200'
                : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#171D28]'
            }`}
            style={{ paddingLeft: `${8 + depth * 12}px` }}
          >
            {renamingPath === node.path ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const next = renameValue.trim();
                  if (next && next !== node.path) props.onRenameEntry(node.path, next);
                  setRenamingPath(null);
                }}
                className="flex min-w-0 flex-1 items-center gap-1"
              >
                <input
                  type="text"
                  autoFocus
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onKeyDown={(e) => e.key === 'Escape' && setRenamingPath(null)}
                  onBlur={() => setRenamingPath(null)}
                  className="w-full rounded border border-blue-500 bg-white px-1 py-0.5 font-mono text-[11px] text-slate-900 outline-none dark:bg-[#171D28] dark:text-slate-100"
                />
              </form>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => (isDir ? toggleDir(node.path) : props.onOpenFile(node.path))}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                >
                  {isDir ? (
                    <>
                      {isOpen ? (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      )}
                      {isOpen ? (
                        <FolderOpen className="h-3.5 w-3.5 shrink-0 text-blue-500/80" />
                      ) : (
                        <Folder className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      )}
                    </>
                  ) : (
                    <>
                      <span className="w-3.5 shrink-0" />
                      <FileCode2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    </>
                  )}
                  <span className="truncate font-mono text-[12px]">{node.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRenamingPath(node.path);
                    setRenameValue(node.path);
                  }}
                  title={`Rename ${node.name}`}
                  aria-label={`Rename ${node.name}`}
                  className="hidden rounded p-0.5 text-slate-400 hover:text-blue-500 group-hover:inline-flex"
                >
                  <Pencil className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => props.onDeleteEntry(node.path)}
                  title={`Delete ${node.name}`}
                  aria-label={`Delete ${node.name}`}
                  className="hidden rounded p-0.5 text-slate-400 hover:text-rose-500 group-hover:inline-flex"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </>
            )}
          </div>
          {isDir && isOpen && node.children && <div>{renderTree(node.children, depth + 1)}</div>}
        </div>
      );
    });

  return (
    <aside className="flex h-full flex-col border-r border-slate-200 bg-slate-50/70 dark:border-[#1E2736] dark:bg-[#0F141C]">
      <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2.5 dark:border-[#1E2736]">
        <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          {activeView === 'explorer' && 'Explorer'}
          {activeView === 'projects' && 'My Apps & Projects'}
          {activeView === 'stages' && 'Development Stages'}
          {activeView === 'search' && 'Search'}
          {activeView === 'git' && 'Source Control & GitHub'}
          {activeView === 'cloud' && 'Cloud Database'}
          {activeView === 'cloudflare' && 'Cloudflare Hosting'}
          {activeView === 'history' && 'Backup History'}
          {activeView === 'companion' && 'Desktop & Sublime'}
          {activeView === 'security' && 'Security Audit'}
        </h2>
        {activeView === 'projects' && (
          <button
            type="button"
            onClick={props.onNewProject}
            title="New project"
            aria-label="New project"
            className="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        )}
        {activeView === 'explorer' && (
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setCreatingMode('file')}
              title="New file"
              aria-label="New file"
              className="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <FilePlus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setCreatingMode('folder')}
              title="New folder"
              aria-label="New folder"
              className="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <FolderPlus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={props.onExportProject}
              title="Download project ZIP"
              aria-label="Download project ZIP"
              className="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        {activeView === 'git' && (
          <button
            type="button"
            onClick={props.onGitRefresh}
            title="Refresh Git status"
            aria-label="Refresh Git status"
            className="rounded p-1 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        )}
        {activeView === 'security' && (
          <button
            type="button"
            onClick={props.onRefreshSecurity}
            title="Re-run security scan"
            aria-label="Re-run security scan"
            className="rounded p-1 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-auto">
        {activeView === 'explorer' && (
          <div className="py-1.5">
            <div className="px-3 pb-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
              {props.projectName}
            </div>
            {creatingMode && (
              <form onSubmit={handleCreateSubmit} className="px-2 pb-2">
                <input
                  type="text"
                  autoFocus
                  value={newPath}
                  onChange={(e) => setNewPath(e.target.value)}
                  onKeyDown={(e) => e.key === 'Escape' && setCreatingMode(null)}
                  placeholder={creatingMode === 'file' ? 'path/to/file.py' : 'path/to/folder'}
                  className="w-full rounded-md border border-blue-500 bg-white px-2 py-1 font-mono text-xs text-slate-900 outline-none dark:bg-[#171D28] dark:text-slate-100"
                />
              </form>
            )}
            {props.tree.length === 0 ? (
              <div className="px-3 py-6 text-xs text-slate-500">No files in this workspace yet.</div>
            ) : (
              renderTree(props.tree)
            )}
          </div>
        )}

        {activeView === 'projects' && (
          <div className="p-3 space-y-3">
            <button
              type="button"
              onClick={props.onNewProject}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" />
              New App / Project
            </button>

            {props.projects.length === 0 ? (
              <div className="flex flex-col items-start gap-2 text-xs text-slate-500">
                <LayoutGrid className="h-4 w-4 text-slate-400" />
                <span>No saved apps or projects yet. Create one to get started.</span>
              </div>
            ) : (
              <div className="space-y-2">
                {props.projects.map((p) => {
                  const isActive = p.id === props.projectId;
                  return (
                    <div
                      key={p.id}
                      className={`rounded-md border p-2.5 transition-colors ${
                        isActive
                          ? 'border-blue-500/60 bg-blue-50/70 dark:border-blue-500/50 dark:bg-blue-950/30'
                          : 'border-slate-200 bg-white hover:border-slate-300 dark:border-[#1E2736] dark:bg-[#131924] dark:hover:border-[#2C3A52]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => props.onSelectProject(p.id)}
                        className="block w-full text-left"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {p.name}
                          </span>
                          {isActive && (
                            <span className="shrink-0 text-[10px] font-medium text-blue-600 dark:text-blue-400">
                              Open
                            </span>
                          )}
                        </div>
                        {p.description && (
                          <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-600 dark:text-slate-400">
                            {p.description}
                          </p>
                        )}
                        <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                          <span className="truncate">{p.stack}</span>
                          <span className="shrink-0 font-mono tabular-nums">
                            {p.fileCount} files
                          </span>
                        </div>
                      </button>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-1.5 dark:border-[#1E2736]">
                        <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                          {new Date(p.updatedAt).toLocaleDateString()}
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => props.onRenameProject(p)}
                            title={`Rename ${p.name}`}
                            aria-label={`Rename ${p.name}`}
                            className="inline-flex items-center gap-0.5 text-[10px] font-medium text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400 whitespace-nowrap"
                          >
                            <Pencil className="h-3 w-3" />
                            Rename
                          </button>
                          <button
                            type="button"
                            onClick={() => props.onDuplicateProject(p)}
                            title={`Duplicate ${p.name}`}
                            aria-label={`Duplicate ${p.name}`}
                            className="inline-flex items-center gap-0.5 text-[10px] font-medium text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400 whitespace-nowrap"
                          >
                            <Copy className="h-3 w-3" />
                            Copy
                          </button>
                          <button
                            type="button"
                            onClick={() => props.onRestartProject(p)}
                            title={`Restart ${p.name}`}
                            className="inline-flex items-center gap-0.5 text-[10px] font-medium text-amber-600 hover:underline dark:text-amber-400 whitespace-nowrap"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Restart
                          </button>
                          {p.previewable && (
                            <a
                              href={`/api/preview/${encodeURIComponent(p.id)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 text-[10px] font-medium text-emerald-600 hover:underline dark:text-emerald-400 whitespace-nowrap"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Open
                            </a>
                          )}
                          <a
                            href={`/api/projects/${encodeURIComponent(p.id)}/export`}
                            className="inline-flex items-center gap-0.5 text-[10px] font-medium text-slate-600 hover:text-slate-900 hover:underline dark:text-slate-300 dark:hover:text-white whitespace-nowrap"
                          >
                            <Download className="h-3 w-3" />
                            ZIP
                          </a>
                          <button
                            type="button"
                            onClick={() => props.onDeleteProject(p)}
                            title={`Delete ${p.name}`}
                            aria-label={`Delete ${p.name}`}
                            className="inline-flex items-center gap-0.5 text-[10px] font-medium text-rose-600 hover:underline dark:text-rose-400 whitespace-nowrap"
                          >
                            <Trash2 className="h-3 w-3" />
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeView === 'stages' && (() => {
          const totalQueue = props.learning.fileQueue.length;
          const completedQueue = props.learning.fileQueue.filter((f) => f.status === 'completed').length;
          const streamingQueue = props.learning.fileQueue.some((f) => f.status === 'streaming');
          const explanationCount = Object.keys(props.learning.explanations || {}).length;
          const highFindings = props.securityFindings.filter((f) => f.severity === 'high').length;
          const hasFiles = (props.activeProject?.fileCount ?? 0) > 0;
          const hasTests = props.testResults.length > 0;
          const hasFailedTests = props.testResults.some((t) => t.status === 'failed');
          const isLinkedDeploy = Boolean(props.activeProject?.cloudflareProject || props.gitStatus?.remoteUrl);

          const phases: Array<{ num: number; title: string; status: 'done' | 'active' | 'warn' | 'pending'; note: string }> = [
            {
              num: 1,
              title: 'Project Analysis',
              status: props.learning.goalPrompt || hasFiles ? 'done' : 'pending',
              note: props.learning.goalPrompt ? 'Requirements captured' : hasFiles ? 'Existing workspace loaded' : 'Waiting for prompt',
            },
            {
              num: 2,
              title: 'Architecture Design',
              status: props.learning.architectureSummary || props.learning.stages.length > 0 ? 'done' : hasFiles ? 'active' : 'pending',
              note: props.learning.stages.length > 0 ? `${props.learning.stages.length} sub-stages planned` : 'No blueprint generated yet',
            },
            {
              num: 3,
              title: 'Project Initialization',
              status: hasFiles ? 'done' : 'pending',
              note: hasFiles ? `${props.activeProject?.fileCount || 0} files on disk` : 'Empty workspace',
            },
            {
              num: 4,
              title: 'Live Code Generation',
              status: streamingQueue ? 'active' : totalQueue > 0 && completedQueue === totalQueue ? 'done' : completedQueue > 0 ? 'active' : 'pending',
              note: totalQueue > 0 ? `${completedQueue}/${totalQueue} queued files written` : 'Ready for Auto Build',
            },
            {
              num: 5,
              title: 'Code Explanation & Learning',
              status: explanationCount > 0 ? 'done' : props.learning.learnModeEnabled ? 'active' : 'pending',
              note: explanationCount > 0 ? `${explanationCount} file(s) explained` : props.learning.learnModeEnabled ? 'Learn Mode enabled' : 'Paused',
            },
            {
              num: 6,
              title: 'Testing & Debugging',
              status: hasFailedTests ? 'warn' : hasTests ? 'done' : 'pending',
              note: hasTests ? `${props.testResults.length} check(s) run` : 'Run checks in bottom panel',
            },
            {
              num: 7,
              title: 'Security & Quality Review',
              status: highFindings > 0 ? 'warn' : hasFiles ? 'done' : 'pending',
              note: highFindings > 0 ? `${highFindings} high-severity finding(s)` : `${props.securityFindings.length} finding(s)`,
            },
            {
              num: 8,
              title: 'Deployment & Delivery',
              status: isLinkedDeploy ? 'done' : hasFiles ? 'active' : 'pending',
              note: props.activeProject?.cloudflareProject
                ? `Cloudflare: ${props.activeProject.cloudflareProject}`
                : props.gitStatus?.remoteUrl
                ? 'GitHub remote linked'
                : 'ZIP export ready',
            },
          ];

          return (
            <div className="p-3 space-y-4">
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  8-Phase Development Pipeline
                </div>
                <div className="space-y-1">
                  {phases.map((ph) => (
                    <div
                      key={ph.num}
                      className="flex items-start gap-2 rounded-md border border-slate-200/70 bg-white/70 px-2 py-1.5 dark:border-[#1E2736] dark:bg-[#131924]"
                    >
                      {ph.status === 'done' ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      ) : ph.status === 'warn' ? (
                        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                      ) : ph.status === 'active' ? (
                        <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-500" />
                      ) : (
                        <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                          {ph.num}. {ph.title}
                        </div>
                        <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">{ph.note}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-[#1E2736]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                    Deployment Readiness
                  </span>
                  <button
                    type="button"
                    disabled={props.readinessLoading}
                    onClick={props.onCheckReadiness}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-[#283448] dark:bg-[#171E2B] dark:text-slate-200"
                  >
                    <RefreshCw className={`h-2.5 w-2.5 ${props.readinessLoading ? 'animate-spin' : ''}`} />
                    Check
                  </button>
                </div>
                {props.readinessChecks && (
                  <div className="space-y-1">
                    {props.readinessChecks.map((ck) => (
                      <div
                        key={ck.id}
                        className="flex items-start gap-1.5 text-[10px] text-slate-600 dark:text-slate-300"
                      >
                        {ck.passed ? (
                          <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-500" />
                        ) : (
                          <XCircle className="mt-0.5 h-3 w-3 shrink-0 text-amber-500" />
                        )}
                        <div className="min-w-0">
                          <span className="font-medium text-slate-800 dark:text-slate-100">{ck.label}:</span>{' '}
                          <span>{ck.detail}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {props.learning.selectedStack.length > 0 && (
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  Stack:{' '}
                  <span className="text-slate-900 dark:text-slate-200">
                    {props.learning.selectedStack.join(' · ')}
                  </span>
                </div>
              )}

              {props.learning.stages.length > 0 && (
                <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-[#1E2736]">
                  <div className="text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                    Active Build Blueprint
                  </div>
                  {props.learning.stages.map((st) => (
                    <div key={st.id} className="border-b border-slate-200 pb-2 dark:border-[#1E2736]">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {st.order}. {st.title}
                        </span>
                        <span className="text-[10px] capitalize text-slate-500">
                          {st.status.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                        {st.description}
                      </p>
                      {st.rationale && (
                        <p className="mt-0.5 text-[10px] text-slate-500">{st.rationale}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {props.learning.fileQueue.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    File Queue ({completedQueue}/{totalQueue})
                  </div>
                  {props.learning.fileQueue.map((item, idx) => (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => props.onSelectQueueFile(idx)}
                      className={`block w-full rounded-md px-2 py-1.5 text-left transition-colors ${
                        idx === props.learning.currentFileIndex
                          ? 'bg-blue-600/12 text-blue-700 dark:bg-blue-500/20 dark:text-blue-200'
                          : 'hover:bg-slate-200/70 dark:hover:bg-[#171D28]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                        <span className="truncate">{item.path}</span>
                        <span className="shrink-0 text-[10px] capitalize text-slate-500">{item.status}</span>
                      </div>
                      <div className="truncate text-[10px] text-slate-500">{item.purpose}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        {activeView === 'search' && (
          <div className="p-3 space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={props.searchQuery}
                onChange={(e) => props.onSearchChange(e.target.value)}
                placeholder="Search across files..."
                className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-2 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
              />
            </div>
            <input
              type="text"
              value={replaceValue}
              onChange={(e) => setReplaceValue(e.target.value)}
              placeholder="Replace with..."
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
            />
            <div className="mt-2 space-y-1">
              {props.searchQuery.trim() && props.searchMatches.length === 0 && (
                <div className="text-xs text-slate-500">No matches found.</div>
              )}
              {props.searchMatches.map((m, idx) => (
                <div
                  key={`${m.path}-${m.line}-${idx}`}
                  className="rounded-md px-2 py-1.5 hover:bg-slate-200/70 dark:hover:bg-[#171D28]"
                >
                  <button
                    type="button"
                    onClick={() => props.onOpenFile(m.path)}
                    className="block w-full text-left"
                  >
                    <div className="flex items-center justify-between font-mono text-[11px] text-blue-600 dark:text-blue-400">
                      <span className="truncate">{m.path}</span>
                      <span className="shrink-0 tabular-nums text-slate-400">:{m.line}</span>
                    </div>
                    <div className="truncate font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      {m.preview}
                    </div>
                  </button>
                  {props.searchQuery.trim() && (
                    <button
                      type="button"
                      onClick={() => props.onReplaceInFile(m.path, props.searchQuery, replaceValue)}
                      className="mt-1 text-[10px] font-medium text-amber-600 hover:underline dark:text-amber-400"
                    >
                      Replace all in file
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {activeView === 'git' && (
          <div className="p-3 space-y-4">
            {!props.gitStatus?.available ? (
              <div className="text-xs text-slate-500">Git binary is unavailable in this environment.</div>
            ) : !props.gitStatus.initialized ? (
              <div className="space-y-3">
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Initialize a project-scoped Git repository to track changes, diffs, and recovery points.
                </p>
                <button
                  type="button"
                  onClick={props.onGitInit}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                >
                  <GitBranch className="h-3.5 w-3.5" />
                  Initialize Repository
                </button>
              </div>
            ) : (
              <>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Branch: <span className="font-mono text-slate-900 dark:text-slate-100">{props.gitStatus.branch}</span>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!commitMsg.trim()) return;
                    props.onGitCommit(commitMsg.trim());
                    setCommitMsg('');
                  }}
                  className="space-y-2"
                >
                  <input
                    type="text"
                    value={commitMsg}
                    onChange={(e) => setCommitMsg(e.target.value)}
                    placeholder="Commit message..."
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    className="w-full rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                  >
                    Commit All Changes
                  </button>
                </form>

                <div>
                  <div className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    Working Tree ({props.gitStatus.changes.length})
                  </div>
                  {props.gitStatus.changes.length === 0 ? (
                    <div className="text-xs text-slate-500">Clean working tree.</div>
                  ) : (
                    <div className="space-y-1">
                      {props.gitStatus.changes.map((c) => (
                        <button
                          key={`${c.status}-${c.path}`}
                          type="button"
                          onClick={() => props.onOpenFile(c.path)}
                          className="flex w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-left font-mono text-[11px] hover:bg-slate-200/70 dark:hover:bg-[#171D28]"
                        >
                          <span className="truncate text-slate-700 dark:text-slate-300">{c.path}</span>
                          <span className="shrink-0 font-semibold text-amber-600 dark:text-amber-400">{c.status}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <div className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    Recent Commits
                  </div>
                  {props.gitStatus.commits.length === 0 ? (
                    <div className="text-xs text-slate-500">No commits yet.</div>
                  ) : (
                    <div className="space-y-2">
                      {props.gitStatus.commits.map((cm) => (
                        <div key={cm.hash} className="border-b border-slate-200 pb-2 text-xs dark:border-[#1E2736]">
                          <div className="font-medium text-slate-800 dark:text-slate-200">{cm.message}</div>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                            {cm.hash} · {cm.date}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-[#1E2736]">
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    GitHub Backup Remote
                  </div>
                  {props.gitStatus.remoteUrl && (
                    <div className="rounded-md border border-slate-200 bg-white p-2 text-[11px] dark:border-[#1E2736] dark:bg-[#131924]">
                      <div className="truncate font-mono text-blue-600 dark:text-blue-400" title={props.gitStatus.remoteUrl}>
                        {props.gitStatus.remoteUrl}
                      </div>
                      <div className="mt-1 text-[10px] text-slate-500">
                        Push locally with <span className="font-mono">git push -u origin {props.gitStatus.branch}</span>
                      </div>
                    </div>
                  )}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!remoteUrlInput.trim()) return;
                      props.onGitSetRemote(remoteUrlInput.trim());
                      setRemoteUrlInput('');
                    }}
                    className="space-y-1.5"
                  >
                    <input
                      type="url"
                      value={remoteUrlInput}
                      onChange={(e) => setRemoteUrlInput(e.target.value)}
                      placeholder="https://github.com/user/repo.git"
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-[#283448] dark:bg-[#171E2B] dark:text-slate-100 dark:hover:bg-[#1F293B]"
                    >
                      {props.gitStatus.remoteUrl ? 'Update GitHub Remote' : 'Link GitHub Repo'}
                    </button>
                  </form>
                </div>
              </>
            )}
          </div>
        )}

        {activeView === 'cloud' && (
          <CloudBackupPanel
            activeProject={props.activeProject}
            learning={props.learning}
            githubRemoteUrl={props.gitStatus?.remoteUrl}
            onLog={props.onCloudLog}
          />
        )}

        {activeView === 'cloudflare' && (
          <CloudflarePanel
            activeProject={props.activeProject}
            onProjectUpdated={props.onProjectUpdated}
            onFilesGenerated={props.onFilesGenerated}
            onLog={props.onCloudLog}
          />
        )}

        {activeView === 'history' && (
          <div className="p-3 space-y-2">
            {props.backups.length === 0 ? (
              <div className="flex flex-col items-start gap-2 text-xs text-slate-500">
                <History className="h-4 w-4 text-slate-400" />
                <span>Automatic file backups appear here whenever you save or approve AI edits.</span>
              </div>
            ) : (
              props.backups.map((b) => (
                <div key={b.id} className="border-b border-slate-200 pb-2.5 dark:border-[#1E2736]">
                  <div className="truncate font-mono text-[11px] font-medium text-slate-900 dark:text-slate-100">
                    {b.path}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {b.reason} · <span className="tabular-nums">{b.size} B</span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between">
                    <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                      {new Date(b.createdAt).toLocaleTimeString()}
                    </span>
                    <button
                      type="button"
                      onClick={() => props.onRestoreBackup(b.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Restore
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeView === 'companion' && (
          <div className="p-3 space-y-3">
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Complete Phases 1–8 bundle: PySide6 desktop IDE, FastAPI + WebSocket backend, Project Manager, Context Engine, 6-Agent Orchestrator, Sandbox, Git, Sublime Text 4 plugin, Docker/PostgreSQL, and pytest suite.
            </p>
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={props.onExportCompanion}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Package className="h-3.5 w-3.5" />
                Download Complete ZIP
              </button>
              <button
                type="button"
                onClick={props.onSyncCompanion}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-[#171D28]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Sync into Active Project
              </button>
            </div>
            <div className="space-y-1 pt-1">
              {props.companionFiles.map((f) => (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => props.onOpenCompanionFile(f)}
                  className="block w-full rounded-md px-2 py-1.5 text-left hover:bg-slate-200/70 dark:hover:bg-[#171D28]"
                >
                  <div className="truncate font-mono text-[11px] font-medium text-slate-800 dark:text-slate-200">
                    {f.path}
                  </div>
                  <div className="truncate text-[11px] text-slate-500">
                    {f.category} · {f.description}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {activeView === 'security' && (
          <div className="p-3 space-y-3">
            {props.securityFindings.length === 0 ? (
              <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                <div className="font-medium text-emerald-700 dark:text-emerald-400">No static findings detected</div>
                <p>Checked for exposed keys, shell execution, eval(), unsafe HTML sinks, and insecure transports.</p>
              </div>
            ) : (
              props.securityFindings.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => props.onOpenFile(f.file)}
                  className="block w-full border-b border-slate-200 pb-2.5 text-left dark:border-[#1E2736]"
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                    <ShieldAlert
                      className={`h-3.5 w-3.5 ${
                        f.severity === 'high'
                          ? 'text-rose-500'
                          : f.severity === 'medium'
                          ? 'text-amber-500'
                          : 'text-slate-400'
                      }`}
                    />
                    <span className="capitalize text-slate-900 dark:text-slate-100">
                      {f.severity} · {f.category}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[11px] text-blue-600 dark:text-blue-400">
                    {f.file}:{f.line}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">{f.message}</div>
                </button>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
