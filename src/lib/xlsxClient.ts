import * as XLSX from 'xlsx';
import { evaluateSheet } from './spreadsheet';

/**
 * Exports a 2D array to a real .xlsx workbook while preserving Excel formulas (=SUM(...), etc.)
 * and storing evaluated cached values so spreadsheets open accurately in Excel & LibreOffice.
 */
export function downloadXlsxSheet(sheetName: string, fileName: string, rows: string[][]): void {
  const evaluated = evaluateSheet(rows);
  const ws: XLSX.WorkSheet = {};
  const maxRows = rows.length;
  const maxCols = rows.reduce((m, r) => Math.max(m, r.length), 0);

  for (let r = 0; r < maxRows; r++) {
    for (let c = 0; c < maxCols; c++) {
      const raw = rows[r]?.[c] ?? '';
      if (raw === '') continue;
      const addr = XLSX.utils.encode_cell({ r, c });
      const ev = evaluated[r]?.[c];
      if (raw.startsWith('=')) {
        const formulaBody = raw.slice(1);
        const val = ev?.value;
        if (typeof val === 'number') {
          ws[addr] = { t: 'n', f: formulaBody, v: val };
        } else if (typeof val === 'boolean') {
          ws[addr] = { t: 'b', f: formulaBody, v: val };
        } else {
          ws[addr] = { t: 's', f: formulaBody, v: ev?.error || String(val ?? '') };
        }
      } else if (/^-?\d+(\.\d+)?$/.test(raw.trim())) {
        ws[addr] = { t: 'n', v: Number(raw.trim()) };
      } else if (/^(true|false)$/i.test(raw.trim())) {
        ws[addr] = { t: 'b', v: raw.trim().toLowerCase() === 'true' };
      } else {
        ws[addr] = { t: 's', v: raw };
      }
    }
  }

  ws['!ref'] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: Math.max(0, maxRows - 1), c: Math.max(0, maxCols - 1) },
  });

  const wb = XLSX.utils.book_new();
  const safeSheet = sheetName.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet1';
  XLSX.utils.book_append_sheet(wb, ws, safeSheet);
  const safeFile = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  XLSX.writeFile(wb, safeFile);
}

/**
 * Exports a multi-sheet .xlsx workbook (for income reports, BOMs, or project packs).
 */
export function downloadXlsxWorkbook(
  fileName: string,
  sheets: Array<{ name: string; rows: Array<Array<string | number | boolean | null | undefined>> }>
): void {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const cleanRows = s.rows.map((r) => r.map((v) => (v === null || v === undefined ? '' : v)));
    const ws = XLSX.utils.aoa_to_sheet(cleanRows);
    const safeSheet = s.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet';
    XLSX.utils.book_append_sheet(wb, ws, safeSheet);
  }
  const safeFile = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  XLSX.writeFile(wb, safeFile);
}

/**
 * Exports multiple worksheets to a real .xlsx workbook while preserving formulas
 * and cached evaluated values on every tab.
 */
export function downloadXlsxFormulaWorkbook(
  fileName: string,
  sheets: Array<{ name: string; rows: string[][] }>
): void {
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();
  for (let i = 0; i < sheets.length; i++) {
    const s = sheets[i];
    const evaluated = evaluateSheet(s.rows);
    const ws: XLSX.WorkSheet = {};
    const maxRows = s.rows.length;
    const maxCols = s.rows.reduce((m, r) => Math.max(m, r.length), 0);

    for (let r = 0; r < maxRows; r++) {
      for (let c = 0; c < maxCols; c++) {
        const raw = s.rows[r]?.[c] ?? '';
        if (raw === '') continue;
        const addr = XLSX.utils.encode_cell({ r, c });
        const ev = evaluated[r]?.[c];
        if (raw.startsWith('=')) {
          const formulaBody = raw.slice(1);
          const val = ev?.value;
          if (typeof val === 'number') {
            ws[addr] = { t: 'n', f: formulaBody, v: val };
          } else if (typeof val === 'boolean') {
            ws[addr] = { t: 'b', f: formulaBody, v: val };
          } else {
            ws[addr] = { t: 's', f: formulaBody, v: ev?.error || String(val ?? '') };
          }
        } else if (/^-?\d+(\.\d+)?$/.test(raw.trim())) {
          ws[addr] = { t: 'n', v: Number(raw.trim()) };
        } else if (/^(true|false)$/i.test(raw.trim())) {
          ws[addr] = { t: 'b', v: raw.trim().toLowerCase() === 'true' };
        } else {
          ws[addr] = { t: 's', v: raw };
        }
      }
    }

    ws['!ref'] = XLSX.utils.encode_range({
      s: { r: 0, c: 0 },
      e: { r: Math.max(0, maxRows - 1), c: Math.max(0, maxCols - 1) },
    });

    const baseName = (s.name || `Sheet${i + 1}`).replace(/[\\/?*[\]:]/g, ' ').slice(0, 28) || `Sheet${i + 1}`;
    let safeSheet = baseName;
    let suffix = 2;
    while (usedNames.has(safeSheet.toLowerCase())) {
      safeSheet = `${baseName.slice(0, 27)} ${suffix++}`;
    }
    usedNames.add(safeSheet.toLowerCase());
    XLSX.utils.book_append_sheet(wb, ws, safeSheet);
  }
  const safeFile = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  XLSX.writeFile(wb, safeFile);
}

export function downloadCsv(fileName: string, rows: Array<Array<string | number | boolean | null | undefined>>): void {
  const escape = (cell: string | number | boolean | null | undefined): string => {
    const s = cell === null || cell === undefined ? '' : String(cell);
    // Neutralize CSV formula injection only for untrusted text exports
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = rows.map((r) => r.map(escape).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName.endsWith('.csv') ? fileName : `${fileName}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function importSpreadsheetFile(file: File): Promise<{ sheetName: string; rows: string[][] }> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellFormula: true });
  const firstSheetName = wb.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('No worksheets found inside the uploaded file.');
  }
  const ws = wb.Sheets[firstSheetName];
  const range = ws['!ref'] ? XLSX.utils.decode_range(ws['!ref']) : { s: { r: 0, c: 0 }, e: { r: 0, c: 0 } };
  const rowCap = Math.min(range.e.r, 200);
  const colCap = Math.min(range.e.c, 26);
  const rows: string[][] = [];

  for (let r = 0; r <= rowCap; r++) {
    const row: string[] = [];
    for (let c = 0; c <= colCap; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      if (!cell) {
        row.push('');
      } else if (cell.f) {
        row.push(`=${cell.f}`);
      } else {
        row.push(cell.v === undefined || cell.v === null ? '' : String(cell.v));
      }
    }
    rows.push(row);
  }
  return { sheetName: firstSheetName, rows };
}

export function downloadTextFile(fileName: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
