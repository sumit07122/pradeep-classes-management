import React from "react";
import type { LucideIcon } from "lucide-react";

export interface StatCardProps {
  title: string;
  value: string | number;
  delta?: string;
  note?: string;
  icon: LucideIcon;
  tone?: "blue" | "violet" | "green" | "amber" | "rose";
}

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  delta,
  note,
  icon: Icon,
  tone = "blue",
}) => {
  const toneClasses = {
    blue: "bg-[#eaf2fa] text-[#376e9f] dark:bg-blue-950/60 dark:text-blue-300",
    violet: "bg-[#f0edfb] text-[#7965ba] dark:bg-violet-950/60 dark:text-violet-300",
    green: "bg-[#e9f6ef] text-[#39946a] dark:bg-emerald-950/60 dark:text-emerald-300",
    amber: "bg-[#fff5e4] text-[#c18a2e] dark:bg-amber-950/60 dark:text-amber-300",
    rose: "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
  };

  return (
    <div className="bg-white dark:bg-[#111c2e] border border-[#e8edf2] dark:border-slate-800 rounded-xl p-4 shadow-sm transition-all duration-200 ease-out hover:scale-[1.02] hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700 relative overflow-hidden">
      <div className="flex items-center justify-between text-[#788899] dark:text-slate-400 text-xs">
        <span className="font-semibold uppercase tracking-wider text-[10px]">{title}</span>
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${toneClasses[tone]}`}>
          <Icon size={17} />
        </div>
      </div>
      <div className="font-extrabold text-2xl tracking-tight text-[#1c3045] dark:text-slate-100 my-2 font-['Manrope']">
        {value}
      </div>
      {(delta || note) && (
        <div className="flex items-center gap-1.5 text-[11px]">
          {delta && <b className="text-emerald-600 dark:text-emerald-400 font-bold">{delta}</b>}
          {note && <span className="text-[#a0aab5] dark:text-slate-400">{note}</span>}
        </div>
      )}
    </div>
  );
};
