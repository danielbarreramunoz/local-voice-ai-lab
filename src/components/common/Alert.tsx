import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { Icon, type IconName } from './Icon';

type AlertTone = 'error' | 'warning' | 'info' | 'success';

const styles: Record<AlertTone, { wrapper: string; icon: IconName; iconClass: string }> = {
  error: {
    wrapper: 'border-danger/35 bg-danger/10 text-ink',
    icon: 'alert',
    iconClass: 'text-danger',
  },
  warning: {
    wrapper: 'border-amber/35 bg-amber/10 text-ink',
    icon: 'alert',
    iconClass: 'text-amber',
  },
  info: {
    wrapper: 'border-blue/30 bg-blue/10 text-ink',
    icon: 'info',
    iconClass: 'text-blue',
  },
  success: {
    wrapper: 'border-accent/30 bg-accent/10 text-ink',
    icon: 'check',
    iconClass: 'text-accent',
  },
};

export interface AlertProps {
  tone?: AlertTone;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function Alert({ tone = 'info', title, children, action, className }: AlertProps) {
  const style = styles[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn('flex items-start gap-3 rounded-xl border px-4 py-3 text-sm', style.wrapper, className)}
    >
      <Icon name={style.icon} size={17} className={cn('mt-0.5 shrink-0', style.iconClass)} />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-medium text-ink">{title}</p> : null}
        {children ? <div className={cn('text-sm leading-relaxed text-muted', title ? 'mt-0.5' : null)}>{children}</div> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
