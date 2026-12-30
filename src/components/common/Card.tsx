import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

export interface CardProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  id?: string;
}

export function Card({
  title,
  subtitle,
  actions,
  icon,
  children,
  className,
  bodyClassName,
  id,
}: CardProps) {
  const hasHeader = Boolean(title || subtitle || actions);
  return (
    <section
      id={id}
      className={cn(
        'overflow-hidden rounded-2xl border border-line bg-panel/90 shadow-[0_18px_60px_-36px_rgba(0,0,0,0.9)] backdrop-blur-sm',
        className,
      )}
    >
      {hasHeader ? (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line/80 px-5 py-4">
          <div className="flex min-w-0 items-start gap-3">
            {icon ? <div className="mt-0.5 text-accent">{icon}</div> : null}
            <div className="min-w-0">
              {title ? (
                <h2 className="text-sm font-semibold tracking-tight text-ink">{title}</h2>
              ) : null}
              {subtitle ? (
                <p className="mt-1 text-xs leading-relaxed text-muted">{subtitle}</p>
              ) : null}
            </div>
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}
      <div className={cn('p-5', bodyClassName)}>{children}</div>
    </section>
  );
}
