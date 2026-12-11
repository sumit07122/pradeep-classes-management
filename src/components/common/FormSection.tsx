import React from "react";

export interface FormSectionProps {
  title: string;
  description?: string;
  stepNumber?: number | string;
  badge?: string;
  children: React.ReactNode;
  className?: string;
}

export const FormSection: React.FC<FormSectionProps> = ({
  title,
  description,
  stepNumber,
  badge,
  children,
  className = "",
}) => {
  return (
    <section
      className={`rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0d1626]/70 p-4 space-y-3.5 ${className}`}
    >
      <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-200/70 dark:border-slate-800">
        <div className="flex items-start gap-2.5 min-w-0">
          {stepNumber !== undefined && (
            <span className="w-6 h-6 rounded-lg bg-[#16466f] dark:bg-blue-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums mt-0.5">
              {stepNumber}
            </span>
          )}
          <div className="min-w-0">
            <h4 className="text-xs sm:text-sm font-extrabold text-[#102f50] dark:text-slate-100 font-['Manrope']">
              {title}
            </h4>
            {description && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {description}
              </p>
            )}
          </div>
        </div>
        {badge && (
          <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-[#16466f] dark:text-blue-300 text-[10px] font-bold uppercase tracking-wider shrink-0">
            {badge}
          </span>
        )}
      </div>
      {children}
    </section>
  );
};
