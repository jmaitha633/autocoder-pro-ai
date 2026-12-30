import { useState } from 'react';
import { Download, Plus, Trash2 } from 'lucide-react';
import { downloadCsv, downloadTextFile, downloadXlsxWorkbook } from '../../lib/xlsxClient';
import type { CadBomItem, CadProjectNote, WorkIncomeState } from '../../types/work';

interface CadEngineeringViewProps {
  state: WorkIncomeState;
  onUpdate: (patch: Partial<WorkIncomeState>) => Promise<void>;
}

export function CadEngineeringView({ state, onUpdate }: CadEngineeringViewProps) {
  // Ohm's law & power calculators (real engineering math)
  const [voltage, setVoltage] = useState('230');
  const [powerW, setPowerW] = useState('1500');
  const [powerFactor, setPowerFactor] = useState('0.9');
  const [phase, setPhase] = useState<'single' | 'three'>('single');
  const [diagram, setDiagram] = useState<'lighting' | 'solar' | 'divider'>('lighting');

  // BOM form
  const [bomProject, setBomProject] = useState('Distribution Board Rev 1');
  const [partNo, setPartNo] = useState('');
  const [desc, setDesc] = useState('');
  const [spec, setSpec] = useState('');
  const [qty, setQty] = useState('1');
  const [unitCost, setUnitCost] = useState('');
  const [supplier, setSupplier] = useState('');

  // Technical note form
  const [noteTitle, setNoteTitle] = useState('');
  const [noteDiscipline, setNoteDiscipline] = useState<CadProjectNote['discipline']>('electrical');
  const [noteSummary, setNoteSummary] = useState('');
  const [noteCalc, setNoteCalc] = useState('');

  const V = Math.max(1, Number(voltage) || 230);
  const P = Math.max(0, Number(powerW) || 0);
  const pf = Math.min(1, Math.max(0.1, Number(powerFactor) || 1));
  const currentA = phase === 'single' ? P / (V * pf) : P / (Math.sqrt(3) * V * pf);
  const suggestedBreaker = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100].find((b) => b >= currentA * 1.25) || 100;
  const cableMm2 =
    suggestedBreaker <= 10 ? '1.5' : suggestedBreaker <= 16 ? '2.5' : suggestedBreaker <= 25 ? '4.0' : suggestedBreaker <= 32 ? '6.0' : suggestedBreaker <= 50 ? '10.0' : '16.0';
  const resistanceOhm = currentA > 0 ? V / currentA : 0;

  const bomTotal = state.cadBom.reduce((s, item) => s + item.quantity * item.unitCost, 0);

  const handleAddBom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!desc.trim()) return;
    const item: CadBomItem = {
      id: `bom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      projectTitle: bomProject.trim() || 'CAD Project',
      partNumber: partNo.trim() || `PN-${state.cadBom.length + 1}`,
      description: desc.trim(),
      spec: spec.trim(),
      quantity: Math.max(1, Number(qty) || 1),
      unit: 'pcs',
      unitCost: Math.max(0, Number(unitCost) || 0),
      supplier: supplier.trim(),
    };
    await onUpdate({ cadBom: [item, ...state.cadBom] });
    setPartNo('');
    setDesc('');
    setSpec('');
    setUnitCost('');
    setSupplier('');
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim()) return;
    const item: CadProjectNote = {
      id: `cad-${Date.now()}`,
      title: noteTitle.trim(),
      discipline: noteDiscipline,
      summary: noteSummary.trim(),
      calculations: noteCalc.trim(),
      inPortfolio: false,
      updatedAt: new Date().toISOString(),
    };
    await onUpdate({ cadNotes: [item, ...state.cadNotes] });
    setNoteTitle('');
    setNoteSummary('');
    setNoteCalc('');
  };

  const exportBomXlsx = () => {
    downloadXlsxWorkbook('cad-bill-of-materials.xlsx', [
      {
        name: 'Bill of Materials',
        rows: [
          ['Project', 'Part #', 'Description', 'Specification', 'Qty', 'Unit Cost', 'Line Total', 'Supplier'],
          ...state.cadBom.map((b) => [
            b.projectTitle,
            b.partNumber,
            b.description,
            b.spec,
            b.quantity,
            b.unitCost,
            b.quantity * b.unitCost,
            b.supplier,
          ]),
          ['', '', '', '', '', 'Grand Total', bomTotal, ''],
        ],
      },
    ]);
  };

  const exportReport = () => {
    const md = [
      `# Engineering & Technical Report`,
      `Generated: ${new Date().toISOString().slice(0, 10)}`,
      ``,
      `## Load Calculation Reference`,
      `- System: ${phase === 'single' ? 'Single-phase' : 'Three-phase'} ${V} V AC`,
      `- Load Power: ${P} W (PF ${pf})`,
      `- Design Current: ${currentA.toFixed(2)} A`,
      `- Indicative Breaker (125% rule): ${suggestedBreaker} A (confirm with local code & derating)`,
      `- Indicative Copper Cable: ${cableMm2} mm²`,
      ``,
      `## Bill of Materials (${state.cadBom.length} items, Total ${state.currency} ${bomTotal.toFixed(2)})`,
      ...state.cadBom.map((b) => `- [${b.partNumber}] ${b.description} (${b.spec}) × ${b.quantity} = ${(b.quantity * b.unitCost).toFixed(2)}`),
      ``,
      `## Technical Notes`,
      ...state.cadNotes.map((n) => `### ${n.title} (${n.discipline})\n${n.summary}\n${n.calculations}\n`),
    ].join('\n');
    downloadTextFile('engineering-technical-report.md', md, 'text/markdown;charset=utf-8');
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-[#1E2736]">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            CAD &amp; Engineering Studio
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Electrical load calculations, schematic wiring reference diagrams, Bill of Materials (BOM), and technical report export. Note: does not directly control external AutoCAD/SolidWorks binaries.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              downloadCsv('cad-bom.csv', [
                ['Project', 'Part #', 'Description', 'Spec', 'Qty', 'Unit Cost', 'Total', 'Supplier'],
                ...state.cadBom.map((b) => [b.projectTitle, b.partNumber, b.description, b.spec, b.quantity, b.unitCost, b.quantity * b.unitCost, b.supplier]),
              ])
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#2A3548] dark:bg-[#141A24] dark:text-slate-200 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            BOM CSV
          </button>
          <button
            type="button"
            onClick={exportBomXlsx}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#2A3548] dark:bg-[#141A24] dark:text-slate-200 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            BOM XLSX
          </button>
          <button
            type="button"
            onClick={exportReport}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export Report
          </button>
        </div>
      </div>

      {/* Calculator + Schematic Reference */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-5 rounded-lg border border-slate-200 bg-white p-4 space-y-4 dark:border-[#1E2736] dark:bg-[#11161F]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Electrical Load &amp; Breaker Reference Calculator
          </h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-slate-500">Phase</span>
              <select
                value={phase}
                onChange={(e) => setPhase(e.target.value as 'single' | 'three')}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
              >
                <option value="single">Single-Phase AC</option>
                <option value="three">Three-Phase AC</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Voltage (V)</span>
              <input
                type="number"
                min="12"
                value={voltage}
                onChange={(e) => setVoltage(e.target.value)}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Load Power (W)</span>
              <input
                type="number"
                min="0"
                value={powerW}
                onChange={(e) => setPowerW(e.target.value)}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Power Factor</span>
              <input
                type="number"
                min="0.1"
                max="1"
                step="0.05"
                value={powerFactor}
                onChange={(e) => setPowerFactor(e.target.value)}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-xs dark:border-[#1A2230]">
            <div>
              <div className="text-[11px] text-slate-500">Load Current</div>
              <div className="font-mono text-base font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                {currentA.toFixed(2)} A
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Equiv. Impedance</div>
              <div className="font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {resistanceOhm.toFixed(1)} Ω
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Ref. Breaker (125%)</div>
              <div className="font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {suggestedBreaker} A MCB
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Ref. Copper Cable</div>
              <div className="font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {cableMm2} mm²
              </div>
            </div>
          </div>
          <p className="text-[10px] text-slate-500">
            Educational reference only. Always verify cable ampacity, voltage drop, ambient derating, and local wiring codes with a licensed engineer.
          </p>
        </div>

        {/* Inline SVG Wiring Diagram Reference */}
        <div className="xl:col-span-7 rounded-lg border border-slate-200 bg-white p-4 space-y-3 dark:border-[#1E2736] dark:bg-[#11161F]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Wiring &amp; Circuit Reference Diagram</h3>
            <div className="flex items-center rounded-md bg-slate-100 p-0.5 text-[11px] dark:bg-[#171D28]">
              {(
                [
                  ['lighting', 'Lighting MCB'],
                  ['solar', 'Solar DC-AC'],
                  ['divider', 'Voltage Divider'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDiagram(id)}
                  className={`rounded px-2.5 py-1 font-medium whitespace-nowrap ${
                    diagram === id ? 'bg-white text-slate-900 shadow-xs dark:bg-[#243044] dark:text-white' : 'text-slate-500'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-slate-50 p-4 dark:border-[#1E2736] dark:bg-[#0B0F17]">
            <svg viewBox="0 0 640 200" className="w-full h-44" role="img" aria-label="Circuit reference schematic">
              {diagram === 'lighting' && (
                <g stroke="currentColor" className="text-slate-700 dark:text-slate-200" fill="none" strokeWidth="2">
                  <rect x="20" y="65" width="90" height="70" rx="6" className="fill-white dark:fill-[#141A24]" />
                  <text x="65" y="96" textAnchor="middle" className="fill-slate-800 dark:fill-slate-100 stroke-none text-[11px] font-mono">{V}V AC</text>
                  <text x="65" y="114" textAnchor="middle" className="fill-slate-500 stroke-none text-[9px]">Supply</text>
                  <line x1="110" y1="85" x2="185" y2="85" stroke="#dc2626" />
                  <rect x="185" y="68" width="95" height="34" rx="4" className="fill-white dark:fill-[#141A24]" />
                  <text x="232" y="89" textAnchor="middle" className="fill-slate-800 dark:fill-slate-100 stroke-none text-[10px] font-mono">MCB {suggestedBreaker}A</text>
                  <line x1="280" y1="85" x2="355" y2="85" stroke="#dc2626" />
                  <circle cx="362" cy="85" r="5" className="fill-amber-400 stroke-amber-600" />
                  <line x1="367" y1="83" x2="405" y2="68" stroke="#d97706" />
                  <circle cx="410" cy="85" r="5" className="fill-amber-400 stroke-amber-600" />
                  <text x="386" y="110" textAnchor="middle" className="fill-slate-500 stroke-none text-[9px]">Switch</text>
                  <line x1="415" y1="85" x2="480" y2="85" stroke="#dc2626" />
                  <circle cx="510" cy="100" r="28" className="fill-white dark:fill-[#141A24]" />
                  <line x1="490" y1="80" x2="530" y2="120" />
                  <line x1="530" y1="80" x2="490" y2="120" />
                  <text x="510" y="148" textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 stroke-none text-[10px] font-mono">{P}W Load</text>
                  <line x1="110" y1="120" x2="480" y2="120" stroke="#2563eb" />
                  <text x="295" y="138" textAnchor="middle" className="fill-blue-600 dark:fill-blue-400 stroke-none text-[9px] font-mono">Neutral ({cableMm2} mm² Cu)</text>
                </g>
              )}
              {diagram === 'solar' && (
                <g stroke="currentColor" className="text-slate-700 dark:text-slate-200" fill="none" strokeWidth="2">
                  <rect x="20" y="60" width="110" height="80" rx="6" className="fill-white dark:fill-[#141A24]" />
                  <text x="75" y="96" textAnchor="middle" className="fill-slate-800 dark:fill-slate-100 stroke-none text-[11px] font-mono">PV Array</text>
                  <text x="75" y="114" textAnchor="middle" className="fill-slate-500 stroke-none text-[9px]">DC Input</text>
                  <line x1="130" y1="100" x2="185" y2="100" stroke="#d97706" />
                  <rect x="185" y="60" width="110" height="80" rx="6" className="fill-white dark:fill-[#141A24]" />
                  <text x="240" y="96" textAnchor="middle" className="fill-slate-800 dark:fill-slate-100 stroke-none text-[11px] font-mono">MPPT Ctrl</text>
                  <text x="240" y="114" textAnchor="middle" className="fill-slate-500 stroke-none text-[9px]">DC Fuse</text>
                  <line x1="295" y1="100" x2="350" y2="100" stroke="#2563eb" />
                  <rect x="350" y="60" width="110" height="80" rx="6" className="fill-white dark:fill-[#141A24]" />
                  <text x="405" y="96" textAnchor="middle" className="fill-slate-800 dark:fill-slate-100 stroke-none text-[11px] font-mono">Inverter</text>
                  <text x="405" y="114" textAnchor="middle" className="fill-slate-500 stroke-none text-[9px]">DC → {V}V AC</text>
                  <line x1="460" y1="100" x2="515" y2="100" stroke="#dc2626" />
                  <rect x="515" y="60" width="105" height="80" rx="6" className="fill-white dark:fill-[#141A24]" />
                  <text x="567" y="96" textAnchor="middle" className="fill-slate-800 dark:fill-slate-100 stroke-none text-[11px] font-mono">AC Panel</text>
                  <text x="567" y="114" textAnchor="middle" className="fill-slate-500 stroke-none text-[9px]">MCB {suggestedBreaker}A</text>
                </g>
              )}
              {diagram === 'divider' && (
                <g stroke="currentColor" className="text-slate-700 dark:text-slate-200" fill="none" strokeWidth="2">
                  <line x1="120" y1="30" x2="300" y2="30" />
                  <text x="90" y="34" textAnchor="middle" className="fill-slate-800 dark:fill-slate-100 stroke-none text-[11px] font-mono">Vin</text>
                  <line x1="300" y1="30" x2="300" y2="50" />
                  <rect x="275" y="50" width="50" height="40" rx="3" className="fill-white dark:fill-[#141A24]" />
                  <text x="300" y="74" textAnchor="middle" className="fill-slate-800 dark:fill-slate-100 stroke-none text-[11px] font-mono">R1</text>
                  <line x1="300" y1="90" x2="300" y2="115" />
                  <line x1="300" y1="102" x2="430" y2="102" stroke="#2563eb" />
                  <text x="485" y="106" textAnchor="middle" className="fill-blue-600 dark:fill-blue-400 stroke-none text-[11px] font-mono">Vout = Vin·R2/(R1+R2)</text>
                  <rect x="275" y="115" width="50" height="40" rx="3" className="fill-white dark:fill-[#141A24]" />
                  <text x="300" y="139" textAnchor="middle" className="fill-slate-800 dark:fill-slate-100 stroke-none text-[11px] font-mono">R2</text>
                  <line x1="300" y1="155" x2="300" y2="178" />
                  <line x1="120" y1="178" x2="300" y2="178" />
                  <text x="90" y="182" textAnchor="middle" className="fill-slate-500 stroke-none text-[10px] font-mono">GND</text>
                </g>
              )}
            </svg>
          </div>
        </div>
      </div>

      {/* Bill of Materials */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Bill of Materials ({state.cadBom.length})
          </h3>
          <span className="font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">
            Total: {state.currency} {bomTotal.toFixed(2)}
          </span>
        </div>
        <form
          onSubmit={handleAddBom}
          className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-4 lg:grid-cols-8 dark:border-[#1E2736] dark:bg-[#11161F]"
        >
          <input value={bomProject} onChange={(e) => setBomProject(e.target.value)} placeholder="Project" className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
          <input value={partNo} onChange={(e) => setPartNo(e.target.value)} placeholder="Part #" className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
          <input required value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Component" className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
          <input value={spec} onChange={(e) => setSpec(e.target.value)} placeholder="Spec / Rating" className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
          <input type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="Qty" className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
          <input type="number" min="0" step="0.01" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} placeholder="Unit cost" className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
          <input value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Supplier" className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
          <button type="submit" className="inline-flex items-center justify-center gap-1 rounded bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-700">
            <Plus className="h-3 w-3" /> Add
          </button>
        </form>
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-[#1E2736] dark:bg-[#11161F]">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500 dark:border-[#1E2736]">
                <th className="px-3 py-2">Part #</th>
                <th className="px-3 py-2">Description</th>
                <th className="px-3 py-2">Spec</th>
                <th className="px-3 py-2 text-right">Qty</th>
                <th className="px-3 py-2 text-right">Unit Cost</th>
                <th className="px-3 py-2 text-right">Total</th>
                <th className="px-3 py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1A2230]">
              {state.cadBom.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-slate-500">
                    No BOM items added yet.
                  </td>
                </tr>
              ) : (
                state.cadBom.map((b) => (
                  <tr key={b.id}>
                    <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-400">{b.partNumber}</td>
                    <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">{b.description}</td>
                    <td className="px-3 py-2 text-slate-500">{b.spec || '—'}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{b.quantity}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{b.unitCost.toFixed(2)}</td>
                    <td className="px-3 py-2 text-right font-mono font-medium tabular-nums">{(b.quantity * b.unitCost).toFixed(2)}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => void onUpdate({ cadBom: state.cadBom.filter((x) => x.id !== b.id) })}
                        className="text-slate-400 hover:text-rose-600"
                        aria-label={`Remove ${b.description}`}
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

      {/* Technical Documentation & Calculations */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Technical Documentation &amp; Exercises</h3>
        <form onSubmit={handleAddNote} className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-12 dark:border-[#1E2736] dark:bg-[#11161F]">
          <input required value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} placeholder="Drawing / Report title" className="sm:col-span-3 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
          <select value={noteDiscipline} onChange={(e) => setNoteDiscipline(e.target.value as CadProjectNote['discipline'])} className="sm:col-span-2 rounded border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100">
            <option value="electrical">Electrical</option>
            <option value="mechanical">Mechanical</option>
            <option value="technical_drawing">Technical Drawing</option>
            <option value="report">Technical Report</option>
          </select>
          <input value={noteSummary} onChange={(e) => setNoteSummary(e.target.value)} placeholder="Summary / scope" className="sm:col-span-3 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
          <input value={noteCalc} onChange={(e) => setNoteCalc(e.target.value)} placeholder="Key calculation / formula" className="sm:col-span-3 rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-100" />
          <button type="submit" className="sm:col-span-1 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700">Save</button>
        </form>
        {state.cadNotes.length > 0 && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {state.cadNotes.map((n) => (
              <div key={n.id} className="rounded-lg border border-slate-200 bg-white p-4 space-y-1.5 dark:border-[#1E2736] dark:bg-[#11161F]">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{n.title}</div>
                    <div className="text-[10px] capitalize text-slate-500">{n.discipline.replace('_', ' ')}</div>
                  </div>
                  <button type="button" onClick={() => void onUpdate({ cadNotes: state.cadNotes.filter((x) => x.id !== n.id) })} className="text-slate-400 hover:text-rose-600" aria-label={`Delete ${n.title}`}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                {n.summary && <p className="text-xs text-slate-600 dark:text-slate-400">{n.summary}</p>}
                {n.calculations && <pre className="rounded bg-slate-50 p-2 font-mono text-[11px] text-slate-800 whitespace-pre-wrap dark:bg-[#0E131B] dark:text-slate-200">{n.calculations}</pre>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
