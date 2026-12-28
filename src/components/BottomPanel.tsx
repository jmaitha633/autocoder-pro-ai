import { ChevronDown, ChevronUp, Play, ShieldCheck, Trash2 } from 'lucide-react';
import type { AuditLogEntry, TerminalEntry, TestCheckResult } from '../types/ide';

export type BottomTab = 'terminal' | 'build' | 'errors' | 'tests' | 'logs';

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
  const errorCount = props.entries.filter((e) => e.channel === 'errors' || e.level === 'error').length;
  const filteredEntries = props.entries.filter((e) => {
    if (props.activeTab === 'terminal') return e.channel === 'terminal';
    if (props.activeTab === 'build') return e.channel === 'build' || e.channel === 'terminal';
    if (props.activeTab === 'errors') return e.channel === 'errors' || e.level === 'error';
    return true;
  });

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
              ['logs', 'Audit Logs'],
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
            props.auditLogs.length === 0 ? (
              <div className="text-slate-500">No audit entries recorded yet.</div>
            ) : (
              <div className="space-y-1.5">
                {props.auditLogs.map((log) => (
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
            <div className="text-slate-500">No output recorded in this channel yet.</div>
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
