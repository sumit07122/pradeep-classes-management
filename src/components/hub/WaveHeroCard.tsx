import React from "react";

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
    default: "text-slate-700 font-bold",
    success: "text-emerald-600 font-extrabold",
    danger: "text-rose-600 font-extrabold",
    accent: "text-sky-600 font-extrabold",
  };

  return (
    <section className="relative bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden px-3.5 py-3.5 sm:p-4 h-full flex flex-col justify-center">
      {/* Subtle decorative bottom blue wave matching modern app hero */}
      <svg
        viewBox="0 0 400 44"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="absolute bottom-0 inset-x-0 w-full h-7 sm:h-9 pointer-events-none opacity-80"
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

      <div className="relative z-10 flex items-center justify-between gap-3">
        {/* Left: Avatar + Identity */}
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="relative shrink-0">
            {onAvatarClick ? (
              <button
                type="button"
                onClick={onAvatarClick}
                title="Update photo"
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden border-2 border-slate-200 bg-slate-100 flex items-center justify-center shadow-sm hover:ring-2 hover:ring-blue-400 transition"
              >
                {avatarUrl ? (
                  <img src={avatarUrl} alt={title} className="w-full h-full object-cover" />
                ) : (
                  <span className="text-base sm:text-xl font-extrabold text-[#16466f]">
                    {avatarFallback}
                  </span>
                )}
              </button>
            ) : (
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden border-2 border-slate-200 bg-slate-100 flex items-center justify-center shadow-sm">
                {avatarUrl ? (
                  <img src={avatarUrl} alt={title} className="w-full h-full object-cover" />
                ) : (
                  <span className="text-base sm:text-xl font-extrabold text-[#16466f]">
                    {avatarFallback}
                  </span>
                )}
              </div>
            )}
            {isOnline && (
              <span className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white shadow-sm" />
            )}
          </div>

          <div className="min-w-0 space-y-1">
            <h2 className="text-sm sm:text-lg font-extrabold text-slate-900 leading-tight truncate uppercase">
              {title}
            </h2>
            <div>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-blue-600 text-white text-[10px] sm:text-xs font-bold shadow-xs max-w-full truncate">
                {badgeText}
              </span>
            </div>
            <div className="space-y-0.5 pt-0.5">
              {metaLines.map((line) => (
                <p key={line.label} className="text-[11px] sm:text-xs text-slate-600 truncate">
                  <span className="font-semibold text-slate-700">{line.label} : </span>
                  <span className={toneClasses[line.tone || "default"]}>{line.value}</span>
                </p>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Legend + Donut */}
        {(donut || rightLegend.length > 0) && (
          <div className="flex flex-col items-center justify-center pl-3 border-l border-slate-100 shrink-0 gap-1.5">
            {rightLegend.length > 0 && (
              <div className="flex items-center gap-2.5 text-[11px] font-bold text-slate-700">
                {rightLegend.map((item) => (
                  <span key={item.label} className="inline-flex items-center gap-1 whitespace-nowrap">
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
