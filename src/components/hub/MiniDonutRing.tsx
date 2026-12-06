import React from "react";

export interface DonutSegment {
  value: number;
  color: string;
  label?: string;
}

export interface MiniDonutRingProps {
  segments: DonutSegment[];
  centerLabel: string;
  size?: number;
  strokeWidth?: number;
}

export const MiniDonutRing: React.FC<MiniDonutRingProps> = ({
  segments,
  centerLabel,
  size = 86,
  strokeWidth = 12,
}) => {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const safeSegments = segments.map((s) => ({
    ...s,
    value: Number.isFinite(s.value) && s.value > 0 ? s.value : 0,
  }));
  const total = safeSegments.reduce((sum, s) => sum + s.value, 0);

  let cumulativeOffset = 0;

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0 select-none"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--ring-track, #e2e8f0)"
          className="stroke-slate-200 dark:stroke-slate-800"
          strokeWidth={strokeWidth}
        />
        {total > 0 &&
          safeSegments.map((seg, idx) => {
            if (seg.value <= 0) return null;
            const dashLength = (seg.value / total) * circumference;
            const dashArray = `${dashLength} ${Math.max(0, circumference - dashLength)}`;
            const dashOffset = -cumulativeOffset;
            cumulativeOffset += dashLength;
            return (
              <circle
                key={seg.label || idx}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={strokeWidth}
                strokeDasharray={dashArray}
                strokeDashoffset={dashOffset}
                strokeLinecap="butt"
              />
            );
          })}
      </svg>
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100 tracking-tight">
          {centerLabel}
        </span>
      </div>
    </div>
  );
};
