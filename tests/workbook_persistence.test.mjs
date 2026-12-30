import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  WorkStoreError,
  createWorkbook,
  deleteWorkbook,
  getWorkbook,
  listWorkbooks,
  loadWorkState,
  updateWorkbook,
} from '../server/workStore.ts';
import { evaluateSheet } from '../src/lib/spreadsheet.ts';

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

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jk-wb-persist-test-'));
const realLegacy = path.resolve(process.cwd(), 'data', 'work_income.json');
const realLegacyHashBefore = fs.existsSync(realLegacy)
  ? crypto.createHash('sha256').update(fs.readFileSync(realLegacy)).digest('hex')
  : null;

try {
  let wbId = '';
  let wbUpdatedAt = '';

  test('created workbook with multiple sheets and formulas survives fresh reload', () => {
    const created = createWorkbook(
      'user_excel_a',
      {
        name: 'Q1 Operations',
        activeSheetId: 'sheet-summary',
        settings: { autoSave: true, currency: 'USD' },
        sheets: [
          {
            id: 'sheet-sales',
            name: 'Sales',
            rows: [
              ['Item', 'Qty', 'Price', 'Total'],
              ['Website', '2', '300', '=B2*C2'],
              ['Excel Audit', '3', '100', '=B3*C3'],
              ['Grand Total', '', '', '=SUM(D2:D3)'],
            ],
          },
          {
            id: 'sheet-summary',
            name: 'Summary',
            rows: [
              ['Metric', 'Value'],
              ['Target', '1000'],
              ['Achieved', '900'],
              ['Gap', '=B2-B3'],
            ],
          },
        ],
      },
      tempDir
    );

    wbId = created.id;
    wbUpdatedAt = created.updatedAt;

    // Simulate page refresh / fresh disk read
    const reloaded = getWorkbook('user_excel_a', wbId, tempDir);
    assert.ok(reloaded);
    assert.equal(reloaded.name, 'Q1 Operations');
    assert.equal(reloaded.sheets.length, 2);
    assert.equal(reloaded.activeSheetId, 'sheet-summary');
    assert.equal(reloaded.settings.autoSave, true);
    assert.equal(reloaded.settings.currency, 'USD');
    assert.equal(reloaded.sheets[0].rows[3][3], '=SUM(D2:D3)');
    assert.equal(reloaded.sheets[1].rows[3][1], '=B2-B3');

    // Formula engine evaluates persisted formulas cleanly
    const salesEval = evaluateSheet(reloaded.sheets[0].rows);
    assert.equal(salesEval[3][3].value, 900);
    const summaryEval = evaluateSheet(reloaded.sheets[1].rows);
    assert.equal(summaryEval[3][1].value, 100);
  });

  test('updating one worksheet preserves all other worksheets untouched', () => {
    const updated = updateWorkbook(
      'user_excel_a',
      wbId,
      {
        name: 'Q1 Operations Updated',
        activeSheetId: 'sheet-sales',
        sheets: [
          {
            id: 'sheet-sales',
            name: 'Sales',
            rows: [
              ['Item', 'Qty', 'Price', 'Total'],
              ['Website', '3', '300', '=B2*C2'],
              ['Excel Audit', '3', '100', '=B3*C3'],
              ['Grand Total', '', '', '=SUM(D2:D3)'],
            ],
          },
          {
            id: 'sheet-summary',
            name: 'Summary',
            rows: [
              ['Metric', 'Value'],
              ['Target', '1000'],
              ['Achieved', '900'],
              ['Gap', '=B2-B3'],
            ],
          },
          {
            id: 'sheet-notes',
            name: 'Notes',
            rows: [['Note'], ['Client approved estimate']],
          },
        ],
      },
      { expectedUpdatedAt: wbUpdatedAt },
      tempDir
    );
    assert.equal(updated.sheets.length, 3);
    assert.equal(evaluateSheet(updated.sheets[0].rows)[3][3].value, 1200);
    assert.equal(updated.sheets[2].rows[1][0], 'Client approved estimate');
  });

  test('stale expectedUpdatedAt rejects silent overwrite with HTTP 409 conflict', () => {
    assert.throws(
      () =>
        updateWorkbook(
          'user_excel_a',
          wbId,
          {
            name: 'Stale Copy',
            sheets: [{ id: 's1', name: 'Only', rows: [['stale']] }],
          },
          { expectedUpdatedAt: wbUpdatedAt },
          tempDir
        ),
      (err) => err instanceof WorkStoreError && err.status === 409
    );
    const current = getWorkbook('user_excel_a', wbId, tempDir);
    assert.equal(current?.name, 'Q1 Operations Updated');
    assert.equal(current?.sheets.length, 3);
  });

  test('invalid workbook write does not corrupt existing persisted data', () => {
    assert.throws(() =>
      updateWorkbook(
        'user_excel_a',
        wbId,
        {
          name: 'Broken',
          sheets: [],
        },
        undefined,
        tempDir
      )
    );
    const intact = getWorkbook('user_excel_a', wbId, tempDir);
    assert.equal(intact?.name, 'Q1 Operations Updated');
    assert.equal(intact?.sheets.length, 3);
  });

  test('user B cannot load or delete user A workbook', () => {
    assert.equal(getWorkbook('user_excel_b', wbId, tempDir), null);
    assert.equal(listWorkbooks('user_excel_b', tempDir).length, 0);
    assert.equal(deleteWorkbook('user_excel_b', wbId, tempDir), false);
    assert.equal(listWorkbooks('user_excel_a', tempDir).length, 1);
  });

  test('restrictive file permissions and zero corruption on delete', () => {
    const userFile = path.join(tempDir, 'work_income_users', 'user_excel_a.json');
    const stat = fs.statSync(userFile);
    assert.equal(stat.mode & 0o077, 0, 'User data file must not be group/world readable or writable');

    assert.equal(deleteWorkbook('user_excel_a', wbId, tempDir), true);
    assert.equal(loadWorkState('user_excel_a', tempDir).workbooks.length, 0);
  });

  test('real workspace legacy data/work_income.json remains untouched', () => {
    if (realLegacyHashBefore !== null) {
      const after = crypto.createHash('sha256').update(fs.readFileSync(realLegacy)).digest('hex');
      assert.equal(after, realLegacyHashBefore);
    }
  });
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}

console.log(`\n${passed} Workbook Persistence test(s) completed.`);
