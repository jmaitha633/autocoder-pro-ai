export type CellValue = string | number | boolean | null;

export interface EvaluatedCell {
  raw: string;
  value: CellValue;
  display: string;
  error?: string;
}

export interface SheetData {
  id: string;
  name: string;
  rows: string[][]; // raw input strings (may start with '=')
  description?: string;
}

/** Convert 0-based column index (0->A, 25->Z, 26->AA) */
export function colIndexToLetter(index: number): string {
  let n = index;
  let out = '';
  while (n >= 0) {
    out = String.fromCharCode((n % 26) + 65) + out;
    n = Math.floor(n / 26) - 1;
  }
  return out;
}

/** Convert Excel column letters (A->0, Z->25, AA->26) */
export function letterToColIndex(letters: string): number {
  let out = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    out = out * 26 + (upper.charCodeAt(i) - 64);
  }
  return out - 1;
}

export function parseCellRef(ref: string): { row: number; col: number } | null {
  const m = /^\$?([A-Za-z]+)\$?(\d+)$/.exec(ref.trim());
  if (!m) return null;
  const col = letterToColIndex(m[1]);
  const row = Number(m[2]) - 1;
  if (row < 0 || col < 0 || !Number.isFinite(row)) return null;
  return { row, col };
}

function toNumber(v: CellValue): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v === null || v === '') return 0;
  const cleaned = String(v).replace(/,/g, '').trim();
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function isNumericValue(v: CellValue): boolean {
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v === 'string' && v.trim() !== '') {
    return Number.isFinite(Number(v.replace(/,/g, '').trim()));
  }
  return false;
}

function matchCriteria(cellVal: CellValue, criteriaVal: CellValue): boolean {
  const critStr = String(criteriaVal ?? '').trim();
  const cmpMatch = /^(>=|<=|<>|>|<|=)(.*)$/.exec(critStr);
  if (cmpMatch) {
    const [, op, rhsRaw] = cmpMatch;
    const rhsTrim = rhsRaw.trim();
    const bothNum = isNumericValue(cellVal) && isNumericValue(rhsTrim);
    const l = bothNum ? toNumber(cellVal) : String(cellVal ?? '').toLowerCase();
    const r = bothNum ? toNumber(rhsTrim) : rhsTrim.toLowerCase();
    if (op === '=') return l === r;
    if (op === '<>') return l !== r;
    if (op === '>') return l > r;
    if (op === '>=') return l >= r;
    if (op === '<') return l < r;
    if (op === '<=') return l <= r;
  }
  if (isNumericValue(cellVal) && isNumericValue(critStr)) {
    return toNumber(cellVal) === toNumber(critStr);
  }
  return String(cellVal ?? '').trim().toLowerCase() === critStr.toLowerCase();
}

type Token =
  | { type: 'num'; val: number }
  | { type: 'str'; val: string }
  | { type: 'ident'; val: string }
  | { type: 'op'; val: string }
  | { type: 'paren'; val: '(' | ')' }
  | { type: 'comma' }
  | { type: 'colon' };

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '"') {
      let s = '';
      i++;
      while (i < expr.length && expr[i] !== '"') {
        if (expr[i] === '"' && expr[i + 1] === '"') {
          s += '"';
          i += 2;
        } else {
          s += expr[i++];
        }
      }
      if (i >= expr.length) throw new Error('#PARSE!');
      i++;
      tokens.push({ type: 'str', val: s });
      continue;
    }
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(expr[i + 1] || ''))) {
      let numStr = '';
      while (i < expr.length && /[\d.]/.test(expr[i])) numStr += expr[i++];
      const n = Number(numStr);
      if (!Number.isFinite(n)) throw new Error('#VALUE!');
      tokens.push({ type: 'num', val: n });
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', val: ch });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    if (ch === ':') {
      tokens.push({ type: 'colon' });
      i++;
      continue;
    }
    const twoChar = expr.slice(i, i + 2);
    if (twoChar === '<=' || twoChar === '>=' || twoChar === '<>') {
      tokens.push({ type: 'op', val: twoChar });
      i += 2;
      continue;
    }
    if ('+-*/^=<>'.includes(ch)) {
      tokens.push({ type: 'op', val: ch });
      i++;
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let id = '';
      while (i < expr.length && /[A-Za-z0-9_.$]/.test(expr[i])) id += expr[i++];
      tokens.push({ type: 'ident', val: id });
      continue;
    }
    throw new Error('#NAME?');
  }
  return tokens;
}

