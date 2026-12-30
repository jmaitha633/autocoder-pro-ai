import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  BusinessDeal,
  CadBomItem,
  CadProjectNote,
  ClientCommunication,
  ClientRecord,
  CoachHistoryEntry,
  DailyPlanItem,
  DigitalProductItem,
  FreelanceEngagement,
  LedgerEntry,
  LegacyWorkFileStatus,
  Loggy3JournalEntry,
  Loggy3TierRate,
  PracticeProjectItem,
  ProductFeedbackEntry,
  SavedWorkbook,
  SavedWorksheet,
  WorkbookSettings,
  WorkIncomeState,
} from '../src/types/work.ts';

const DEFAULT_DATA_DIR = path.resolve(process.cwd(), 'data');
const UID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const WORKBOOK_ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;
const MAX_WORKBOOKS = 50;
const MAX_SHEETS_PER_WORKBOOK = 20;
const MAX_ROWS_PER_SHEET = 500;
const MAX_COLS_PER_ROW = 50;

export class WorkStoreError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'WorkStoreError';
    this.status = status;
  }
}

export interface WorkStorePaths {
  dataDir: string;
  usersDir: string;
  legacyFile: string;
}

export function resolveStorePaths(baseDataDir = DEFAULT_DATA_DIR): WorkStorePaths {
  const dataDir = path.resolve(baseDataDir);
  return {
    dataDir,
    usersDir: path.join(dataDir, 'work_income_users'),
    legacyFile: path.join(dataDir, 'work_income.json'),
  };
}

const uidQueues = new Map<string, Promise<unknown>>();

/**
 * Serializes async write operations per user UID to prevent race conditions.
 */
export function withUserLock<T>(uid: string, fn: () => T | Promise<T>): Promise<T> {
  const safeUid = assertSafeUid(uid);
  const prev = uidQueues.get(safeUid) || Promise.resolve();
  const next = prev.then(
    () => fn(),
    () => fn()
  );
  const tail = next.then(
    () => undefined,
    () => undefined
  );
  uidQueues.set(safeUid, tail);
  tail.finally(() => {
    if (uidQueues.get(safeUid) === tail) {
      uidQueues.delete(safeUid);
    }
  });
  return next;
}

export function assertSafeUid(rawUid: string): string {
  const uid = String(rawUid ?? '').trim();
  if (!uid || !UID_RE.test(uid) || uid.includes('..') || uid.includes('/') || uid.includes('\\')) {
    throw new WorkStoreError('Invalid authenticated user identifier.', 400);
  }
  return uid;
}

export function assertSafeWorkbookId(rawId: string): string {
  const id = String(rawId ?? '').trim();
  if (!id || !WORKBOOK_ID_RE.test(id) || id.includes('..') || id.includes('/') || id.includes('\\')) {
    throw new WorkStoreError('Invalid workbook identifier.', 400);
  }
  return id;
}

function ensureUsersDir(paths: WorkStorePaths): void {
  fs.mkdirSync(paths.dataDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(paths.usersDir, { recursive: true, mode: 0o700 });
}

function resolveUserFilePath(uid: string, baseDataDir?: string): { filePath: string; paths: WorkStorePaths } {
  const safeUid = assertSafeUid(uid);
  const paths = resolveStorePaths(baseDataDir);
  const resolvedBase = path.resolve(paths.usersDir);
  const filePath = path.resolve(resolvedBase, `${safeUid}.json`);
  if (!filePath.startsWith(resolvedBase + path.sep)) {
    throw new WorkStoreError('Resolved user storage path escaped isolated directory.', 400);
  }
  return { filePath, paths };
}

export function genId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}

