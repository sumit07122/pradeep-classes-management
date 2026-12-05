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
    <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-3 sm:p-4 space-y-3 h-full">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-slate-100 text-[#16466f] flex items-center justify-center shrink-0">
            <SectionIcon size={17} />
          </span>
          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight truncate">
            {title}
          </h3>
        </div>
        {onActionClick && (
          <button
            type="button"
            onClick={onActionClick}
            className="inline-flex items-center gap-0.5 text-xs font-bold text-[#16466f] hover:text-blue-700 transition shrink-0"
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
              className="group flex flex-col items-center justify-start gap-1.5 p-1.5 sm:p-2.5 rounded-xl hover:bg-slate-50 active:scale-95 transition text-center"
            >
              <div
                className={`relative w-11 h-11 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105 ${
                  item.iconBgClass || "bg-indigo-50"
                } ${item.iconColorClass || "text-[#16466f]"}`}
              >
                <TileIcon size={20} />
                {typeof item.badgeCount === "number" && item.badgeCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-extrabold flex items-center justify-center leading-none border border-white tabular-nums">
                    {item.badgeCount > 9 ? "9+" : item.badgeCount}
                  </span>
                )}
              </div>
              <span className="text-[11px] sm:text-xs font-semibold text-slate-700 leading-tight line-clamp-2">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
