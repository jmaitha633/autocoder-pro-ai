export type SupportedLanguage =
  | 'python'
  | 'javascript'
  | 'typescript'
  | 'html'
  | 'css'
  | 'json'
  | 'java'
  | 'c'
  | 'cpp'
  | 'csharp'
  | 'php'
  | 'sql'
  | 'dart'
  | 'kotlin'
  | 'swift'
  | 'go'
  | 'rust'
  | 'markdown'
  | 'yaml'
  | 'shell'
  | 'plaintext';

export interface ProjectSummary {
  id: string;
  name: string;
  description: string;
  stack: string;
  defaultLanguage: string;
  entryFile: string;
  previewable: boolean;
  fileCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface FileNode {
  name: string;
  path: string;
  type: 'file' | 'directory';
  size?: number;
  language?: SupportedLanguage;
  children?: FileNode[];
}

export interface SearchMatch {
  path: string;
  line: number;
  preview: string;
}

export type AgentRole =
  | 'architect'
  | 'project_manager'
  | 'developer'
  | 'reviewer'
  | 'tester'
  | 'debugger';

export type TaskStatus = 'pending' | 'in_progress' | 'review' | 'completed' | 'failed';

export interface AgentTask {
  id: string;
  title: string;
  description: string;
  owner: AgentRole;
  status: TaskStatus;
  filesAffected: string[];
  updatedAt: string;
}

export interface AgentActivityEntry {
  id: string;
  role: AgentRole;
  phase:
    | 'PLAN'
    | 'GENERATE'
    | 'REVIEW'
    | 'APPLY'
    | 'TEST'
    | 'DIAGNOSE'
    | 'REPAIR'
    | 'VERIFY'
    | 'INFO';
  message: string;
  timestamp: string;
  level: 'info' | 'success' | 'warning' | 'error';
}

export interface PendingFileChange {
  id: string;
  projectId: string;
  path: string;
  action: 'create' | 'modify' | 'delete';
  originalContent: string;
  proposedContent: string;
  rationale: string;
  agentRole: AgentRole;
  createdAt: string;
  status: 'pending' | 'approved' | 'rejected' | 'reverted';
}

export interface PendingCommandApproval {
  id: string;
  projectId: string;
  commandKey: string;
  label: string;
  args: string[];
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'executed';
  output?: string;
  exitCode?: number | null;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  agentRole?: AgentRole;
  attachedFiles?: string[];
  plan?: AgentTask[];
  proposedChangesCount?: number;
  modelUsed?: string;
}

export interface BackupSnapshot {
  id: string;
  projectId: string;
  path: string;
  reason: string;
  size: number;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  projectId: string;
  action: string;
  target: string;
  actor: string;
  status: 'ok' | 'blocked' | 'error';
  detail: string;
  timestamp: string;
}

export interface SecurityFinding {
  id: string;
  severity: 'high' | 'medium' | 'low';
  category: string;
  file: string;
  line: number;
  message: string;
  recommendation: string;
}

export interface TestCheckResult {
  id: string;
  name: string;
  command: string;
  status: 'passed' | 'failed' | 'skipped';
  output: string;
  durationMs: number;
  timestamp: string;
}

export interface TerminalEntry {
  id: string;
  channel: 'terminal' | 'build' | 'errors' | 'tests' | 'logs';
  level: 'info' | 'success' | 'warning' | 'error';
  title: string;
  body: string;
  timestamp: string;
}

export interface GitStatusInfo {
  available: boolean;
  initialized: boolean;
  branch: string;
  changes: Array<{ status: string; path: string }>;
  commits: Array<{ hash: string; author: string; date: string; message: string }>;
  diff: string;
}

export interface AppSettings {
  theme: 'dark' | 'light';
  aiModel: 'gemini-helium' | 'gemini-3.5-flash-lite';
  defaultLanguage: SupportedLanguage;
  maxAutonomousTasks: number;
  maxRepairAttempts: number;
  autoApplySafeChanges: boolean;
  commandPolicy: 'ask' | 'allow_safe';
  autoBackupOnWrite: boolean;
  autoRunChecks: boolean;
  editorFontSize: number;
  editorWordWrap: boolean;
  editorTabSize: number;
  agentVerbosity: 'concise' | 'detailed';
}

export interface CompanionFile {
  path: string;
  category: 'desktop' | 'backend' | 'sublime' | 'tests' | 'docs' | 'packaging';
  language: SupportedLanguage;
  description: string;
  content: string;
}

export interface DevelopmentSessionState {
  projectId: string;
  tasks: AgentTask[];
  activity: AgentActivityEntry[];
  messages: ChatMessage[];
  pendingChanges: PendingFileChange[];
  pendingCommands: PendingCommandApproval[];
  lastPlanSummary: string;
  updatedAt: string;
}

export interface ServerConfigInfo {
  activeProvider: string;
  aiConfigured: boolean;
  availableModels: Array<{ id: 'gemini-helium' | 'gemini-3.5-flash-lite'; label: string; description: string }>;
  gitAvailable: boolean;
  pythonAvailable: boolean;
  nodeVersion: string;
  companionBridgeEndpoints: string[];
  supportedLanguages: string[];
  supportedFrameworks: string[];
}
