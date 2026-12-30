import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/cn';
import {
  buttonBaseClass,
  sizeClasses,
  variantClasses,
  type ButtonSize,
  type ButtonVariant,
} from './Button';
import { Icon, type IconName } from './Icon';

export interface LinkButtonProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  iconFilled?: boolean;
  children?: ReactNode;
}

export function LinkButton({
  variant = 'secondary',
  size = 'md',
  icon,
  iconFilled = false,
  children,
  className,
  ...rest
}: LinkButtonProps) {
  return (
    <a
      className={cn(buttonBaseClass, variantClasses[variant], sizeClasses[size], className)}
      {...rest}
    >
      {icon ? <Icon name={icon} size={size === 'sm' ? 14 : 16} filled={iconFilled} /> : null}
      {children}
    </a>
  );
}
