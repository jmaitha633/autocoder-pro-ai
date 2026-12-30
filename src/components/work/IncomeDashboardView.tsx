import { useMemo, useState } from 'react';
import { Download, Plus, Trash2 } from 'lucide-react';
import { summarizeLedger } from '../../lib/incomeMath';
import { downloadCsv, downloadXlsxWorkbook } from '../../lib/xlsxClient';
import {
  INCOME_CATEGORY_LABELS,
  type IncomeCategory,
  type LedgerEntry,
  type LedgerEntryType,
  type LedgerPaymentStatus,
  type WorkIncomeState,
} from '../../types/work';

interface IncomeDashboardViewProps {
  state: WorkIncomeState;
  onUpdate: (patch: Partial<WorkIncomeState>) => Promise<void>;
}

const fmt = (amount: number, currency: string) =>
  `${currency} ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function IncomeDashboardView({ state, onUpdate }: IncomeDashboardViewProps) {
  const summary = useMemo(() => summarizeLedger(state.ledger), [state.ledger]);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState<IncomeCategory>('freelance');
  const [type, setType] = useState<LedgerEntryType>('income');
  const [status, setStatus] = useState<LedgerPaymentStatus>('received');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [filterCat, setFilterCat] = useState<'all' | IncomeCategory>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | LedgerPaymentStatus | 'expense'>('all');
  const [viewPeriod, setViewPeriod] = useState<'monthly' | 'yearly'>('monthly');
  const [saving, setSaving] = useState(false);

  const filteredEntries = useMemo(() => {
    return state.ledger.filter((e) => {
      if (filterCat !== 'all' && e.category !== filterCat) return false;
      if (filterStatus === 'expense' && e.type !== 'expense') return false;
      if (filterStatus !== 'all' && filterStatus !== 'expense' && (e.type !== 'income' || e.status !== filterStatus)) {
        return false;
      }
      return true;
    });
  }, [state.ledger, filterCat, filterStatus]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount);
    if (!description.trim() || !Number.isFinite(numeric) || numeric <= 0) return;
    setSaving(true);
    try {
      const entry: LedgerEntry = {
        id: `led-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        date,
        category,
        type,
        status: type === 'expense' ? 'received' : status,
        description: description.trim(),
        amount: Math.round(numeric * 100) / 100,
        currency: state.currency,
        reference: reference.trim() || undefined,
        createdAt: new Date().toISOString(),
      };
      await onUpdate({ ledger: [entry, ...state.ledger] });
      setDescription('');
      setAmount('');
      setReference('');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    await onUpdate({ ledger: state.ledger.filter((e) => e.id !== id) });
  };

  const handleExportCsv = () => {
    const rows: Array<Array<string | number>> = [
      ['Date', 'Category', 'Type', 'Status', 'Description', 'Amount', 'Currency', 'Reference'],
      ...state.ledger.map((e) => [
        e.date,
        INCOME_CATEGORY_LABELS[e.category],
        e.type,
        e.type === 'expense' ? 'paid_expense' : e.status,
        e.description,
        e.amount,
        e.currency,
        e.reference || '',
      ]),
    ];
    downloadCsv(`jk-income-ledger-${new Date().toISOString().slice(0, 10)}.csv`, rows);
  };

  const handleExportXlsx = () => {
    downloadXlsxWorkbook(`jk-income-report-${new Date().toISOString().slice(0, 10)}.xlsx`, [
      {
        name: 'Summary',
        rows: [
          ['Metric', 'Amount', 'Currency', 'Notes'],
          ['Actual Received Income', summary.receivedIncome, state.currency, 'Confirmed received payments only'],
          ['Pending Payments', summary.pendingIncome, state.currency, 'Invoiced/owed but not yet received'],
          ['Estimated Income', summary.estimatedIncome, state.currency, 'Unconfirmed estimates — excluded from profit'],
          ['Business Expenses', summary.expenses, state.currency, 'Recorded operating costs'],
          ['Net Profit (Received - Expenses)', summary.netProfitReceived, state.currency, 'Strictly excludes estimated and pending'],
        ],
      },
      {
        name: 'By Category',
        rows: [
          ['Category', 'Received', 'Pending', 'Estimated', 'Expenses', 'Net (Received)'],
          ...summary.byCategory.map((c) => [c.label, c.received, c.pending, c.estimated, c.expense, c.netReceived]),
        ],
      },
      {
        name: 'Transactions',
        rows: [
          ['Date', 'Category', 'Type', 'Status', 'Description', 'Amount', 'Currency', 'Reference'],
          ...state.ledger.map((e) => [
            e.date,
            INCOME_CATEGORY_LABELS[e.category],
            e.type,
            e.type === 'expense' ? 'paid_expense' : e.status,
            e.description,
            e.amount,
            e.currency,
            e.reference || '',
          ]),
        ],
      },
    ]);
  };

  const periodRows = viewPeriod === 'monthly' ? summary.byMonth : summary.byYear;
  const maxBar = Math.max(
    1,
    ...periodRows.map((p) => Math.max(p.received, p.pending, p.estimated, p.expense))
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-[#1E2736]">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Income &amp; Financial Dashboard
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Actual received money, pending invoices, unconfirmed estimates, and business expenses are strictly separated.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#2A3548] dark:bg-[#141A24] dark:text-slate-200 dark:hover:bg-[#1C2433] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleExportXlsx}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export XLSX Report
          </button>
        </div>
      </div>

      {/* Strict KPI row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {(
          [
            ['Actual Received', summary.receivedIncome, 'Confirmed cash in', 'text-emerald-600 dark:text-emerald-400'],
            ['Pending Payments', summary.pendingIncome, 'Awaiting payout', 'text-amber-600 dark:text-amber-400'],
            ['Estimated Income', summary.estimatedIncome, 'Not counted as profit', 'text-slate-700 dark:text-slate-300'],
            ['Business Expenses', summary.expenses, 'Operating costs', 'text-rose-600 dark:text-rose-400'],
            ['Net Profit (Actual)', summary.netProfitReceived, 'Received minus expenses', summary.netProfitReceived >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'],
          ] as const
        ).map(([label, val, note, tone]) => (
          <div
            key={label}
            className="rounded-lg border border-slate-200 bg-white p-4 dark:border-[#1E2736] dark:bg-[#11161F]"
          >
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</div>
            <div className={`mt-1.5 font-mono text-lg font-semibold tabular-nums ${tone}`}>
              {fmt(val, state.currency)}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">{note}</div>
          </div>
        ))}
      </div>

      {/* Category breakdown + Period comparison */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-7 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">By Income Division</h3>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-[#1E2736] dark:bg-[#11161F]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500 dark:border-[#1E2736] dark:text-slate-400">
                  <th className="px-3 py-2.5">Division</th>
                  <th className="px-3 py-2.5 text-right">Received</th>
                  <th className="px-3 py-2.5 text-right">Pending</th>
                  <th className="px-3 py-2.5 text-right">Estimated</th>
                  <th className="px-3 py-2.5 text-right">Expenses</th>
                  <th className="px-3 py-2.5 text-right">Net</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1A2230]">
                {summary.byCategory.map((row) => (
                  <tr key={row.category} className="hover:bg-slate-50 dark:hover:bg-[#161C27]">
                    <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-slate-100">{row.label}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {row.received.toFixed(2)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                      {row.pending.toFixed(2)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {row.estimated.toFixed(2)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                      {row.expense.toFixed(2)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {row.netReceived.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Period Comparison</h3>
            <div className="flex items-center rounded-md bg-slate-100 p-0.5 text-[11px] dark:bg-[#171D28]">
              {(['monthly', 'yearly'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setViewPeriod(p)}
                  className={`rounded px-2.5 py-1 font-medium capitalize whitespace-nowrap ${
                    viewPeriod === p
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#243044] dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-[#1E2736] dark:bg-[#11161F]">
            {periodRows.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No transactions logged yet. Record your first real income or expense below to see comparisons.
              </p>
            ) : (
              <div className="space-y-3">
                {periodRows.map((p) => {
                  const key = 'month' in p ? p.month : p.year;
                  return (
                    <div key={key} className="space-y-1 text-[11px]">
                      <div className="flex items-center justify-between font-mono tabular-nums">
                        <span className="font-medium text-slate-800 dark:text-slate-200">{key}</span>
                        <span className="text-slate-500">
                          Net {fmt(p.netReceived, state.currency)} · Est {p.estimated.toFixed(2)}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-1">
                        <div className="h-2 rounded-sm bg-slate-100 dark:bg-[#1A2230]">
                          <div
                            className="h-full rounded-sm bg-emerald-500"
                            style={{ width: `${Math.min(100, (p.received / maxBar) * 100)}%` }}
                            title={`Received: ${p.received.toFixed(2)}`}
                          />
                        </div>
                        <div className="h-1.5 rounded-sm bg-slate-100 dark:bg-[#1A2230]">
                          <div
                            className="h-full rounded-sm bg-rose-500/80"
                            style={{ width: `${Math.min(100, (p.expense / maxBar) * 100)}%` }}
                            title={`Expenses: ${p.expense.toFixed(2)}`}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div className="flex items-center gap-4 pt-2 text-[10px] text-slate-500">
                  <span>Top bar: Received income</span>
                  <span aria-hidden="true">·</span>
                  <span>Bottom bar: Expenses</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Add transaction form */}
      <form
        onSubmit={handleAdd}
        className="rounded-lg border border-slate-200 bg-white p-4 space-y-3 dark:border-[#1E2736] dark:bg-[#11161F]"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Log Real Transaction</h3>
          <select
            aria-label="Currency"
            value={state.currency}
            onChange={(e) => void onUpdate({ currency: e.target.value })}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-mono text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          >
            <option value="USD">USD</option>
            <option value="KES">KES</option>
            <option value="EUR">EUR</option>
            <option value="GBP">GBP</option>
          </select>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <input
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as IncomeCategory)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          >
            {Object.entries(INCOME_CATEGORY_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as LedgerEntryType)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          >
            <option value="income">Income</option>
            <option value="expense">Expense</option>
          </select>
          <select
            value={type === 'expense' ? 'received' : status}
            disabled={type === 'expense'}
            onChange={(e) => setStatus(e.target.value as LedgerPaymentStatus)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          >
            <option value="received">Received (Confirmed)</option>
            <option value="pending">Pending Payout</option>
            <option value="estimated">Estimated Only</option>
          </select>
          <input
            type="number"
            min="0.01"
            step="0.01"
            required
            placeholder="Amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={saving || !description.trim() || !amount}
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Entry
          </button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            type="text"
            required
            placeholder="Description (e.g. Client deposit, domain renewal, weekly payout)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="sm:col-span-2 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          />
          <input
            type="text"
            placeholder="Reference / Invoice # (optional)"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          />
        </div>
      </form>

      {/* Ledger table */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Transaction Ledger ({filteredEntries.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by category"
              value={filterCat}
              onChange={(e) => setFilterCat(e.target.value as 'all' | IncomeCategory)}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-200"
            >
              <option value="all">All divisions</option>
              {Object.entries(INCOME_CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by payment status"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as 'all' | LedgerPaymentStatus | 'expense')}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-200"
            >
              <option value="all">All statuses</option>
              <option value="received">Received</option>
              <option value="pending">Pending</option>
              <option value="estimated">Estimated</option>
              <option value="expense">Expenses</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-[#1E2736] dark:bg-[#11161F]">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500 dark:border-[#1E2736] dark:text-slate-400">
                <th className="px-3 py-2.5">Date</th>
                <th className="px-3 py-2.5">Division</th>
                <th className="px-3 py-2.5">Description</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Amount</th>
                <th className="px-3 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1A2230]">
              {filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-slate-500">
                    No matching transactions recorded. Add real income or expense entries above — JKcode AI never fabricates earnings.
                  </td>
                </tr>
              ) : (
                filteredEntries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50 dark:hover:bg-[#161C27]">
                    <td className="px-3 py-2.5 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {entry.date}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">
                      {INCOME_CATEGORY_LABELS[entry.category]}
                    </td>
                    <td className="px-3 py-2.5 text-slate-900 dark:text-slate-100">
                      {entry.description}
                      {entry.reference && (
                        <span className="ml-2 font-mono text-[10px] text-slate-400">{entry.reference}</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300 capitalize">
                      {entry.type === 'expense' ? 'Expense' : entry.status}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono font-medium tabular-nums ${
                        entry.type === 'expense'
                          ? 'text-rose-600 dark:text-rose-400'
                          : entry.status === 'received'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : entry.status === 'pending'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {entry.type === 'expense' ? '-' : ''}
                      {entry.currency} {entry.amount.toFixed(2)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => void handleDelete(entry.id)}
                        aria-label={`Delete ${entry.description}`}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
