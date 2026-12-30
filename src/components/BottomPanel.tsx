import { useState } from 'react';
import { ChevronDown, ChevronUp, Download, Play, Search, ShieldCheck, Trash2 } from 'lucide-react';
import type { AuditLogEntry, TerminalEntry, TestCheckResult } from '../types/ide';

export type BottomTab = 'terminal' | 'build' | 'errors' | 'tests' | 'logs';
type LogLevelFilter = 'all' | 'info' | 'success' | 'warning' | 'error';

interface BottomPanelProps {
  activeTab: BottomTab;
  collapsed: boolean;
  entries: TerminalEntry[];
  testResults: TestCheckResult[];
  auditLogs: AuditLogEntry[];
  runningCheck: boolean;
  onTabChange: (tab: BottomTab) => void;
  onToggleCollapse: () => void;
  onClearEntries: () => void;
  onRunCheck: (
    commandKey: 'syntax_check' | 'node_test' | 'python_compile' | 'python_unittest' | 'security_scan' | 'json_validate'
  ) => void;
}

export function BottomPanel(props: BottomPanelProps) {
  const [levelFilter, setLevelFilter] = useState<LogLevelFilter>('all');
  const [logSearch, setLogSearch] = useState('');

  const errorCount = props.entries.filter((e) => e.channel === 'errors' || e.level === 'error').length;
  const warningCount = props.entries.filter((e) => e.level === 'warning').length;
  const q = logSearch.trim().toLowerCase();

  const filteredEntries = props.entries.filter((e) => {
    if (props.activeTab === 'terminal' && e.channel !== 'terminal') return false;
    if (props.activeTab === 'build' && e.channel !== 'build' && e.channel !== 'terminal') return false;
    if (props.activeTab === 'errors' && e.channel !== 'errors' && e.level !== 'error') return false;
    if (levelFilter !== 'all' && e.level !== levelFilter) return false;
    if (q && !`${e.title} ${e.body} ${e.channel} ${e.level}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const filteredAuditLogs = props.auditLogs.filter((log) => {
    if (levelFilter === 'error' && log.status !== 'error') return false;
    if (levelFilter === 'warning' && log.status !== 'blocked') return false;
    if (levelFilter === 'success' && log.status !== 'ok') return false;
    if (q && !`${log.action} ${log.target} ${log.detail} ${log.actor} ${log.status}`.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  const handleExportLogs = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      channel: props.activeTab,
      levelFilter,
      searchQuery: logSearch,
      entries: filteredEntries,
      auditLogs: filteredAuditLogs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jkcode-logs-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section className="flex h-full flex-col border-t border-slate-200 bg-white dark:border-[#1E2736] dark:bg-[#0C1017]">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-1.5 dark:border-[#1E2736]">
        <div className="flex items-center gap-1 overflow-x-auto">
          {(
            [
              ['terminal', 'Terminal'],
              ['build', 'Output'],
              ['errors', errorCount > 0 ? `Errors (${errorCount})` : 'Errors'],
              ['tests', `Tests (${props.testResults.length})`],
              ['logs', `Audit Logs (${props.auditLogs.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                props.onTabChange(id);
                if (props.collapsed) props.onToggleCollapse();
              }}
              className={`rounded px-2 py-1 text-xs font-medium whitespace-nowrap ${
                props.activeTab === id
                  ? 'bg-slate-200/80 text-slate-900 dark:bg-[#1A2230] dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={props.runningCheck}
            onClick={() => props.onRunCheck('syntax_check')}
            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-[#171D28] whitespace-nowrap"
          >
            <Play className="h-3 w-3" />
            Syntax Check
          </button>
          <button
            type="button"
            disabled={props.runningCheck}
            onClick={() => props.onRunCheck('node_test')}
            className="hidden sm:inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-[#171D28] whitespace-nowrap"
          >
            Run Tests
          </button>
          <button
            type="button"
            disabled={props.runningCheck}
            onClick={() => props.onRunCheck('security_scan')}
            className="hidden md:inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-[#171D28] whitespace-nowrap"
          >
            <ShieldCheck className="h-3 w-3" />
            Security Scan
          </button>
          <button
            type="button"
            onClick={handleExportLogs}
            title="Export filtered logs as JSON"
            aria-label="Export filtered logs as JSON"
            className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={props.onClearEntries}
            title="Clear output"
            aria-label="Clear output"
            className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={props.onToggleCollapse}
            title={props.collapsed ? 'Expand panel' : 'Collapse panel'}
            aria-label={props.collapsed ? 'Expand panel' : 'Collapse panel'}
            className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {props.collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {!props.collapsed && props.activeTab !== 'tests' && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-3 py-1 dark:border-[#18202C] dark:bg-[#0F141C]">
          <div className="flex items-center gap-1">
            {(
              [
                ['all', 'All'],
                ['info', 'Info'],
                ['success', 'Success'],
                ['warning', warningCount > 0 ? `Warn (${warningCount})` : 'Warn'],
                ['error', errorCount > 0 ? `Err (${errorCount})` : 'Err'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setLevelFilter(id)}
                className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                  levelFilter === id
                    ? 'bg-blue-600/15 text-blue-700 dark:bg-blue-500/20 dark:text-blue-200'
                    : 'text-slate-500 hover:bg-slate-200/60 dark:hover:bg-[#192231]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="relative w-44 sm:w-56">
            <Search className="pointer-events-none absolute left-2 top-1.5 h-3 w-3 text-slate-400" />
            <input
              type="text"
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="Filter logs..."
              aria-label="Filter logs"
              className="w-full rounded border border-slate-200 bg-white py-0.5 pl-6 pr-2 text-[11px] text-slate-800 outline-none focus:border-blue-500 dark:border-[#242F42] dark:bg-[#141A24] dark:text-slate-100"
            />
          </div>
        </div>
      )}

      {!props.collapsed && (
        <div className="flex-1 overflow-auto p-3 font-mono text-xs">
          {props.activeTab === 'tests' ? (
            props.testResults.length === 0 ? (
              <div className="text-slate-500">
                Click Syntax Check, Run Tests, or Security Scan to verify the active workspace.
              </div>
            ) : (
              <div className="space-y-2.5">
                {props.testResults.map((res) => (
                  <div key={res.id} className="border-b border-slate-200 pb-2 dark:border-[#1E2736]">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-semibold ${
                          res.status === 'passed'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : res.status === 'failed'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-500'
                        }`}
                      >
                        {res.status.toUpperCase()} · {res.command}
                      </span>
                      <span className="tabular-nums text-[11px] text-slate-400">{res.durationMs}ms</span>
                    </div>
                    <pre className="mt-1 whitespace-pre-wrap text-[11px] text-slate-700 dark:text-slate-300">
                      {res.output}
                    </pre>
                  </div>
                ))}
              </div>
            )
          ) : props.activeTab === 'logs' ? (
            filteredAuditLogs.length === 0 ? (
              <div className="text-slate-500">No matching audit entries recorded yet.</div>
            ) : (
              <div className="space-y-1.5">
                {filteredAuditLogs.map((log) => (
                  <div key={log.id} className="flex items-start justify-between gap-3 border-b border-slate-100 pb-1 text-[11px] dark:border-[#192130]">
                    <div className="min-w-0">
                      <span className="font-medium text-slate-900 dark:text-slate-100">{log.action}</span>
                      <span className="mx-1.5 text-slate-400">·</span>
                      <span className="text-slate-600 dark:text-slate-300">{log.target}</span>
                      <span className="mx-1.5 text-slate-400">·</span>
                      <span className="text-slate-500">{log.detail}</span>
                    </div>
                    <span className="shrink-0 tabular-nums text-slate-400">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            )
          ) : filteredEntries.length === 0 ? (
            <div className="text-slate-500">No matching output recorded in this channel yet.</div>
          ) : (
            <div className="space-y-2">
              {filteredEntries.map((entry) => (
                <div key={entry.id} className="border-b border-slate-100 pb-2 dark:border-[#18202C]">
                  <div className="flex items-center justify-between text-[11px]">
                    <span
                      className={
                        entry.level === 'error'
                          ? 'font-semibold text-rose-600 dark:text-rose-400'
                          : entry.level === 'warning'
                          ? 'font-semibold text-amber-600 dark:text-amber-400'
                          : entry.level === 'success'
                          ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                          : 'font-semibold text-slate-700 dark:text-slate-300'
                      }
                    >
                      {entry.title}
                    </span>
                    <span className="tabular-nums text-slate-400">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <pre className="mt-0.5 whitespace-pre-wrap text-[11px] text-slate-700 dark:text-slate-300">
                    {entry.body}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
