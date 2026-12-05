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
    <div className="grid grid-cols-2 divide-x divide-slate-100 bg-white rounded-xl border border-slate-100 shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={left.onClick}
        className="flex items-center gap-2 px-3 py-2.5 text-left hover:bg-slate-50 transition min-w-0"
      >
        <span className="w-6 h-6 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
          <LeftIcon size={13} />
        </span>
        <div className="min-w-0 text-[11px] sm:text-xs truncate">
          <span className="font-bold text-slate-700">{left.label}</span>
          {left.value && (
            <span className="ml-1 text-slate-500 font-semibold">{left.value}</span>
          )}
        </div>
      </button>

      <button
        type="button"
        onClick={right.onClick}
        className="flex items-center gap-2 px-3 py-2.5 text-left hover:bg-slate-50 transition min-w-0"
      >
        <span className="w-6 h-6 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
          <RightIcon size={13} />
        </span>
        <div className="min-w-0 text-[11px] sm:text-xs truncate">
          <span className="font-bold text-slate-700">{right.label}</span>
          {right.value && (
            <span className="ml-1 text-slate-500 font-semibold">{right.value}</span>
          )}
        </div>
      </button>
    </div>
  );
};
