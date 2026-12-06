import React from "react";
import type { LucideIcon } from "lucide-react";

export interface DualKpiRowProps {
  left: {
    icon: LucideIcon;
    title: string;
    valueText: string;
    progressPercent?: number;
    footerLeft?: string;
    footerRight?: string;
    onClick?: () => void;
  };
  right: {
    icon: LucideIcon;
    primaryLabel: string;
    primaryValue: string;
    secondaryLabel: string;
    secondaryValue: string;
    dueLabel: string;
    dueValue: string;
    ctaLabel: string;
    onCtaClick: () => void;
  };
}

export const DualKpiRow: React.FC<DualKpiRowProps> = ({ left, right }) => {
  const LeftIcon = left.icon;
  const RightIcon = right.icon;
  const clampedProgress = Math.max(0, Math.min(100, left.progressPercent ?? 0));

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 h-full">
      {/* Left KPI Card: Progress / Attendance */}
      <div
        onClick={left.onClick}
        role={left.onClick ? "button" : undefined}
        tabIndex={left.onClick ? 0 : undefined}
        onKeyDown={
          left.onClick
            ? (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  left.onClick?.();
                }
              }
            : undefined
        }
        className={`bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 flex flex-col justify-between gap-3 transition-all duration-200 ease-out hover:scale-[1.02] hover:shadow-md ${
          left.onClick
            ? "cursor-pointer active:scale-[0.99] hover:border-[#16466f]/50 dark:hover:border-blue-500/60"
            : "hover:border-slate-300 dark:hover:border-slate-700"
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#16466f] dark:text-blue-300 flex items-center justify-center shrink-0">
            <LeftIcon size={19} />
          </div>
          <div className="text-right min-w-0">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">
              {left.title}
            </div>
            <div className="text-lg sm:text-xl font-extrabold text-[#102f50] dark:text-slate-100 tabular-nums leading-tight mt-0.5">
              {left.valueText}
            </div>
          </div>
        </div>

        <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-[#16466f] dark:bg-blue-500 rounded-full transition-all duration-300"
            style={{ width: `${clampedProgress}%` }}
          />
        </div>

        {(left.footerLeft || left.footerRight) && (
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="text-slate-600 dark:text-slate-300 font-medium truncate">{left.footerLeft}</span>
            <span className="text-emerald-700 dark:text-emerald-400 font-bold tabular-nums shrink-0">
              {left.footerRight}
            </span>
          </div>
        )}
      </div>

      {/* Right KPI Card: Totals + Pay/Action CTA */}
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 flex flex-col justify-between gap-3 transition-all duration-200 ease-out hover:scale-[1.02] hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
            <RightIcon size={19} />
          </div>
          <div className="grid grid-cols-2 gap-2 flex-1 min-w-0 text-right">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                {right.primaryLabel}
              </div>
              <div className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 tabular-nums truncate mt-0.5">
                {right.primaryValue}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                {right.secondaryLabel}
              </div>
              <div className="text-sm sm:text-base font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums truncate mt-0.5">
                {right.secondaryValue}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="text-xs min-w-0 truncate">
            <span className="text-slate-600 dark:text-slate-400 font-medium">{right.dueLabel} </span>
            <span className="text-rose-600 dark:text-rose-400 font-extrabold tabular-nums">{right.dueValue}</span>
          </div>
          <button
            type="button"
            onClick={right.onCtaClick}
            className="min-h-[40px] sm:min-h-0 sm:h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs font-bold shadow-sm transition whitespace-nowrap shrink-0"
          >
            {right.ctaLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