export function defaultWorkState(): WorkIncomeState {
  // ZERO fake customers, sales, payments, subscriptions, or worked hours.
  return {
    currency: 'USD',
    ledger: [],
    loggy3Tiers: [
      {
        id: 'tier-ref-1',
        tierName: 'Starter Tier (Reference)',
        hourlyRateUsd: 4,
        notes: 'Editable reference rate only — update to match the tier currently displayed inside your Loggy3 app.',
      },
      {
        id: 'tier-ref-2',
        tierName: 'Skilled Tier (Reference)',
        hourlyRateUsd: 8,
        notes: 'Reference rate card only — promotions are not guaranteed.',
      },
      {
        id: 'tier-ref-3',
        tierName: 'Advanced Specialist (Reference)',
        hourlyRateUsd: 15,
        notes: 'Reference rate card only — verify actual payout inside Loggy3.',
      },
    ],
    loggy3Journal: [],
    practiceProjects: [
      {
        id: 'prac-excel-1',
        title: 'Daily Business Income & Expense Workbook',
        category: 'excel',
        level: 'beginner',
        description: 'Build SUMIF, COUNTIF, and IF profit checks on a sample ledger and export as XLSX.',
        completed: false,
        portfolioReady: false,
        notes: '',
      },
      {
        id: 'prac-excel-2',
        title: 'Inventory Valuation & XLOOKUP Reorder Tracker',
        category: 'excel',
        level: 'intermediate',
        description: 'Track stock units, automate low-stock flags with IF, and retrieve SKU pricing with XLOOKUP.',
        completed: false,
        portfolioReady: false,
        notes: '',
      },
      {
        id: 'prac-code-1',
        title: 'Responsive Client Landing Page with Contact Form',
        category: 'programming',
        level: 'beginner',
        description: 'Use JKcode AI IDE to build, preview, security-scan, and export a clean client website.',
        completed: false,
        portfolioReady: false,
        notes: '',
      },
      {
        id: 'prac-cad-1',
        title: 'Single-Phase Lighting Circuit & Bill of Materials',
        category: 'cad',
        level: 'intermediate',
        description: 'Calculate load current, document breaker sizing, and prepare a complete exportable BOM.',
        completed: false,
        portfolioReady: false,
        notes: '',
      },
      {
        id: 'prac-docs-1',
        title: 'Honest Freelance Proposal & Statement of Work',
        category: 'documents',
        level: 'beginner',
        description: 'Draft a clear scope, milestones, delivery schedule, and transparent price estimate.',
        completed: false,
        portfolioReady: false,
        notes: '',
      },
      {
        id: 'prac-data-1',
        title: 'Monthly Financial Summary & Variance Report',
        category: 'data_analysis',
        level: 'intermediate',
        description: 'Clean a raw CSV dataset, compare budget vs actuals, and summarize findings in plain English.',
        completed: false,
        portfolioReady: false,
        notes: '',
      },
    ],
    dailyPlan: [
      { id: 'dp-1', block: 'Block 1', task: 'Review privacy checklist & close sensitive tabs before any recording session', category: 'documents', minutes: 10, done: false },
      { id: 'dp-2', block: 'Block 2', task: 'Complete one guided Excel formula exercise (SUMIF / IF / XLOOKUP)', category: 'excel', minutes: 40, done: false },
      { id: 'dp-3', block: 'Block 3', task: 'Build or improve one real code feature inside JKcode AI IDE', category: 'programming', minutes: 60, done: false },
      { id: 'dp-4', block: 'Block 4', task: 'Document one CAD / electrical calculation or Bill of Materials entry', category: 'cad', minutes: 35, done: false },
      { id: 'dp-5', block: 'Block 5', task: 'Update your portfolio note and log honest work hours & expenses', category: 'data_analysis', minutes: 15, done: false },
    ],
    freelanceEngagements: [],
    cadBom: [],
    cadNotes: [],
    products: [],
    productFeedback: [],
    clients: [],
    deals: [],
    communications: [],
    coachLevel: 'beginner',
    coachHistory: [],
    workbooks: [],
    updatedAt: new Date().toISOString(),
  };
}

