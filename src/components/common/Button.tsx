import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { Icon, type IconName } from './Icon';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'subtle';
export type ButtonSize = 'sm' | 'md' | 'lg';

export const buttonBaseClass =
  'inline-flex select-none items-center justify-center whitespace-nowrap font-medium transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  iconFilled?: boolean;
  loading?: boolean;
  children?: ReactNode;
}

export const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-accent-ink border border-accent hover:bg-accent-strong hover:border-accent-strong shadow-[0_0_24px_-8px_rgba(110,240,194,0.55)]',
  secondary:
    'bg-panel-2 text-ink border border-line-strong hover:border-accent/60 hover:bg-panel-3',
  ghost: 'bg-transparent text-muted border border-transparent hover:bg-panel-2 hover:text-ink',
  danger:
    'bg-rose/10 text-rose border border-rose/35 hover:bg-rose/20 hover:border-rose/60',
  subtle: 'bg-panel-2/70 text-muted border border-line hover:text-ink hover:bg-panel-3',
};

export const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs gap-1.5 rounded-lg',
  md: 'h-10 px-4 text-sm gap-2 rounded-xl',
  lg: 'h-12 px-5 text-sm gap-2.5 rounded-xl',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  iconFilled = false,
  loading = false,
  children,
  className,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        buttonBaseClass,
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...rest}
    >
      {loading ? (
        <span
          className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
          aria-hidden="true"
        />
      ) : icon ? (
        <Icon name={icon} size={size === 'sm' ? 14 : 16} filled={iconFilled} />
      ) : null}
      {children}
    </button>
  );
}