/**
 * Safely evaluates a 2D spreadsheet grid without eval() or new Function().
 * Supports arithmetic, comparisons, cell refs, ranges, SUM, AVERAGE, COUNT,
 * COUNTA, MIN, MAX, IF, SUMIF, COUNTIF, XLOOKUP, ROUND, ABS, and CONCAT.
 */
export function evaluateSheet(rows: string[][]): EvaluatedCell[][] {
  const rowCount = rows.length;
  const colCount = rows.reduce((max, r) => Math.max(max, r.length), 0);
  const cache = new Map<string, { value: CellValue; error?: string }>();
  const visiting = new Set<string>();

  const evalCellCoord = (r: number, c: number): { value: CellValue; error?: string } => {
    const key = `${r}:${c}`;
    if (cache.has(key)) return cache.get(key)!;
    if (visiting.has(key)) return { value: null, error: '#REF!' };

    const raw = rows[r]?.[c] ?? '';
    if (raw === '') {
      const res = { value: '' };
      cache.set(key, res);
      return res;
    }
    if (!raw.startsWith('=')) {
      const trimmed = raw.trim();
      if (/^(true|false)$/i.test(trimmed)) {
        const res = { value: trimmed.toLowerCase() === 'true' };
        cache.set(key, res);
        return res;
      }
      if (/^-?\d[\d,]*(\.\d+)?$/.test(trimmed)) {
        const res = { value: Number(trimmed.replace(/,/g, '')) };
        cache.set(key, res);
        return res;
      }
      const res = { value: raw };
      cache.set(key, res);
      return res;
    }

    visiting.add(key);
    try {
      const tokens = tokenize(raw.slice(1));
      const val = parseExpression(tokens, evalCellCoord);
      const res = { value: val };
      cache.set(key, res);
      return res;
    } catch (err) {
      const msg = (err as Error).message;
      const errCode = msg.startsWith('#') ? msg : '#ERROR!';
      const res = { value: null, error: errCode };
      cache.set(key, res);
      return res;
    } finally {
      visiting.delete(key);
    }
  };

  const out: EvaluatedCell[][] = [];
  for (let r = 0; r < rowCount; r++) {
    const rowOut: EvaluatedCell[] = [];
    for (let c = 0; c < colCount; c++) {
      const raw = rows[r]?.[c] ?? '';
      const ev = evalCellCoord(r, c);
      let display = '';
      if (ev.error) {
        display = ev.error;
      } else if (typeof ev.value === 'number') {
        display = Number.isInteger(ev.value)
          ? ev.value.toLocaleString()
          : ev.value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      } else if (typeof ev.value === 'boolean') {
        display = ev.value ? 'TRUE' : 'FALSE';
      } else if (ev.value !== null) {
        display = String(ev.value);
      }
      rowOut.push({ raw, value: ev.value, display, error: ev.error });
    }
    out.push(rowOut);
  }
  return out;
}

type ArgValue = { kind: 'scalar'; val: CellValue } | { kind: 'range'; vals: CellValue[] };