function sanitizeRows(rawRows: unknown): string[][] {
  if (!Array.isArray(rawRows)) {
    throw new WorkStoreError('Worksheet rows must be an array.', 400);
  }
  const rows: string[][] = [];
  const rowCount = Math.min(rawRows.length, MAX_ROWS_PER_SHEET);
  for (let r = 0; r < rowCount; r++) {
    const rawRow = rawRows[r];
    if (!Array.isArray(rawRow)) {
      throw new WorkStoreError(`Worksheet row ${r + 1} must be an array.`, 400);
    }
    const colCount = Math.min(rawRow.length, MAX_COLS_PER_ROW);
    const cleanedRow: string[] = [];
    for (let c = 0; c < colCount; c++) {
      const cell = rawRow[c];
      if (cell === null || cell === undefined) cleanedRow.push('');
      else cleanedRow.push(String(cell).slice(0, 4000));
    }
    rows.push(cleanedRow);
  }
  return rows.length > 0 ? rows : [['']];
}

function sanitizeWorksheet(raw: unknown, index: number): SavedWorksheet {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new WorkStoreError(`Worksheet ${index + 1} must be an object.`, 400);
  }
  const obj = raw as Record<string, unknown>;
  const rawId = typeof obj.id === 'string' && WORKBOOK_ID_RE.test(obj.id.trim()) ? obj.id.trim() : `sheet-${index + 1}`;
  const rawName = typeof obj.name === 'string' ? obj.name.trim() : '';
  const name = (rawName || `Sheet ${index + 1}`).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || `Sheet ${index + 1}`;
  return {
    id: rawId,
    name,
    rows: sanitizeRows(obj.rows),
  };
}

function sanitizeWorkbookSettings(raw: unknown): WorkbookSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { autoSave: true, showFormulas: false };
  }
  const obj = raw as Record<string, unknown>;
  return {
    autoSave: typeof obj.autoSave === 'boolean' ? obj.autoSave : true,
    showFormulas: typeof obj.showFormulas === 'boolean' ? obj.showFormulas : false,
    currency:
      typeof obj.currency === 'string' && /^[A-Z]{3}$/.test(obj.currency.trim().toUpperCase())
        ? obj.currency.trim().toUpperCase()
        : undefined,
  };
}

export function sanitizeWorkbookInput(
  raw: unknown,
  existing?: SavedWorkbook,
  forcedId?: string,
  options?: { preserveTimestamps?: boolean }
): SavedWorkbook {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new WorkStoreError('Workbook payload must be an object.', 400);
  }
  const obj = raw as Record<string, unknown>;
  const id = forcedId ? assertSafeWorkbookId(forcedId) : existing?.id || assertSafeWorkbookId(typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : genId('wb'));
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 80) : existing?.name || 'Untitled Workbook';

  if (!Array.isArray(obj.sheets) || obj.sheets.length === 0) {
    throw new WorkStoreError('Workbook must contain at least one worksheet.', 400);
  }
  if (obj.sheets.length > MAX_SHEETS_PER_WORKBOOK) {
    throw new WorkStoreError(`Workbook cannot exceed ${MAX_SHEETS_PER_WORKBOOK} worksheets.`, 400);
  }

  const seenIds = new Set<string>();
  const sheets = obj.sheets.map((s, idx) => {
    const clean = sanitizeWorksheet(s, idx);
    let uniqueId = clean.id;
    let suffix = 2;
    while (seenIds.has(uniqueId)) {
      uniqueId = `${clean.id}-${suffix++}`.slice(0, 80);
    }
    seenIds.add(uniqueId);
    return { ...clean, id: uniqueId };
  });

  const requestedActive = typeof obj.activeSheetId === 'string' ? obj.activeSheetId.trim() : '';
  const activeSheetId = sheets.some((s) => s.id === requestedActive) ? requestedActive : sheets[0].id;
  const now = new Date().toISOString();

  const preservedCreatedAt =
    typeof obj.createdAt === 'string' && obj.createdAt ? obj.createdAt : now;
  const preservedUpdatedAt =
    options?.preserveTimestamps && typeof obj.updatedAt === 'string' && obj.updatedAt
      ? obj.updatedAt
      : now;

  return {
    id,
    name,
    sheets,
    activeSheetId,
    settings: sanitizeWorkbookSettings(obj.settings ?? existing?.settings),
    createdAt: existing?.createdAt || preservedCreatedAt,
    updatedAt: preservedUpdatedAt,
  };
}

