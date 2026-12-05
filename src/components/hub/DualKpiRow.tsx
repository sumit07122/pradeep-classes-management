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
    <div className="grid grid-cols-2 gap-3">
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
        className={`bg-white rounded-2xl border border-slate-100 shadow-sm p-3 sm:p-4 flex flex-col justify-between gap-2.5 ${
          left.onClick ? "cursor-pointer hover:border-blue-200 transition" : ""
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <LeftIcon size={18} />
          </div>
          <div className="text-right min-w-0">
            <div className="text-[11px] sm:text-xs font-medium text-slate-500 truncate">
              {left.title}
            </div>
            <div className="text-sm sm:text-lg font-extrabold text-blue-700 tabular-nums">
              {left.valueText}
            </div>
          </div>
        </div>

        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-blue-600 rounded-full transition-all duration-300"
            style={{ width: `${clampedProgress}%` }}
          />
        </div>

        {(left.footerLeft || left.footerRight) && (
          <div className="flex items-center justify-between text-[11px] sm:text-xs gap-1">
            <span className="text-slate-600 font-medium truncate">{left.footerLeft}</span>
            <span className="text-emerald-600 font-bold tabular-nums shrink-0">
              {left.footerRight}
            </span>
          </div>
        )}
      </div>

      {/* Right KPI Card: Totals + Pay/Action CTA */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-3 sm:p-4 flex flex-col justify-between gap-2.5">
        <div className="flex items-start gap-2">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <RightIcon size={18} />
          </div>
          <div className="grid grid-cols-2 gap-1.5 flex-1 min-w-0 text-right">
            <div className="min-w-0">
              <div className="text-[10px] sm:text-[11px] text-slate-500 truncate">
                {right.primaryLabel}
              </div>
              <div className="text-xs sm:text-sm font-extrabold text-slate-900 tabular-nums truncate">
                {right.primaryValue}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[10px] sm:text-[11px] text-slate-500 truncate">
                {right.secondaryLabel}
              </div>
              <div className="text-xs sm:text-sm font-extrabold text-emerald-600 tabular-nums truncate">
                {right.secondaryValue}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-1.5 pt-0.5">
          <div className="text-[11px] sm:text-xs min-w-0 truncate">
            <span className="text-slate-600 font-medium">{right.dueLabel} </span>
            <span className="text-rose-600 font-extrabold tabular-nums">{right.dueValue}</span>
          </div>
          <button
            type="button"
            onClick={right.onCtaClick}
            className="px-3 py-1 rounded-full bg-emerald-500 hover:bg-emerald-600 active:scale-95 text-white text-[11px] sm:text-xs font-extrabold shadow-sm transition shrink-0"
          >
            {right.ctaLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