function parseExpression(
  tokens: Token[],
  evalCell: (r: number, c: number) => { value: CellValue; error?: string }
): CellValue {
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];

  const flattenArgs = (args: ArgValue[]): CellValue[] => {
    const list: CellValue[] = [];
    for (const a of args) {
      if (a.kind === 'range') list.push(...a.vals);
      else list.push(a.val);
    }
    return list;
  };

  const toScalar = (a: ArgValue | undefined): CellValue => {
    if (!a) return '';
    return a.kind === 'scalar' ? a.val : a.vals[0] ?? '';
  };

  const getRangeValues = (startRef: string, endRef: string): CellValue[] => {
    const s = parseCellRef(startRef);
    const e = parseCellRef(endRef);
    if (!s || !e) throw new Error('#REF!');
    const rMin = Math.min(s.row, e.row);
    const rMax = Math.max(s.row, e.row);
    const cMin = Math.min(s.col, e.col);
    const cMax = Math.max(s.col, e.col);
    const vals: CellValue[] = [];
    for (let r = rMin; r <= rMax; r++) {
      for (let c = cMin; c <= cMax; c++) {
        const res = evalCell(r, c);
        if (res.error) throw new Error(res.error);
        vals.push(res.value);
      }
    }
    return vals;
  };

  const parseComparison = (): CellValue => {
    let left = parseAdd();
    while (peek()?.type === 'op' && ['=', '<>', '<', '<=', '>', '>='].includes((peek() as { type: 'op'; val: string }).val)) {
      const op = (next() as { type: 'op'; val: string }).val;
      const right = parseAdd();
      const bothNum = isNumericValue(left) && isNumericValue(right);
      const l = bothNum ? toNumber(left) : String(left ?? '').toLowerCase();
      const r = bothNum ? toNumber(right) : String(right ?? '').toLowerCase();
      if (op === '=') left = l === r;
      else if (op === '<>') left = l !== r;
      else if (op === '<') left = l < r;
      else if (op === '<=') left = l <= r;
      else if (op === '>') left = l > r;
      else if (op === '>=') left = l >= r;
    }
    return left;
  };

  const parseAdd = (): CellValue => {
    let left = parseMul();
    while (peek()?.type === 'op' && ((peek() as { type: 'op'; val: string }).val === '+' || (peek() as { type: 'op'; val: string }).val === '-')) {
      const op = (next() as { type: 'op'; val: string }).val;
      const right = parseMul();
      left = op === '+' ? toNumber(left) + toNumber(right) : toNumber(left) - toNumber(right);
    }
    return left;
  };

  const parseMul = (): CellValue => {
    let left = parsePow();
    while (peek()?.type === 'op' && ((peek() as { type: 'op'; val: string }).val === '*' || (peek() as { type: 'op'; val: string }).val === '/')) {
      const op = (next() as { type: 'op'; val: string }).val;
      const right = parsePow();
      if (op === '/') {
        const denom = toNumber(right);
        if (denom === 0) throw new Error('#DIV/0!');
        left = toNumber(left) / denom;
      } else {
        left = toNumber(left) * toNumber(right);
      }
    }
    return left;
  };

  const parsePow = (): CellValue => {
    let base = parseUnary();
    if (peek()?.type === 'op' && (peek() as { type: 'op'; val: string }).val === '^') {
      next();
      const exp = parsePow();
      base = Math.pow(toNumber(base), toNumber(exp));
    }
    return base;
  };

  const parseUnary = (): CellValue => {
    if (peek()?.type === 'op' && ((peek() as { type: 'op'; val: string }).val === '-' || (peek() as { type: 'op'; val: string }).val === '+')) {
      const op = (next() as { type: 'op'; val: string }).val;
      const val = parseUnary();
      return op === '-' ? -toNumber(val) : toNumber(val);
    }
    return parsePrimary();
  };

  const parseArg = (): ArgValue => {
    const t = peek();
    if (t?.type === 'ident' && tokens[pos + 1]?.type === 'colon' && tokens[pos + 2]?.type === 'ident') {
      const startRef = (next() as { type: 'ident'; val: string }).val;
      next(); // ':'
      const endRef = (next() as { type: 'ident'; val: string }).val;
      return { kind: 'range', vals: getRangeValues(startRef, endRef) };
    }
    return { kind: 'scalar', val: parseComparison() };
  };

  const evalFunction = (rawName: string, args: ArgValue[]): CellValue => {
    const fn = rawName.toUpperCase();
    if (fn === 'SUM') {
      return flattenArgs(args).reduce<number>((sum, v) => sum + (isNumericValue(v) ? toNumber(v) : 0), 0);
    }
    if (fn === 'AVERAGE' || fn === 'AVG') {
      const nums = flattenArgs(args).filter(isNumericValue).map(toNumber);
      if (nums.length === 0) throw new Error('#DIV/0!');
      return nums.reduce((s, n) => s + n, 0) / nums.length;
    }
    if (fn === 'COUNT') {
      return flattenArgs(args).filter(isNumericValue).length;
    }
    if (fn === 'COUNTA') {
      return flattenArgs(args).filter((v) => v !== null && String(v).trim() !== '').length;
    }
    if (fn === 'MIN') {
      const nums = flattenArgs(args).filter(isNumericValue).map(toNumber);
      return nums.length ? Math.min(...nums) : 0;
    }
    if (fn === 'MAX') {
      const nums = flattenArgs(args).filter(isNumericValue).map(toNumber);
      return nums.length ? Math.max(...nums) : 0;
    }
    if (fn === 'ROUND') {
      const n = toNumber(toScalar(args[0]));
      const digits = Math.max(0, Math.min(8, Math.round(toNumber(toScalar(args[1])))));
      const factor = Math.pow(10, digits);
      return Math.round(n * factor) / factor;
    }
    if (fn === 'ABS') {
      return Math.abs(toNumber(toScalar(args[0])));
    }
    if (fn === 'CONCAT') {
      return flattenArgs(args).map((v) => (v === null ? '' : String(v))).join('');
    }
    if (fn === 'IF') {
      const cond = toScalar(args[0]);
      const truthy = typeof cond === 'boolean' ? cond : toNumber(cond) !== 0;
      return truthy ? toScalar(args[1]) : args[2] !== undefined ? toScalar(args[2]) : false;
    }
    if (fn === 'COUNTIF') {
      const range = args[0]?.kind === 'range' ? args[0].vals : [toScalar(args[0])];
      const criteria = toScalar(args[1]);
      return range.filter((v) => matchCriteria(v, criteria)).length;
    }
    if (fn === 'SUMIF') {
      const range = args[0]?.kind === 'range' ? args[0].vals : [toScalar(args[0])];
      const criteria = toScalar(args[1]);
      const sumRange = args[2]?.kind === 'range' ? args[2].vals : range;
      let total = 0;
      for (let i = 0; i < range.length; i++) {
        if (matchCriteria(range[i], criteria) && isNumericValue(sumRange[i])) {
          total += toNumber(sumRange[i]);
        }
      }
      return total;
    }
    if (fn === 'XLOOKUP') {
      const lookup = toScalar(args[0]);
      const lookupArr = args[1]?.kind === 'range' ? args[1].vals : [toScalar(args[1])];
      const returnArr = args[2]?.kind === 'range' ? args[2].vals : [toScalar(args[2])];
      const ifNotFound = args[3] !== undefined ? toScalar(args[3]) : '#N/A';
      const idx = lookupArr.findIndex((v) => matchCriteria(v, lookup));
      if (idx === -1) {
        if (ifNotFound === '#N/A') throw new Error('#N/A');
        return ifNotFound;
      }
      return returnArr[idx] ?? '';
    }
    throw new Error('#NAME?');
  };

  const parsePrimary = (): CellValue => {
    const t = next();
    if (!t) throw new Error('#VALUE!');
    if (t.type === 'num') return t.val;
    if (t.type === 'str') return t.val;
    if (t.type === 'paren' && t.val === '(') {
      const val = parseComparison();
      const close = next();
      if (!close || close.type !== 'paren' || close.val !== ')') throw new Error('#PARSE!');
      return val;
    }
    if (t.type === 'ident') {
      if (t.val.toUpperCase() === 'TRUE') return true;
      if (t.val.toUpperCase() === 'FALSE') return false;
      if (peek()?.type === 'paren' && (peek() as { type: 'paren'; val: string }).val === '(') {
        next(); // '('
        const args: ArgValue[] = [];
        if (!(peek()?.type === 'paren' && (peek() as { type: 'paren'; val: string }).val === ')')) {
          while (true) {
            args.push(parseArg());
            if (peek()?.type === 'comma') {
              next();
            } else {
              break;
            }
          }
        }
        const close = next();
        if (!close || close.type !== 'paren' || close.val !== ')') throw new Error('#PARSE!');
        return evalFunction(t.val, args);
      }
      const ref = parseCellRef(t.val);
      if (!ref) throw new Error('#NAME?');
      const res = evalCell(ref.row, ref.col);
      if (res.error) throw new Error(res.error);
      return res.value;
    }
    throw new Error('#VALUE!');
  };

  const result = parseComparison();
  if (pos < tokens.length) throw new Error('#PARSE!');
  return result;
}

