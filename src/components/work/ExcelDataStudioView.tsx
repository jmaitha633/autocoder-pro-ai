import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Loader2,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  colIndexToLetter,
  evaluateSheet,
  EXCEL_TEMPLATES,
  FORMULA_GUIDE,
} from '../../lib/spreadsheet';
import { WorkApiError, workApi } from '../../lib/workApi';
import {
  downloadCsv,
  downloadXlsxFormulaWorkbook,
  importSpreadsheetFile,
} from '../../lib/xlsxClient';
import type { SavedWorkbook, SavedWorksheet } from '../../types/work';

interface ExcelDataStudioViewProps {
  workbooks: SavedWorkbook[];
  currency: string;
  onWorkbooksChange: (next: SavedWorkbook[]) => void;
}

type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict';

function makeLocalId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function makeDefaultWorkbookFromTemplate(templateId: string, currency: string): Omit<SavedWorkbook, 'id' | 'createdAt' | 'updatedAt'> {
  const tpl = EXCEL_TEMPLATES.find((t) => t.id === templateId) || EXCEL_TEMPLATES[0];
  const sheetId = makeLocalId('sheet');
  return {
    name: tpl.name,
    sheets: [
      {
        id: sheetId,
        name: tpl.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet 1',
        rows: tpl.rows.map((r) => [...r]),
      },
    ],
    activeSheetId: sheetId,
    settings: { autoSave: true, showFormulas: false, currency },
  };
}

