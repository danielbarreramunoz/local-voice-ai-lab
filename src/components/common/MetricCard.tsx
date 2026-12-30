import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

export interface MetricCardProps {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: 'accent' | 'blue' | 'amber' | 'rose' | 'neutral';
  testId?: string;
  className?: string;
}

const toneBar: Record<NonNullable<MetricCardProps['tone']>, string> = {
  accent: 'bg-accent',
  blue: 'bg-blue',
  amber: 'bg-amber',
  rose: 'bg-rose',
  neutral: 'bg-line-strong',
};

const toneIcon: Record<NonNullable<MetricCardProps['tone']>, string> = {
  accent: 'text-accent bg-accent/10 border-accent/20',
  blue: 'text-blue bg-blue/10 border-blue/20',
  amber: 'text-amber bg-amber/10 border-amber/20',
  rose: 'text-rose bg-rose/10 border-rose/20',
  neutral: 'text-muted bg-panel-2 border-line',
};

export function MetricCard({
  label,
  value,
  hint,
  icon,
  tone = 'neutral',
  testId,
  className,
}: MetricCardProps) {
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-2xl border border-line bg-panel/90 p-5 shadow-[0_18px_50px_-34px_rgba(0,0,0,0.9)]',
        className,
      )}
      data-testid={testId}
    >
      <span className={cn('absolute inset-x-0 top-0 h-px opacity-70', toneBar[tone])} />
      <div className="flex items-start justify-between gap-3">
        <p className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-faint">
          {label}
        </p>
        {icon ? (
          <span
            className={cn(
              'flex size-8 shrink-0 items-center justify-center rounded-lg border',
              toneIcon[tone],
            )}
          >
            {icon}
          </span>
        ) : null}
      </div>
      <div className="mt-3 text-2xl font-semibold tracking-tight text-ink tabular-nums">{value}</div>
      {hint ? <div className="mt-1.5 text-xs leading-relaxed text-muted">{hint}</div> : null}
    </div>
  );
}
