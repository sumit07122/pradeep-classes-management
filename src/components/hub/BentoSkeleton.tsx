import React from "react";

export const BentoSkeleton: React.FC = () => {
  return (
    <div className="space-y-4 max-w-7xl mx-auto animate-pulse">
      {/* Greeting & Pill Bar Skeleton */}
      <div className="flex items-center justify-between gap-2">
        <div className="space-y-1.5">
          <div className="h-5 w-44 rounded-lg bg-slate-200 dark:bg-slate-800" />
          <div className="h-3 w-32 rounded bg-slate-200/80 dark:bg-slate-800/70" />
        </div>
        <div className="flex gap-2">
          <div className="h-7 w-20 rounded-full bg-slate-200 dark:bg-slate-800" />
          <div className="h-7 w-24 rounded-full bg-slate-200 dark:bg-slate-800" />
        </div>
      </div>

      {/* Bento Row 1: Hero + Dual KPIs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-100 dark:border-slate-800 p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
            <div className="space-y-2">
              <div className="h-5 w-36 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-5 w-24 rounded-full bg-slate-200 dark:bg-slate-800" />
              <div className="h-3 w-28 rounded bg-slate-200/80 dark:bg-slate-800/70" />
            </div>
          </div>
          <div className="w-20 h-20 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
        </div>

        <div className="lg:col-span-5 grid grid-cols-2 gap-3">
          <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-100 dark:border-slate-800 p-4 space-y-3">
            <div className="flex justify-between">
              <div className="w-9 h-9 rounded-full bg-slate-200 dark:bg-slate-800" />
              <div className="h-6 w-14 rounded bg-slate-200 dark:bg-slate-800" />
            </div>
            <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800" />
            <div className="h-3 w-20 rounded bg-slate-200/80 dark:bg-slate-800/70" />
          </div>
          <div className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-100 dark:border-slate-800 p-4 space-y-3">
            <div className="flex justify-between">
              <div className="w-9 h-9 rounded-full bg-slate-200 dark:bg-slate-800" />
              <div className="h-6 w-16 rounded bg-slate-200 dark:bg-slate-800" />
            </div>
            <div className="flex justify-between items-center pt-1">
              <div className="h-3 w-16 rounded bg-slate-200/80 dark:bg-slate-800/70" />
              <div className="h-6 w-14 rounded-full bg-slate-200 dark:bg-slate-800" />
            </div>
          </div>
        </div>
      </div>

      {/* Remark Strip Skeleton */}
      <div className="h-11 rounded-xl bg-white dark:bg-[#111c2e] border border-slate-100 dark:border-slate-800" />

      {/* 3-Column Bento Launchers Skeleton */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {[1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="bg-white dark:bg-[#111c2e] rounded-2xl border border-slate-100 dark:border-slate-800 p-4 space-y-4"
          >
            <div className="flex justify-between items-center">
              <div className="h-5 w-32 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-4 w-16 rounded bg-slate-200 dark:bg-slate-800" />
            </div>
            <div className="grid grid-cols-4 gap-3">
              {[1, 2, 3, 4].map((tile) => (
                <div key={tile} className="flex flex-col items-center gap-1.5">
                  <div className="w-11 h-11 rounded-xl bg-slate-200 dark:bg-slate-800" />
                  <div className="h-2.5 w-12 rounded bg-slate-200/80 dark:bg-slate-800/70" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