function normalizeLoadedState(raw: Partial<WorkIncomeState>): WorkIncomeState {
  const base = defaultWorkState();
  const workbooks: SavedWorkbook[] = [];
  if (Array.isArray(raw.workbooks)) {
    for (const item of raw.workbooks.slice(0, MAX_WORKBOOKS)) {
      try {
        workbooks.push(sanitizeWorkbookInput(item, undefined, undefined, { preserveTimestamps: true }));
      } catch {
        // skip malformed workbook entry without discarding valid user data
      }
    }
  }
  return {
    currency: typeof raw.currency === 'string' && /^[A-Z]{3}$/.test(raw.currency.trim().toUpperCase()) ? raw.currency.trim().toUpperCase() : 'USD',
    ledger: Array.isArray(raw.ledger) ? raw.ledger : [],
    loggy3Tiers: Array.isArray(raw.loggy3Tiers) && raw.loggy3Tiers.length > 0 ? raw.loggy3Tiers : base.loggy3Tiers,
    loggy3Journal: Array.isArray(raw.loggy3Journal) ? raw.loggy3Journal : [],
    practiceProjects: Array.isArray(raw.practiceProjects) ? raw.practiceProjects : base.practiceProjects,
    dailyPlan: Array.isArray(raw.dailyPlan) ? raw.dailyPlan : base.dailyPlan,
    freelanceEngagements: Array.isArray(raw.freelanceEngagements) ? raw.freelanceEngagements : [],
    cadBom: Array.isArray(raw.cadBom) ? raw.cadBom : [],
    cadNotes: Array.isArray(raw.cadNotes) ? raw.cadNotes : [],
    products: Array.isArray(raw.products) ? raw.products : [],
    productFeedback: Array.isArray(raw.productFeedback) ? raw.productFeedback : [],
    clients: Array.isArray(raw.clients) ? raw.clients : [],
    deals: Array.isArray(raw.deals) ? raw.deals : [],
    communications: Array.isArray(raw.communications) ? raw.communications : [],
    coachLevel:
      raw.coachLevel === 'beginner' ||
      raw.coachLevel === 'intermediate' ||
      raw.coachLevel === 'advanced' ||
      raw.coachLevel === 'professional'
        ? raw.coachLevel
        : 'beginner',
    coachHistory: Array.isArray(raw.coachHistory) ? raw.coachHistory : [],
    workbooks,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
  };
}

/**
 * Read-only check on the preserved legacy shared file (data/work_income.json).
 * Never exposes legacy record contents or assigns ownership automatically.
 */
export function getLegacyWorkFileStatus(baseDataDir?: string): LegacyWorkFileStatus {
  const { legacyFile } = resolveStorePaths(baseDataDir);
  if (!fs.existsSync(legacyFile)) {
    return { exists: false, hasRecords: false, requiresManualAssignment: false };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(legacyFile, 'utf8')) as Partial<WorkIncomeState>;
    const hasRecords = Boolean(
      (Array.isArray(raw.ledger) && raw.ledger.length > 0) ||
        (Array.isArray(raw.clients) && raw.clients.length > 0) ||
        (Array.isArray(raw.deals) && raw.deals.length > 0) ||
        (Array.isArray(raw.communications) && raw.communications.length > 0) ||
        (Array.isArray(raw.products) && raw.products.length > 0) ||
        (Array.isArray(raw.productFeedback) && raw.productFeedback.length > 0) ||
        (Array.isArray(raw.freelanceEngagements) && raw.freelanceEngagements.length > 0) ||
        (Array.isArray(raw.cadBom) && raw.cadBom.length > 0) ||
        (Array.isArray(raw.cadNotes) && raw.cadNotes.length > 0) ||
        (Array.isArray(raw.loggy3Journal) && raw.loggy3Journal.length > 0) ||
        (Array.isArray(raw.coachHistory) && raw.coachHistory.length > 0) ||
        (Array.isArray(raw.workbooks) && raw.workbooks.length > 0)
    );
    return {
      exists: true,
      hasRecords,
      requiresManualAssignment: hasRecords,
    };
  } catch {
    return { exists: true, hasRecords: true, requiresManualAssignment: true };
  }
}

