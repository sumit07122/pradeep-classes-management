import React from "react";
import { ChevronRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export interface LauncherTile {
  id: string;
  label: string;
  icon: LucideIcon;
  iconBgClass?: string;
  iconColorClass?: string;
  badgeCount?: number;
  onClick: () => void;
}

export interface LauncherSectionCardProps {
  title: string;
  icon: LucideIcon;
  actionLabel?: string;
  onActionClick?: () => void;
  items: LauncherTile[];
}

export const LauncherSectionCard: React.FC<LauncherSectionCardProps> = ({
  title,
  icon: SectionIcon,
  actionLabel = "View More",
  onActionClick,
  items,
}) => {
  return (
    <section className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 sm:p-5 space-y-3.5 h-full">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-[#16466f] dark:text-blue-300 flex items-center justify-center shrink-0">
            <SectionIcon size={18} />
          </span>
          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 tracking-tight truncate font-['Manrope']">
            {title}
          </h3>
        </div>
        {onActionClick && (
          <button
            type="button"
            onClick={onActionClick}
            className="inline-flex items-center gap-0.5 px-2.5 py-1.5 rounded-lg text-xs font-bold text-[#16466f] dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-[#102f50] dark:hover:text-blue-300 transition whitespace-nowrap shrink-0"
          >
            <span>{actionLabel}</span>
            <ChevronRight size={14} />
          </button>
        )}
      </div>

      <div className="grid grid-cols-4 gap-2 sm:gap-3">
        {items.map((item) => {
          const TileIcon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className="group flex flex-col items-center justify-start gap-2 p-2 sm:p-2.5 min-h-[76px] rounded-xl border border-transparent hover:border-slate-200/80 dark:hover:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/70 active:scale-95 transition text-center"
            >
              <div
                className={`relative w-11 h-11 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center transition-colors ${
                  item.iconBgClass || "bg-indigo-50 dark:bg-indigo-950/60"
                } ${item.iconColorClass || "text-[#16466f] dark:text-blue-300"}`}
              >
                <TileIcon size={20} />
                {typeof item.badgeCount === "number" && item.badgeCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center leading-none border-2 border-white dark:border-slate-900 tabular-nums">
                    {item.badgeCount > 9 ? "9+" : item.badgeCount}
                  </span>
                )}
              </div>
              <span className="text-[11px] sm:text-xs font-semibold text-slate-700 dark:text-slate-200 leading-snug line-clamp-2">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
