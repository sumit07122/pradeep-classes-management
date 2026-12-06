import React from "react";
import { sanitizeSafeUrl } from "../../utils/sanitize";

export interface HeroMetaLine {
  label: string;
  value: string;
  tone?: "default" | "success" | "danger" | "accent";
}

export interface HeroLegendItem {
  label: string;
  value: number | string;
  dotColor: string;
}

export interface WaveHeroCardProps {
  avatarUrl?: string | null;
  avatarFallback: string;
  isOnline?: boolean;
  title: string;
  badgeText: string;
  metaLines: HeroMetaLine[];
  rightLegend?: HeroLegendItem[];
  donut?: React.ReactNode;
  onAvatarClick?: () => void;
}

export const WaveHeroCard: React.FC<WaveHeroCardProps> = ({
  avatarUrl,
  avatarFallback,
  isOnline = true,
  title,
  badgeText,
  metaLines,
  rightLegend = [],
  donut,
  onAvatarClick,
}) => {
  const toneClasses: Record<NonNullable<HeroMetaLine["tone"]>, string> = {
    default: "text-slate-700 dark:text-slate-200 font-bold",
    success: "text-emerald-600 dark:text-emerald-400 font-extrabold",
    danger: "text-rose-600 dark:text-rose-400 font-extrabold",
    accent: "text-sky-600 dark:text-sky-400 font-extrabold",
  };

  return (
    <section className="relative bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden px-4 py-4 sm:p-5 h-full flex flex-col justify-center">
      {/* Subtle decorative bottom blue wave matching modern app hero */}
      <svg
        viewBox="0 0 400 44"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="absolute bottom-0 inset-x-0 w-full h-7 sm:h-9 pointer-events-none opacity-80 dark:opacity-25"
      >
        <path
          d="M0,26 C90,4 220,44 400,14 L400,44 L0,44 Z"
          fill="#dbeafe"
        />
        <path
          d="M0,34 C130,14 270,44 400,24 L400,44 L0,44 Z"
          fill="#3b82f6"
          fillOpacity="0.32"
        />
      </svg>

      <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
        {/* Left: Avatar + Identity */}
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <div className="relative shrink-0">
            {onAvatarClick ? (
              <button
                type="button"
                onClick={onAvatarClick}
                title="Update photo"
                className="w-14 h-14 sm:w-20 sm:h-20 rounded-full overflow-hidden border-2 border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center shadow-sm hover:ring-2 hover:ring-[#16466f] dark:hover:ring-blue-400 active:scale-95 transition"
              >
                {avatarUrl && sanitizeSafeUrl(avatarUrl) !== "#" ? (
                  <img src={sanitizeSafeUrl(avatarUrl)} alt={title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                ) : (
                  <span className="text-base sm:text-xl font-extrabold text-[#16466f] dark:text-blue-300">
                    {avatarFallback}
                  </span>
                )}
              </button>
            ) : (
              <div className="w-14 h-14 sm:w-20 sm:h-20 rounded-full overflow-hidden border-2 border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center shadow-sm">
                {avatarUrl && sanitizeSafeUrl(avatarUrl) !== "#" ? (
                  <img src={sanitizeSafeUrl(avatarUrl)} alt={title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                ) : (
                  <span className="text-base sm:text-xl font-extrabold text-[#16466f] dark:text-blue-300">
                    {avatarFallback}
                  </span>
                )}
              </div>
            )}
            {isOnline && (
              <span className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-900 shadow-sm" />
            )}
          </div>

          <div className="min-w-0 space-y-1.5">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 leading-tight truncate font-['Manrope'] uppercase">
              {title}
            </h2>
            <div>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-blue-600 text-white text-[10px] sm:text-xs font-bold shadow-sm max-w-full truncate">
                {badgeText}
              </span>
            </div>
            <div className="space-y-0.5 pt-0.5">
              {metaLines.map((line) => (
                <p key={line.label} className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 truncate">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">{line.label} : </span>
                  <span className={toneClasses[line.tone || "default"]}>{line.value}</span>
                </p>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Legend + Donut */}
        {(donut || rightLegend.length > 0) && (
          <div className="flex flex-row sm:flex-col items-center justify-between sm:justify-center pt-3 sm:pt-0 sm:pl-3 border-t sm:border-t-0 sm:border-l border-slate-100 dark:border-slate-800 shrink-0 gap-2 sm:gap-1.5">
            {rightLegend.length > 0 && (
              <div className="flex items-center gap-3 sm:gap-2.5 text-xs sm:text-[11px] font-bold text-slate-700 dark:text-slate-300">
                {rightLegend.map((item) => (
                  <span key={item.label} className="inline-flex items-center gap-1.5 sm:gap-1 whitespace-nowrap">
                    <span
                      className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
                      style={{ backgroundColor: item.dotColor }}
                    />
                    <span>
                      {item.label}: {item.value}
                    </span>
                  </span>
                ))}
              </div>
            )}
            {donut}
          </div>
        )}
      </div>
    </section>
  );
};