export function loadWorkState(uid: string, baseDataDir?: string): WorkIncomeState {
  const { filePath, paths } = resolveUserFilePath(uid, baseDataDir);
  ensureUsersDir(paths);
  if (!fs.existsSync(filePath)) {
    // Return isolated default state without writing until first mutation,
    // or write safely on read so user file exists with restrictive permissions.
    return defaultWorkState();
  }
  const content = fs.readFileSync(filePath, 'utf8');
  const parsed = JSON.parse(content) as Partial<WorkIncomeState>;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new WorkStoreError('Stored Work & Income record is malformed and was left untouched.', 500);
  }
  return normalizeLoadedState(parsed);
}

export function saveWorkState(uid: string, next: WorkIncomeState, baseDataDir?: string): WorkIncomeState {
  const { filePath, paths } = resolveUserFilePath(uid, baseDataDir);
  ensureUsersDir(paths);
  const stamped: WorkIncomeState = { ...next, updatedAt: new Date().toISOString() };
  const serialized = JSON.stringify(stamped, null, 2);
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  let fd: number | null = null;
  try {
    fd = fs.openSync(tmp, 'w', 0o600);
    fs.writeFileSync(fd, serialized, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmp, filePath);
    try {
      fs.chmodSync(filePath, 0o600);
    } catch {
      // ignore chmod limitations on virtual filesystems
    }
    return stamped;
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore
      }
    }
    if (fs.existsSync(tmp)) {
      try {
        fs.unlinkSync(tmp);
      } catch {
        // ignore
      }
    }
    throw err;
  }
}

export function sanitizeWorkPatch(uid: string, input: Partial<WorkIncomeState>, baseDataDir?: string): WorkIncomeState {
  const cur = loadWorkState(uid, baseDataDir);
  const cap = <T>(arr: T[] | undefined, fallback: T[], max = 1000): T[] => {
    if (arr === undefined) return fallback;
    if (!Array.isArray(arr)) throw new WorkStoreError('Invalid array field in update payload.', 400);
    return arr.slice(0, max);
  };

  let nextWorkbooks = cur.workbooks;
  if (input.workbooks !== undefined) {
    if (!Array.isArray(input.workbooks)) {
      throw new WorkStoreError('Workbooks must be an array.', 400);
    }
    if (input.workbooks.length > MAX_WORKBOOKS) {
      throw new WorkStoreError(`Cannot exceed ${MAX_WORKBOOKS} workbooks per account.`, 400);
    }
    const existingById = new Map(cur.workbooks.map((w) => [w.id, w]));
    nextWorkbooks = input.workbooks.map((wb) => {
      const id = wb && typeof wb === 'object' && typeof wb.id === 'string' ? wb.id : undefined;
      return sanitizeWorkbookInput(wb, id ? existingById.get(id) : undefined);
    });
  }

  const updated: WorkIncomeState = {
    currency:
      typeof input.currency === 'string' && /^[A-Z]{3}$/.test(input.currency.trim().toUpperCase())
        ? input.currency.trim().toUpperCase()
        : cur.currency,
    ledger: cap<LedgerEntry>(input.ledger, cur.ledger, 2000),
    loggy3Tiers: cap<Loggy3TierRate>(input.loggy3Tiers, cur.loggy3Tiers, 20),
    loggy3Journal: cap<Loggy3JournalEntry>(input.loggy3Journal, cur.loggy3Journal, 1000),
    practiceProjects: cap<PracticeProjectItem>(input.practiceProjects, cur.practiceProjects, 200),
    dailyPlan: cap<DailyPlanItem>(input.dailyPlan, cur.dailyPlan, 100),
    freelanceEngagements: cap<FreelanceEngagement>(input.freelanceEngagements, cur.freelanceEngagements, 500),
    cadBom: cap<CadBomItem>(input.cadBom, cur.cadBom, 1000),
    cadNotes: cap<CadProjectNote>(input.cadNotes, cur.cadNotes, 500),
    products: cap<DigitalProductItem>(input.products, cur.products, 500),
    productFeedback: cap<ProductFeedbackEntry>(input.productFeedback, cur.productFeedback, 1000),
    clients: cap<ClientRecord>(input.clients, cur.clients, 1000),
    deals: cap<BusinessDeal>(input.deals, cur.deals, 1000),
    communications: cap<ClientCommunication>(input.communications, cur.communications, 2000),
    coachLevel:
      input.coachLevel === 'beginner' ||
      input.coachLevel === 'intermediate' ||
      input.coachLevel === 'advanced' ||
      input.coachLevel === 'professional'
        ? input.coachLevel
        : cur.coachLevel,
    coachHistory: cap<CoachHistoryEntry>(input.coachHistory, cur.coachHistory, 100),
    workbooks: nextWorkbooks,
    updatedAt: new Date().toISOString(),
  };

  return saveWorkState(uid, updated, baseDataDir);
}

