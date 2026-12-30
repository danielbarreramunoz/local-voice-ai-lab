import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

export type BadgeTone =
  | 'neutral'
  | 'accent'
  | 'blue'
  | 'amber'
  | 'rose'
  | 'violet'
  | 'danger';

const toneClasses: Record<BadgeTone, string> = {
  neutral: 'border-line-strong/70 bg-panel-2 text-muted',
  accent: 'border-accent/30 bg-accent/10 text-accent',
  blue: 'border-blue/30 bg-blue/10 text-blue',
  amber: 'border-amber/30 bg-amber/10 text-amber',
  rose: 'border-rose/30 bg-rose/10 text-rose',
  violet: 'border-violet/30 bg-violet/10 text-violet',
  danger: 'border-danger/35 bg-danger/10 text-danger',
};

export interface BadgeProps {
  children: ReactNode;
  tone?: BadgeTone;
  dot?: boolean;
  pulse?: boolean;
  className?: string;
  testId?: string;
}

export function Badge({ children, tone = 'neutral', dot = false, pulse = false, className, testId }: BadgeProps) {
  return (
    <span
      data-testid={testId}
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.12em]',
        toneClasses[tone],
        className,
      )}
    >
      {dot ? (
        <span
          className={cn('size-1.5 rounded-full bg-current', pulse && 'animate-pulse')}
          aria-hidden="true"
        />
      ) : null}
      {children}
    </span>
  );
}
