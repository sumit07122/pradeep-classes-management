import React from "react";
import type { LucideIcon } from "lucide-react";

export interface RemarkStripItem {
  icon: LucideIcon;
  label: string;
  value?: string;
  onClick?: () => void;
}

export interface RemarkStripProps {
  left: RemarkStripItem;
  right: RemarkStripItem;
}

export const RemarkStrip: React.FC<RemarkStripProps> = ({ left, right }) => {
  const LeftIcon = left.icon;
  const RightIcon = right.icon;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-slate-800 bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={left.onClick}
        className="flex items-center gap-2.5 px-4 py-3 min-h-[48px] text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 transition min-w-0"
      >
        <span className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
          <LeftIcon size={14} />
        </span>
        <div className="min-w-0 text-xs truncate">
          <span className="font-bold text-slate-800 dark:text-slate-100">{left.label}</span>
          {left.value && (
            <span className="ml-1.5 text-slate-500 dark:text-slate-400 font-semibold">{left.value}</span>
          )}
        </div>
      </button>

      <button
        type="button"
        onClick={right.onClick}
        className="flex items-center gap-2.5 px-4 py-3 min-h-[48px] text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 transition min-w-0"
      >
        <span className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
          <RightIcon size={14} />
        </span>
        <div className="min-w-0 text-xs truncate">
          <span className="font-bold text-slate-800 dark:text-slate-100">{right.label}</span>
          {right.value && (
            <span className="ml-1.5 text-slate-500 dark:text-slate-400 font-semibold">{right.value}</span>
          )}
        </div>
      </button>
    </div>
  );
};