export function listWorkbooks(uid: string, baseDataDir?: string): SavedWorkbook[] {
  return loadWorkState(uid, baseDataDir).workbooks;
}

export function getWorkbook(uid: string, workbookId: string, baseDataDir?: string): SavedWorkbook | null {
  const safeId = assertSafeWorkbookId(workbookId);
  const state = loadWorkState(uid, baseDataDir);
  return state.workbooks.find((w) => w.id === safeId) || null;
}

export function createWorkbook(uid: string, input: unknown, baseDataDir?: string): SavedWorkbook {
  const cur = loadWorkState(uid, baseDataDir);
  if (cur.workbooks.length >= MAX_WORKBOOKS) {
    throw new WorkStoreError(`Maximum limit of ${MAX_WORKBOOKS} workbooks reached.`, 400);
  }
  const wb = sanitizeWorkbookInput(input, undefined, genId('wb'));
  saveWorkState(uid, { ...cur, workbooks: [wb, ...cur.workbooks] }, baseDataDir);
  return wb;
}

export function updateWorkbook(
  uid: string,
  workbookId: string,
  input: unknown,
  options?: { expectedUpdatedAt?: string },
  baseDataDir?: string
): SavedWorkbook {
  const safeId = assertSafeWorkbookId(workbookId);
  const cur = loadWorkState(uid, baseDataDir);
  const existingIdx = cur.workbooks.findIndex((w) => w.id === safeId);
  if (existingIdx === -1) {
    throw new WorkStoreError('Workbook not found.', 404);
  }
  const existing = cur.workbooks[existingIdx];
  if (options?.expectedUpdatedAt && existing.updatedAt !== options.expectedUpdatedAt) {
    throw new WorkStoreError('Workbook was modified in another session. Reload before saving to avoid overwriting changes.', 409);
  }
  const updated = sanitizeWorkbookInput(input, existing, safeId);
  const nextList = cur.workbooks.map((w, i) => (i === existingIdx ? updated : w));
  saveWorkState(uid, { ...cur, workbooks: nextList }, baseDataDir);
  return updated;
}

export function deleteWorkbook(uid: string, workbookId: string, baseDataDir?: string): boolean {
  const safeId = assertSafeWorkbookId(workbookId);
  const cur = loadWorkState(uid, baseDataDir);
  const nextList = cur.workbooks.filter((w) => w.id !== safeId);
  if (nextList.length === cur.workbooks.length) {
    return false;
  }
  saveWorkState(uid, { ...cur, workbooks: nextList }, baseDataDir);
  return true;
}
