import { INCOME_CATEGORY_LABELS, type IncomeCategory, type LedgerEntry } from '../types/work';

export interface IncomeSummary {
  receivedIncome: number;
  pendingIncome: number;
  estimatedIncome: number;
  expenses: number;
  /** Strictly actual received income minus recorded expenses (excludes estimated/pending). */
  netProfitReceived: number;
  byCategory: Array<{
    category: IncomeCategory;
    label: string;
    received: number;
    pending: number;
    estimated: number;
    expense: number;
    netReceived: number;
  }>;
  byMonth: Array<{
    month: string; // YYYY-MM
    received: number;
    pending: number;
    estimated: number;
    expense: number;
    netReceived: number;
  }>;
  byYear: Array<{
    year: string;
    received: number;
    pending: number;
    estimated: number;
    expense: number;
    netReceived: number;
  }>;
}

const ALL_CATEGORIES: IncomeCategory[] = [
  'loggy3',
  'freelance',
  'excel_data',
  'cad_engineering',
  'digital_products',
  'maintenance',
];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Computes strictly separated financial totals so estimated and pending money
 * are never silently merged into actual received income.
 */
export function summarizeLedger(entries: LedgerEntry[]): IncomeSummary {
  let receivedIncome = 0;
  let pendingIncome = 0;
  let estimatedIncome = 0;
  let expenses = 0;

  const catMap = new Map<
    IncomeCategory,
    { received: number; pending: number; estimated: number; expense: number }
  >();
  for (const cat of ALL_CATEGORIES) {
    catMap.set(cat, { received: 0, pending: 0, estimated: 0, expense: 0 });
  }

  const monthMap = new Map<
    string,
    { received: number; pending: number; estimated: number; expense: number }
  >();
  const yearMap = new Map<
    string,
    { received: number; pending: number; estimated: number; expense: number }
  >();

  for (const entry of entries) {
    const amount = Number.isFinite(entry.amount) && entry.amount > 0 ? entry.amount : 0;
    const catBucket = catMap.get(entry.category) || { received: 0, pending: 0, estimated: 0, expense: 0 };
    const monthKey = /^\d{4}-\d{2}/.test(entry.date) ? entry.date.slice(0, 7) : 'Unknown';
    const yearKey = /^\d{4}/.test(entry.date) ? entry.date.slice(0, 4) : 'Unknown';

    const mBucket = monthMap.get(monthKey) || { received: 0, pending: 0, estimated: 0, expense: 0 };
    const yBucket = yearMap.get(yearKey) || { received: 0, pending: 0, estimated: 0, expense: 0 };

    if (entry.type === 'expense') {
      expenses += amount;
      catBucket.expense += amount;
      mBucket.expense += amount;
      yBucket.expense += amount;
    } else if (entry.status === 'received') {
      receivedIncome += amount;
      catBucket.received += amount;
      mBucket.received += amount;
      yBucket.received += amount;
    } else if (entry.status === 'pending') {
      pendingIncome += amount;
      catBucket.pending += amount;
      mBucket.pending += amount;
      yBucket.pending += amount;
    } else {
      estimatedIncome += amount;
      catBucket.estimated += amount;
      mBucket.estimated += amount;
      yBucket.estimated += amount;
    }

    catMap.set(entry.category, catBucket);
    monthMap.set(monthKey, mBucket);
    yearMap.set(yearKey, yBucket);
  }

  return {
    receivedIncome: round2(receivedIncome),
    pendingIncome: round2(pendingIncome),
    estimatedIncome: round2(estimatedIncome),
    expenses: round2(expenses),
    netProfitReceived: round2(receivedIncome - expenses),
    byCategory: ALL_CATEGORIES.map((category) => {
      const b = catMap.get(category)!;
      return {
        category,
        label: INCOME_CATEGORY_LABELS[category],
        received: round2(b.received),
        pending: round2(b.pending),
        estimated: round2(b.estimated),
        expense: round2(b.expense),
        netReceived: round2(b.received - b.expense),
      };
    }),
    byMonth: Array.from(monthMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, b]) => ({
        month,
        received: round2(b.received),
        pending: round2(b.pending),
        estimated: round2(b.estimated),
        expense: round2(b.expense),
        netReceived: round2(b.received - b.expense),
      })),
    byYear: Array.from(yearMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([year, b]) => ({
        year,
        received: round2(b.received),
        pending: round2(b.pending),
        estimated: round2(b.estimated),
        expense: round2(b.expense),
        netReceived: round2(b.received - b.expense),
      })),
  };
}