export const FORMULA_GUIDE: Array<{ fn: string; syntax: string; explanation: string; example: string }> = [
  { fn: 'SUM', syntax: '=SUM(B2:B6)', explanation: 'Adds all numeric values in a cell range.', example: '=SUM(C2:C6)' },
  { fn: 'AVERAGE', syntax: '=AVERAGE(B2:B6)', explanation: 'Calculates the arithmetic mean of numeric cells.', example: '=AVERAGE(B2:B6)' },
  { fn: 'IF', syntax: '=IF(D2>0,"Profit","Loss")', explanation: 'Returns one value when a condition is true and another when false.', example: '=IF(C2>=100,"Above","Below")' },
  { fn: 'SUMIF', syntax: '=SUMIF(A2:A6,"Income",C2:C6)', explanation: 'Sums cells that match a single text or numeric condition.', example: '=SUMIF(B2:B7,"Income",C2:C7)' },
  { fn: 'COUNTIF', syntax: '=COUNTIF(B2:B7,"Income")', explanation: 'Counts how many cells satisfy a condition.', example: '=COUNTIF(E2:E6,"Low")' },
  { fn: 'XLOOKUP', syntax: '=XLOOKUP("SKU-02",A2:A5,C2:C5,"Missing")', explanation: 'Finds a value in a lookup column and returns the matching row from another column.', example: '=XLOOKUP("SKU-02",A2:A5,D2:D5,"Not found")' },
];

