import type { WiseAiDepth } from '../../types';
import { DEPTH_OPTIONS } from './constants';

interface CleanwiseAiDepthSelectorProps {
  depth: WiseAiDepth;
  onChangeDepth: (depth: WiseAiDepth) => void;
}

export function CleanwiseAiDepthSelector({
  depth,
  onChangeDepth,
}: CleanwiseAiDepthSelectorProps) {
  return (
    <div className="px-4 py-2 bg-slate-50/90 dark:bg-[#091526]/80 border-b border-slate-200 dark:border-slate-800/70 flex items-center justify-between gap-2 shrink-0">
      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
        Explanation Depth
      </span>
      <div
        role="group"
        aria-label="Explanation depth level"
        className="inline-flex rounded-lg bg-slate-200/70 dark:bg-[#07111F] p-0.5 border border-slate-200 dark:border-slate-800"
      >
        {DEPTH_OPTIONS.map((opt) => {
          const active = depth === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              title={opt.hint}
              aria-pressed={active}
              onClick={() => onChangeDepth(opt.id)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-white dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-400/35 shadow-xs dark:shadow-none'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#0B192C] dark:hover:text-slate-200 border border-transparent'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
