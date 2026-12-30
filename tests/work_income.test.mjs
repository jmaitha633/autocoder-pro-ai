import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';
import {
  colIndexToLetter,
  letterToColIndex,
  evaluateSheet,
  EXCEL_TEMPLATES,
} from '../src/lib/spreadsheet.ts';
import { summarizeLedger } from '../src/lib/incomeMath.ts';
import { loadWorkState, sanitizeWorkPatch } from '../server/workStore.ts';

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

test('column letter conversion roundtrips cleanly', () => {
  assert.equal(colIndexToLetter(0), 'A');
  assert.equal(colIndexToLetter(25), 'Z');
  assert.equal(colIndexToLetter(26), 'AA');
  assert.equal(letterToColIndex('A'), 0);
  assert.equal(letterToColIndex('Z'), 25);
  assert.equal(letterToColIndex('AA'), 26);
});

test('spreadsheet engine evaluates core formulas accurately', () => {
  const rows = [
    ['Item', 'Category', 'Amount'],
    ['Site A', 'Web', '100'],
    ['Sheet B', 'Excel', '50'],
    ['Site C', 'Web', '250'],
    ['Total', '', '=SUM(C2:C4)'],
    ['Avg', '', '=AVERAGE(C2:C4)'],
    ['Web Sum', '', '=SUMIF(B2:B4,"Web",C2:C4)'],
    ['Web Count', '', '=COUNTIF(B2:B4,"Web")'],
    ['If Check', '', '=IF(C5>300,"High","Low")'],
    ['Lookup', '', '=XLOOKUP("Sheet B",A2:A4,C2:C4,"Missing")'],
    ['Missing', '', '=XLOOKUP("Ghost",A2:A4,C2:C4,"Not found")'],
    ['Round', '', '=ROUND(10/3,2)'],
    ['Abs', '', '=ABS(-42.5)'],
    ['Concat', '', '=CONCAT(A2," - ",B2)'],
  ];
  const evald = evaluateSheet(rows);
  assert.equal(evald[4][2].value, 400);
  assert.equal(Math.round(Number(evald[5][2].value) * 100) / 100, 133.33);
  assert.equal(evald[6][2].value, 350);
  assert.equal(evald[7][2].value, 2);
  assert.equal(evald[8][2].value, 'High');
  assert.equal(evald[9][2].value, 50);
  assert.equal(evald[10][2].value, 'Not found');
  assert.equal(evald[11][2].value, 3.33);
  assert.equal(evald[12][2].value, 42.5);
  assert.equal(evald[13][2].value, 'Site A - Web');
});

test('spreadsheet engine surfaces division by zero and circular refs', () => {
  const rows = [
    ['=10/0', '=A1+1'],
    ['=B2', '=A2'],
  ];
  const evald = evaluateSheet(rows);
  assert.equal(evald[0][0].error, '#DIV/0!');
  assert.equal(evald[1][0].error, '#REF!');
});

test('all 5 built-in Excel templates evaluate with zero errors', () => {
  assert.equal(EXCEL_TEMPLATES.length, 5);
  for (const tpl of EXCEL_TEMPLATES) {
    const evald = evaluateSheet(tpl.rows);
    const errors = [];
    evald.forEach((row, r) => {
      row.forEach((cell, c) => {
        if (cell.error) {
          errors.push(`${tpl.name} ${colIndexToLetter(c)}${r + 1}: ${cell.error} (${cell.raw})`);
        }
      });
    });
    assert.deepEqual(errors, [], `Template "${tpl.name}" had formula errors: ${errors.join(', ')}`);
  }
});

test('income ledger strictly separates received, pending, estimated, and expenses', () => {
  const summary = summarizeLedger([
    {
      id: '1',
      date: '2026-12-01',
      category: 'freelance',
      type: 'income',
      status: 'received',
      description: 'Paid milestone',
      amount: 500,
      currency: 'USD',
      createdAt: '2026-12-01T00:00:00.000Z',
    },
    {
      id: '2',
      date: '2026-12-02',
      category: 'freelance',
      type: 'income',
      status: 'pending',
      description: 'Invoice awaiting payment',
      amount: 300,
      currency: 'USD',
      createdAt: '2026-12-02T00:00:00.000Z',
    },
    {
      id: '3',
      date: '2026-12-03',
      category: 'loggy3',
      type: 'income',
      status: 'estimated',
      description: 'Estimated payout',
      amount: 120,
      currency: 'USD',
      createdAt: '2026-12-03T00:00:00.000Z',
    },
    {
      id: '4',
      date: '2026-12-04',
      category: 'freelance',
      type: 'expense',
      status: 'received',
      description: 'Domain renewal',
      amount: 45,
      currency: 'USD',
      createdAt: '2026-12-04T00:00:00.000Z',
    },
  ]);

  assert.equal(summary.receivedIncome, 500);
  assert.equal(summary.pendingIncome, 300);
  assert.equal(summary.estimatedIncome, 120);
  assert.equal(summary.expenses, 45);
  // MUST strictly be received (500) - expenses (45) = 455 (never includes pending/estimated)
  assert.equal(summary.netProfitReceived, 455);
  assert.equal(summary.byMonth.length, 1);
  assert.equal(summary.byMonth[0].month, '2026-12');
  assert.equal(summary.byMonth[0].netReceived, 455);
});

test('xlsx workbook roundtrip preserves formulas and cached values', () => {
  const ws = XLSX.utils.aoa_to_sheet([
    ['Label', 'Value'],
    ['A', 10],
    ['B', 20],
  ]);
  ws['A4'] = { t: 's', v: 'Total' };
  ws['B4'] = { t: 'n', f: 'SUM(B2:B3)', v: 30 };
  ws['!ref'] = 'A1:B4';
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Test');

  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  const parsed = XLSX.read(buf, { type: 'buffer', cellFormula: true });
  const sheet = parsed.Sheets['Test'];
  assert.equal(sheet['B4'].f, 'SUM(B2:B3)');
  assert.equal(sheet['B4'].v, 30);
});

test('workStore defaults contain zero fabricated customers, sales, or worked hours', () => {
  const tempDir = fs.mkdtempSync(path.join(process.cwd(), 'data', 'tmp-test-work-income-'));
  try {
    const fresh = loadWorkState('user_default_check', tempDir);
    assert.deepEqual(fresh.ledger, []);
    assert.deepEqual(fresh.clients, []);
    assert.deepEqual(fresh.deals, []);
    assert.deepEqual(fresh.products, []);
    assert.deepEqual(fresh.loggy3Journal, []);
    assert.deepEqual(fresh.workbooks, []);
    assert.ok(fresh.practiceProjects.length > 0);
    assert.ok(fresh.dailyPlan.length > 0);

    const patched = sanitizeWorkPatch('user_default_check', { currency: 'kes' }, tempDir);
    assert.equal(patched.currency, 'KES');
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

console.log(`\n${passed} Work & Income automated test(s) completed.`);