export const EXCEL_TEMPLATES: SheetData[] = [
  {
    id: 'daily-income-expense',
    name: 'Daily Income & Expenses',
    description: 'Practice SUMIF, COUNTIF, and IF profitability checks on a daily business ledger.',
    rows: [
      ['Date', 'Type', 'Description', 'Amount', 'Status'],
      ['2026-12-01', 'Income', 'Website Landing Page', '250', 'Received'],
      ['2026-12-02', 'Expense', 'Domain Renewal', '14', 'Received'],
      ['2026-12-03', 'Income', 'Excel Report Setup', '80', 'Received'],
      ['2026-12-04', 'Expense', 'Software Subscription', '20', 'Received'],
      ['2026-12-05', 'Income', 'CAD Wiring Sheet', '120', 'Received'],
      ['', '', 'Total Income', '=SUMIF(B2:B6,"Income",D2:D6)', '=COUNTIF(B2:B6,"Income")'],
      ['', '', 'Total Expenses', '=SUMIF(B2:B6,"Expense",D2:D6)', '=COUNTIF(B2:B6,"Expense")'],
      ['', '', 'Net Cash Profit', '=D7-D8', '=IF(D7-D8>=0,"Profit","Loss")'],
    ],
  },
  {
    id: 'payroll-calculator',
    name: 'Payroll Calculator',
    description: 'Calculate gross pay, deductions, and net pay using formulas.',
    rows: [
      ['Employee', 'Hours', 'Hourly Rate', 'Gross Pay', 'Tax (10%)', 'Net Pay'],
      ['Staff A (Sample)', '160', '5.50', '=B2*C2', '=ROUND(D2*0.1,2)', '=D2-E2'],
      ['Staff B (Sample)', '120', '6.00', '=B3*C3', '=ROUND(D3*0.1,2)', '=D3-E3'],
      ['Staff C (Sample)', '80', '7.25', '=B4*C4', '=ROUND(D4*0.1,2)', '=D4-E4'],
      ['Totals', '=SUM(B2:B4)', '=AVERAGE(C2:C4)', '=SUM(D2:D4)', '=SUM(E2:E4)', '=SUM(F2:F4)'],
    ],
  },
  {
    id: 'inventory-stock',
    name: 'Stock & Inventory',
    description: 'Track stock value, reorder alerts with IF, and SKU lookups with XLOOKUP.',
    rows: [
      ['SKU', 'Item', 'Qty', 'Unit Price', 'Stock Value', 'Reorder Check'],
      ['SKU-01', 'MCB 16A Breaker', '24', '6.50', '=C2*D2', '=IF(C2<10,"Low","OK")'],
      ['SKU-02', '2.5mm Copper Cable (m)', '8', '1.80', '=C3*D3', '=IF(C3<10,"Low","OK")'],
      ['SKU-03', 'LED Panel 18W', '15', '12.00', '=C4*D4', '=IF(C4<10,"Low","OK")'],
      ['SKU-04', 'Junction Box IP65', '5', '4.20', '=C5*D5', '=IF(C5<10,"Low","OK")'],
      ['', 'Total Inventory Value', '=SUM(C2:C5)', '', '=SUM(E2:E5)', '=COUNTIF(F2:F5,"Low")'],
      ['', 'Lookup SKU-02 Price', '=XLOOKUP("SKU-02",A2:A5,D2:D5,"Not found")', '', '', ''],
    ],
  },
  {
    id: 'business-budget',
    name: 'Monthly Budget vs Actual',
    description: 'Compare budgeted vs actual spending and spot over-budget lines.',
    rows: [
      ['Category', 'Budget', 'Actual', 'Variance', 'Status'],
      ['Internet & Power', '60', '55', '=B2-C2', '=IF(C2<=B2,"On Track","Over")'],
      ['Tools & Software', '40', '48', '=B3-C3', '=IF(C3<=B3,"On Track","Over")'],
      ['Marketing', '50', '35', '=B4-C4', '=IF(C4<=B4,"On Track","Over")'],
      ['Learning Materials', '30', '25', '=B5-C5', '=IF(C5<=B5,"On Track","Over")'],
      ['Totals', '=SUM(B2:B5)', '=SUM(C2:C5)', '=SUM(D2:D5)', '=IF(C6<=B6,"Under Budget","Over Budget")'],
    ],
  },
  {
    id: 'sales-dashboard',
    name: 'Sales & Commission Report',
    description: 'Analyze regional sample orders with SUMIF, AVERAGE, MAX, and IF tiers.',
    rows: [
      ['Order ID', 'Region', 'Product', 'Units', 'Total USD', 'Bonus Check'],
      ['ORD-101', 'Coast', 'Web Starter', '2', '300', '=IF(E2>=250,"Yes","No")'],
      ['ORD-102', 'Central', 'Excel Pack', '4', '120', '=IF(E3>=250,"Yes","No")'],
      ['ORD-103', 'Coast', 'Maintenance', '3', '180', '=IF(E4>=250,"Yes","No")'],
      ['ORD-104', 'Rift', 'CAD Sheet', '2', '260', '=IF(E5>=250,"Yes","No")'],
      ['', 'Coast Sales', '', '=SUMIF(B2:B5,"Coast",D2:D5)', '=SUMIF(B2:B5,"Coast",E2:E5)', '=MAX(E2:E5)'],
      ['', 'All Sales', '', '=SUM(D2:D5)', '=SUM(E2:E5)', '=AVERAGE(E2:E5)'],
    ],
  },
];