export function ExcelDataStudioView({
  workbooks,
  currency,
  onWorkbooksChange,
}: ExcelDataStudioViewProps) {
  const [savedList, setSavedList] = useState<SavedWorkbook[]>(workbooks);
  const [activeWorkbookId, setActiveWorkbookId] = useState<string | null>(workbooks[0]?.id || null);
  const [workbookName, setWorkbookName] = useState<string>(workbooks[0]?.name || EXCEL_TEMPLATES[0].name);
  const [sheets, setSheets] = useState<SavedWorksheet[]>(() =>
    workbooks[0]?.sheets?.length
      ? workbooks[0].sheets.map((s) => ({ ...s, rows: s.rows.map((r) => [...r]) }))
      : [
          {
            id: 'sheet-1',
            name: EXCEL_TEMPLATES[0].name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31),
            rows: EXCEL_TEMPLATES[0].rows.map((r) => [...r]),
          },
        ]
  );
  const [activeSheetId, setActiveSheetId] = useState<string>(
    workbooks[0]?.activeSheetId || workbooks[0]?.sheets?.[0]?.id || 'sheet-1'
  );
  const [autoSave, setAutoSave] = useState<boolean>(workbooks[0]?.settings?.autoSave ?? true);
  const [expectedUpdatedAt, setExpectedUpdatedAt] = useState<string | undefined>(workbooks[0]?.updatedAt);

  const [selected, setSelected] = useState<{ r: number; c: number }>({ r: 0, c: 0 });
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(workbooks[0]?.updatedAt || null);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [renamingSheetId, setRenamingSheetId] = useState<string | null>(null);
  const [renameSheetDraft, setRenameSheetDraft] = useState('');
  const [confirmDeleteWb, setConfirmDeleteWb] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const initializedRef = useRef(false);
  const creatingDefaultRef = useRef(false);

  // Sync incoming workbooks prop only on first load or when current active ID disappears externally
  useEffect(() => {
    setSavedList(workbooks);
    if (!initializedRef.current && workbooks.length > 0) {
      initializedRef.current = true;
      const first = workbooks[0];
      setActiveWorkbookId(first.id);
      setWorkbookName(first.name);
      setSheets(first.sheets.map((s) => ({ ...s, rows: s.rows.map((r) => [...r]) })));
      setActiveSheetId(first.activeSheetId || first.sheets[0]?.id || 'sheet-1');
      setAutoSave(first.settings?.autoSave ?? true);
      setExpectedUpdatedAt(first.updatedAt);
      setLastSavedAt(first.updatedAt);
      setSaveStatus('saved');
    }
  }, [workbooks]);

  const activeSheet = useMemo(
    () => sheets.find((s) => s.id === activeSheetId) || sheets[0],
    [sheets, activeSheetId]
  );
  const rows = activeSheet?.rows || [['']];
  const evaluated = useMemo(() => evaluateSheet(rows), [rows]);
  const colCount = rows.reduce((m, r) => Math.max(m, r.length), 0);

  const errorCells = useMemo(() => {
    const list: Array<{ ref: string; error: string; raw: string }> = [];
    evaluated.forEach((row, r) => {
      row.forEach((cell, c) => {
        if (cell.error) {
          list.push({ ref: `${colIndexToLetter(c)}${r + 1}`, error: cell.error, raw: cell.raw });
        }
      });
    });
    return list;
  }, [evaluated]);

  const selectWorkbook = (wb: SavedWorkbook) => {
    setActiveWorkbookId(wb.id);
    setWorkbookName(wb.name);
    setSheets(wb.sheets.map((s) => ({ ...s, rows: s.rows.map((r) => [...r]) })));
    setActiveSheetId(wb.activeSheetId || wb.sheets[0]?.id || 'sheet-1');
    setAutoSave(wb.settings?.autoSave ?? true);
    setExpectedUpdatedAt(wb.updatedAt);
    setLastSavedAt(wb.updatedAt);
    setSelected({ r: 0, c: 0 });
    setSaveStatus('saved');
    setErrorMsg('');
    setConfirmDeleteWb(false);
    setStatusMsg(`Loaded workbook "${wb.name}" (${wb.sheets.length} sheet(s)).`);
  };

  const persistCurrentWorkbook = useCallback(
    async (override?: {
      name?: string;
      sheets?: SavedWorksheet[];
      activeSheetId?: string;
      autoSave?: boolean;
      forceCreate?: boolean;
    }): Promise<SavedWorkbook | null> => {
      const targetName = (override?.name ?? workbookName).trim() || 'Untitled Workbook';
      const targetSheets = override?.sheets ?? sheets;
      const targetActiveSheetId = override?.activeSheetId ?? activeSheetId;
      const targetAutoSave = override?.autoSave ?? autoSave;
      const shouldCreate = override?.forceCreate || !activeWorkbookId;

      setSaveStatus('saving');
      setErrorMsg('');
      try {
        const res = shouldCreate
          ? await workApi.createWorkbook({
              name: targetName,
              sheets: targetSheets,
              activeSheetId: targetActiveSheetId,
              settings: { autoSave: targetAutoSave, currency },
            })
          : await workApi.updateWorkbook(activeWorkbookId, {
              name: targetName,
              sheets: targetSheets,
              activeSheetId: targetActiveSheetId,
              settings: { autoSave: targetAutoSave, currency },
              expectedUpdatedAt,
            });

        const saved = res.workbook;
        setActiveWorkbookId(saved.id);
        setExpectedUpdatedAt(saved.updatedAt);
        setLastSavedAt(saved.updatedAt);
        setSaveStatus('saved');
        initializedRef.current = true;

        setSavedList((prev) => {
          const exists = prev.some((w) => w.id === saved.id);
          const next = exists ? prev.map((w) => (w.id === saved.id ? saved : w)) : [saved, ...prev];
          onWorkbooksChange(next);
          return next;
        });
        return saved;
      } catch (err) {
        if (err instanceof WorkApiError && err.status === 409) {
          setSaveStatus('conflict');
          setErrorMsg(err.message);
        } else {
          setSaveStatus('error');
          setErrorMsg((err as Error).message || 'Failed to save workbook.');
        }
        return null;
      }
    },
    [activeSheetId, activeWorkbookId, autoSave, currency, expectedUpdatedAt, onWorkbooksChange, sheets, workbookName]
  );

  // Debounced auto-save ONLY for edits made after dirtying an existing or initialized workbook
  useEffect(() => {
    if (!autoSave || saveStatus !== 'dirty' || creatingDefaultRef.current) return;
    const timer = setTimeout(() => {
      void persistCurrentWorkbook();
    }, 800);
    return () => clearTimeout(timer);
  }, [autoSave, persistCurrentWorkbook, saveStatus, sheets, workbookName, activeSheetId]);

  const markDirty = () => {
    setSaveStatus((prev) => (prev === 'saving' ? 'dirty' : 'dirty'));
  };

  const updateActiveRows = (updater: (prev: string[][]) => string[][]) => {
    setSheets((prev) =>
      prev.map((s) => (s.id === activeSheet?.id ? { ...s, rows: updater(s.rows) } : s))
    );
    markDirty();
  };

  const setCellValue = (r: number, c: number, val: string) => {
    updateActiveRows((prev) =>
      prev.map((row, ri) => (ri === r ? row.map((cell, ci) => (ci === c ? val : cell)) : row))
    );
  };

  const addRow = () => {
    updateActiveRows((prev) => [...prev, Array.from({ length: colCount || 5 }, () => '')]);
  };

  const addColumn = () => {
    updateActiveRows((prev) => prev.map((r) => [...r, '']));
  };

  const cleanData = () => {
    let beforeCount = rows.length;
    let afterCount = rows.length;
    updateActiveRows((prev) => {
      const seen = new Set<string>();
      const cleaned: string[][] = [];
      prev.forEach((row, idx) => {
        const trimmed = row.map((c) => c.trim().replace(/\s{2,}/g, ' '));
        if (idx === 0) {
          cleaned.push(trimmed);
          return;
        }
        const key = trimmed.join('|').toLowerCase();
        if (trimmed.every((v) => v === '') || seen.has(key)) return;
        seen.add(key);
        cleaned.push(trimmed);
      });
      afterCount = cleaned.length;
      return cleaned;
    });
    setStatusMsg(`Cleaned whitespace, blanks, and duplicate rows (${beforeCount} → ${afterCount} rows).`);
  };

  const handleCreateFromTemplate = async (templateId: string) => {
    if (creatingDefaultRef.current) return;
    creatingDefaultRef.current = true;
    try {
      const payload = makeDefaultWorkbookFromTemplate(templateId, currency);
      const res = await workApi.createWorkbook(payload);
      const created = res.workbook;
      const nextList = [created, ...savedList];
      setSavedList(nextList);
      onWorkbooksChange(nextList);
      selectWorkbook(created);
      setStatusMsg(`Created & saved new workbook "${created.name}".`);
    } catch (err) {
      setSaveStatus('error');
      setErrorMsg((err as Error).message || 'Could not create workbook.');
    } finally {
      creatingDefaultRef.current = false;
    }
  };

  const handleAddWorksheet = () => {
    const newId = makeLocalId('sheet');
    const newSheet: SavedWorksheet = {
      id: newId,
      name: `Sheet ${sheets.length + 1}`,
      rows: [
        ['Column A', 'Column B', 'Column C', 'Column D'],
        ['', '', '', ''],
        ['', '', '', ''],
        ['', '', '', ''],
      ],
    };
    const nextSheets = [...sheets, newSheet];
    setSheets(nextSheets);
    setActiveSheetId(newId);
    setSelected({ r: 0, c: 0 });
    markDirty();
  };

  const handleCommitRenameSheet = (sheetId: string) => {
    const clean = renameSheetDraft.trim().replace(/[\\/?*[\]:]/g, ' ').slice(0, 31);
    if (clean) {
      setSheets((prev) => prev.map((s) => (s.id === sheetId ? { ...s, name: clean } : s)));
      markDirty();
    }
    setRenamingSheetId(null);
  };

  const handleDeleteWorksheet = (sheetId: string) => {
    if (sheets.length <= 1) return;
    const nextSheets = sheets.filter((s) => s.id !== sheetId);
    setSheets(nextSheets);
    if (activeSheetId === sheetId) {
      setActiveSheetId(nextSheets[0].id);
      setSelected({ r: 0, c: 0 });
    }
    markDirty();
  };

  const handleDeleteWorkbook = async () => {
    if (!activeWorkbookId) return;
    setErrorMsg('');
    try {
      await workApi.deleteWorkbook(activeWorkbookId);
      const remaining = savedList.filter((w) => w.id !== activeWorkbookId);
      setSavedList(remaining);
      onWorkbooksChange(remaining);
      setConfirmDeleteWb(false);
      if (remaining.length > 0) {
        selectWorkbook(remaining[0]);
      } else {
        setActiveWorkbookId(null);
        setExpectedUpdatedAt(undefined);
        setLastSavedAt(null);
        setSaveStatus('idle');
        const fresh = makeDefaultWorkbookFromTemplate(EXCEL_TEMPLATES[0].id, currency);
        setWorkbookName(fresh.name);
        setSheets(fresh.sheets);
        setActiveSheetId(fresh.activeSheetId);
      }
      setStatusMsg('Workbook deleted.');
    } catch (err) {
      setErrorMsg((err as Error).message || 'Failed to delete workbook.');
    }
  };

  const handleReloadActiveWorkbook = async () => {
    if (!activeWorkbookId) return;
    setErrorMsg('');
    try {
      const { workbook } = await workApi.getWorkbook(activeWorkbookId);
      const next = savedList.map((w) => (w.id === workbook.id ? workbook : w));
      setSavedList(next);
      onWorkbooksChange(next);
      selectWorkbook(workbook);
    } catch (err) {
      setErrorMsg((err as Error).message || 'Failed to reload workbook.');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    try {
      const imported = await importSpreadsheetFile(file);
      const newId = makeLocalId('sheet');
      const nextSheet: SavedWorksheet = {
        id: newId,
        name: imported.sheetName.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Imported',
        rows: imported.rows,
      };
      const nextSheets = [...sheets, nextSheet];
      setSheets(nextSheets);
      setActiveSheetId(newId);
      setSelected({ r: 0, c: 0 });
      markDirty();
      setStatusMsg(`Imported "${file.name}" into new tab "${nextSheet.name}" (${imported.rows.length} rows). Save to persist.`);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      e.target.value = '';
    }
  };

  const handleExportXlsx = () => {
    try {
      downloadXlsxFormulaWorkbook(
        `${workbookName.toLowerCase().replace(/\s+/g, '-') || 'workbook'}.xlsx`,
        sheets.map((s) => ({ name: s.name, rows: s.rows }))
      );
      setStatusMsg(`Exported "${workbookName}.xlsx" with ${sheets.length} worksheet(s) and preserved formulas.`);
      setErrorMsg('');
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleExportCsv = () => {
    const sheetTitle = activeSheet?.name || 'sheet';
    downloadCsv(
      `${sheetTitle.toLowerCase().replace(/\s+/g, '-')}.csv`,
      evaluated.map((row) => row.map((c) => (c.error ? c.error : c.value ?? '')))
    );
    setStatusMsg(`Exported evaluated values from "${sheetTitle}" as CSV.`);
  };

  const activeRaw = rows[selected.r]?.[selected.c] ?? '';
  const activeEval = evaluated[selected.r]?.[selected.c];
  const activeRef = `${colIndexToLetter(selected.c)}${selected.r + 1}`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-[#1E2736]">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Excel &amp; Data Studio
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Multi-worksheet workbooks saved privately to your account. Edit real formulas (IF, SUMIF, COUNTIF, XLOOKUP, SUM, AVERAGE) and import/export .xlsx &amp; .csv.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => void handleImportFile(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#2A3548] dark:bg-[#141A24] dark:text-slate-200 whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            Import CSV/XLSX
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#2A3548] dark:bg-[#141A24] dark:text-slate-200 whitespace-nowrap"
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
            Export XLSX
          </button>
        </div>
      </div>

      {/* Workbook Persistence Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-[#1E2736] dark:bg-[#11161F]">
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          <select
            aria-label="Saved workbooks"
            value={activeWorkbookId || ''}
            onChange={(e) => {
              const target = savedList.find((w) => w.id === e.target.value);
              if (target) selectWorkbook(target);
            }}
            className="max-w-[210px] rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          >
            {savedList.length === 0 ? (
              <option value="">Unsaved draft</option>
            ) : (
              savedList.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.sheets.length} {w.sheets.length === 1 ? 'sheet' : 'sheets'})
                </option>
              ))
            )}
          </select>

          <input
            type="text"
            aria-label="Workbook name"
            value={workbookName}
            onChange={(e) => {
              setWorkbookName(e.target.value);
              markDirty();
            }}
            placeholder="Workbook name"
            className="min-w-[160px] flex-1 max-w-[240px] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
          />

          <button
            type="button"
            disabled={saveStatus === 'saving'}
            onClick={() => void persistCurrentWorkbook()}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
          >
            {saveStatus === 'saving' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            {activeWorkbookId ? 'Save' : 'Save New Workbook'}
          </button>

          {activeWorkbookId && !confirmDeleteWb && (
            <button
              type="button"
              onClick={() => setConfirmDeleteWb(true)}
              aria-label="Delete active workbook"
              title="Delete active workbook"
              className="rounded-md border border-slate-200 p-1.5 text-slate-500 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:hover:bg-rose-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          {confirmDeleteWb && (
            <div className="inline-flex items-center gap-1.5 text-xs">
              <span className="text-rose-600 dark:text-rose-400">Delete?</span>
              <button
                type="button"
                onClick={() => void handleDeleteWorkbook()}
                className="rounded bg-rose-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-rose-700"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteWb(false)}
                className="rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-600 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoSave}
              onChange={(e) => {
                setAutoSave(e.target.checked);
                markDirty();
              }}
              className="accent-blue-600"
            />
            Auto-save
          </label>

          {saveStatus === 'saving' && (
            <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400">
              <Loader2 className="h-3 w-3 animate-spin" />
              Saving to server...
            </span>
          )}
          {saveStatus === 'dirty' && (
            <span className="font-medium text-amber-600 dark:text-amber-400">Unsaved changes</span>
          )}
          {saveStatus === 'saved' && lastSavedAt && (
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 tabular-nums">
              <Check className="h-3 w-3" />
              Saved {new Date(lastSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          )}
          {saveStatus === 'error' && (
            <span className="font-medium text-rose-600 dark:text-rose-400">Save failed</span>
          )}
          {saveStatus === 'conflict' && (
            <button
              type="button"
              onClick={() => void handleReloadActiveWorkbook()}
              className="font-medium text-amber-700 underline dark:text-amber-300"
            >
              Conflict — Reload latest
            </button>
          )}
        </div>
      </div>

      {/* Create New Workbook from Template */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[11px] font-medium text-slate-500">New from template:</span>
        {EXCEL_TEMPLATES.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            onClick={() => void handleCreateFromTemplate(tpl.id)}
            className="rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200 dark:bg-[#171D28] dark:text-slate-300 dark:hover:bg-[#1F2736] whitespace-nowrap"
          >
            + {tpl.name}
          </button>
        ))}
      </div>

      {statusMsg && (
        <div className="rounded-md border border-emerald-300/70 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* Formula Bar & Actions */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-[#1E2736] dark:bg-[#11161F]">
        <span className="w-12 shrink-0 rounded bg-slate-100 px-2 py-1 text-center font-mono text-xs font-semibold text-slate-700 dark:bg-[#1A2230] dark:text-slate-200">
          {activeRef}
        </span>
        <span className="font-mono text-xs text-slate-400">fx</span>
        <input
          type="text"
          aria-label="Formula bar"
          value={activeRaw}
          onChange={(e) => setCellValue(selected.r, selected.c, e.target.value)}
          placeholder="Enter value or formula starting with = (e.g. =SUM(D2:D6))"
          className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
        />
        <button
          type="button"
          onClick={addRow}
          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 whitespace-nowrap"
        >
          <Plus className="h-3 w-3" />
          Row
        </button>
        <button
          type="button"
          onClick={addColumn}
          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 whitespace-nowrap"
        >
          <Plus className="h-3 w-3" />
          Col
        </button>
        <button
          type="button"
          onClick={cleanData}
          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 whitespace-nowrap"
        >
          <Sparkles className="h-3 w-3" />
          Clean Data
        </button>
      </div>

      {/* Live Formula Evaluation Grid */}
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-[#1E2736] dark:bg-[#11161F]">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 dark:bg-[#0E131B]">
              <th className="w-10 border-b border-r border-slate-200 px-2 py-1.5 text-center font-mono text-[10px] text-slate-400 dark:border-[#1E2736]">
                #
              </th>
              {Array.from({ length: colCount }, (_, c) => (
                <th
                  key={c}
                  className="min-w-[115px] border-b border-r border-slate-200 px-2 py-1.5 text-center font-mono text-[10px] font-semibold text-slate-500 last:border-r-0 dark:border-[#1E2736]"
                >
                  {colIndexToLetter(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>
                <td className="border-b border-r border-slate-200 bg-slate-50 px-2 py-1.5 text-center font-mono text-[10px] tabular-nums text-slate-400 dark:border-[#1E2736] dark:bg-[#0E131B]">
                  {r + 1}
                </td>
                {Array.from({ length: colCount }, (_, c) => {
                  const isSel = selected.r === r && selected.c === c;
                  const ev = evaluated[r]?.[c];
                  const isNum = typeof ev?.value === 'number';
                  return (
                    <td
                      key={c}
                      onClick={() => setSelected({ r, c })}
                      className={`border-b border-r border-slate-200 px-2.5 py-1.5 last:border-r-0 cursor-cell dark:border-[#1E2736] ${
                        isSel
                          ? 'bg-blue-500/10 ring-1 ring-inset ring-blue-500'
                          : r === 0
                          ? 'bg-slate-50/70 font-semibold dark:bg-[#141A24]'
                          : 'hover:bg-slate-50 dark:hover:bg-[#161C27]'
                      } ${isNum ? 'text-right font-mono tabular-nums' : 'text-left'} ${
                        ev?.error ? 'text-rose-600 font-mono font-semibold dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {ev?.display || ''}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>

        {/* Multi-Worksheet Tab Bar */}
        <div className="flex flex-wrap items-center gap-1 border-t border-slate-200 bg-slate-50 px-2 py-1.5 dark:border-[#1E2736] dark:bg-[#0E131B]">
          {sheets.map((s) => {
            const isActive = s.id === activeSheet?.id;
            if (renamingSheetId === s.id) {
              return (
                <div key={s.id} className="inline-flex items-center gap-1 rounded bg-white px-1.5 py-0.5 ring-1 ring-blue-500 dark:bg-[#171D28]">
                  <input
                    autoFocus
                    value={renameSheetDraft}
                    onChange={(e) => setRenameSheetDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCommitRenameSheet(s.id);
                      if (e.key === 'Escape') setRenamingSheetId(null);
                    }}
                    className="w-28 bg-transparent text-xs outline-none text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => handleCommitRenameSheet(s.id)}
                    aria-label="Confirm sheet name"
                    className="text-emerald-600"
                  >
                    <Check className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenamingSheetId(null)}
                    aria-label="Cancel rename"
                    className="text-slate-400"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            }
            return (
              <div
                key={s.id}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs ${
                  isActive
                    ? 'bg-white font-semibold text-blue-700 shadow-xs ring-1 ring-slate-200 dark:bg-[#1A2434] dark:text-blue-300 dark:ring-[#2B374D]'
                    : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-[#171F2C]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveSheetId(s.id);
                    setSelected({ r: 0, c: 0 });
                    markDirty();
                  }}
                  className="whitespace-nowrap"
                >
                  {s.name}
                </button>
                {isActive && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingSheetId(s.id);
                        setRenameSheetDraft(s.name);
                      }}
                      aria-label={`Rename ${s.name}`}
                      className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <Pencil className="h-2.5 w-2.5" />
                    </button>
                    {sheets.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteWorksheet(s.id)}
                        aria-label={`Delete ${s.name}`}
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })}
          <button
            type="button"
            onClick={handleAddWorksheet}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-[#171F2C] whitespace-nowrap"
          >
            <Plus className="h-3 w-3" />
            Add Sheet
          </button>
        </div>
      </div>

      {activeEval?.error && (
        <div className="rounded-md border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
          Cell <strong className="font-mono">{activeRef}</strong> returned <strong>{activeEval.error}</strong>. Check cell references, division by zero, or unmatched quotes/parentheses in{' '}
          <span className="font-mono">{activeRaw}</span>.
        </div>
      )}

      {errorCells.length > 0 && (
        <div className="text-xs text-amber-700 dark:text-amber-300">
          Formula check: {errorCells.length} error cell(s) detected ({errorCells.map((e) => `${e.ref}: ${e.error}`).join(', ')}).
        </div>
      )}

      {/* Formula Reference Guide */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Formula Reference &amp; Practice Guide</h3>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {FORMULA_GUIDE.map((f) => (
            <div key={f.fn} className="rounded-lg border border-slate-200 bg-white p-3.5 dark:border-[#1E2736] dark:bg-[#11161F]">
              <div className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">{f.fn}</div>
              <div className="mt-1 rounded bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-800 dark:bg-[#0E131B] dark:text-slate-200">
                {f.syntax}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{f.explanation}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
