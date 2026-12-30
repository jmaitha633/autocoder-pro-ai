import { Columns2, LayoutPanelLeft, Maximize2, Minimize2 } from 'lucide-react';
import type { WorkspaceLayoutMode } from '../types/ide';

interface WorkspaceLayoutBarProps {
  mode: WorkspaceLayoutMode;
  onChange: (mode: WorkspaceLayoutMode) => void;
}

const LAYOUT_OPTIONS: Array<{
  id: WorkspaceLayoutMode;
  label: string;
  shortLabel: string;
  title: string;
  Icon: typeof LayoutPanelLeft;
}> = [
  {
    id: 'normal',
    label: 'Normal',
    shortLabel: 'Normal',
    title: 'Show all panels (Normal IDE workspace)',
    Icon: LayoutPanelLeft,
  },
  {
    id: 'expanded',
    label: 'Expanded',
    shortLabel: 'Expand',
    title: 'Hide sidebars and collapse bottom panel for more editor space',
    Icon: Maximize2,
  },
  {
    id: 'split',
    label: 'Split',
    shortLabel: 'Split',
    title: 'Side-by-side Code Editor and Live Preview',
    Icon: Columns2,
  },
  {
    id: 'fullscreen',
    label: 'Full Screen',
    shortLabel: 'Full',
    title: 'Full-screen Editor (Ctrl+Shift+F or F11, Esc to exit)',
    Icon: Maximize2,
  },
];

export function WorkspaceLayoutBar({ mode, onChange }: WorkspaceLayoutBarProps) {
  return (
    <div
      className="hidden md:flex items-center rounded-md bg-slate-100 p-0.5 dark:bg-[#151C27]"
      role="group"
      aria-label="Workspace layout mode"
    >
      {LAYOUT_OPTIONS.map((opt) => {
        const active = mode === opt.id;
        const Icon = opt.id === 'fullscreen' && active ? Minimize2 : opt.Icon;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id === 'fullscreen' && active ? 'normal' : opt.id)}
            title={opt.title}
            aria-pressed={active}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
              active
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#243044] dark:text-white'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Icon className="h-3 w-3" />
            <span className="hidden xl:inline">{opt.label}</span>
            <span className="xl:hidden">{opt.shortLabel}</span>
          </button>
        );
      })}
    </div>
  );
}
