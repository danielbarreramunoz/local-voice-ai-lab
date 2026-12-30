import { cn } from '../../lib/cn';

export interface ProgressBarProps {
  /** 0..100; null para estado indeterminado. */
  value: number | null;
  label?: string;
  className?: string;
}

export function ProgressBar({ value, label, className }: ProgressBarProps) {
  const clamped = value === null ? null : Math.max(0, Math.min(100, value));
  return (
    <div className={cn('space-y-1.5', className)}>
      {label ? (
        <div className="flex items-center justify-between gap-3 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
          <span>{label}</span>
          {clamped !== null ? <span className="tabular-nums text-ink">{Math.round(clamped)}%</span> : null}
        </div>
      ) : null}
      <div
        className="relative h-1.5 overflow-hidden rounded-full bg-panel-3"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped ?? undefined}
      >
        {clamped === null ? (
          <span className="lab-progress-indeterminate absolute inset-y-0 w-1/3 rounded-full bg-accent/80" />
        ) : (
          <span
            className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-accent/70 to-accent transition-[width] duration-200"
            style={{ width: `${clamped}%` }}
          />
        )}
      </div>
    </div>
  );
}
