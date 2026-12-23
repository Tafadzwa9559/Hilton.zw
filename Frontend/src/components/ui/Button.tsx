import type { ButtonHTMLAttributes } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface SharedButtonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
}

export interface ButtonProps
  extends SharedButtonProps,
    ButtonHTMLAttributes<HTMLButtonElement> {
  isLoading?: boolean;
}

export interface ButtonLinkProps extends SharedButtonProps, LinkProps {}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-[#2563EB] text-white hover:bg-[#1E40AF] active:bg-[#1E40AF] shadow-xs border border-transparent',
  secondary:
    'bg-[#EFF6FF] text-[#1E40AF] hover:bg-[#DBEAFE] border border-[#BFDBFE]/60',
  outline:
    'bg-white text-[#0F172A] hover:bg-[#F8FAFC] border border-[#E2E8F0] shadow-2xs',
  ghost:
    'bg-transparent text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] border border-transparent',
  danger:
    'bg-white text-red-600 hover:bg-red-50 border border-red-200',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'min-h-[40px] sm:min-h-[36px] px-3 xs:px-3.5 py-2 text-sm rounded-lg gap-1.5',
  md: 'min-h-[44px] px-4 sm:px-4.5 py-2.5 text-sm rounded-lg gap-2',
  lg: 'min-h-[48px] px-5 sm:px-6 py-3 text-sm xs:text-base rounded-xl gap-2',
};

function getButtonClassName(
  variant: ButtonVariant,
  size: ButtonSize,
  fullWidth?: boolean,
  className?: string,
) {
  return cn(
    'inline-flex items-center justify-center text-center font-medium leading-tight transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] disabled:opacity-50 disabled:cursor-not-allowed select-none max-w-full',
    variantClasses[variant],
    sizeClasses[size],
    fullWidth && 'w-full',
    className,
  );
}

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  isLoading = false,
  disabled,
  className,
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || isLoading}
      className={getButtonClassName(variant, size, fullWidth, className)}
      {...props}
    >
      {isLoading && <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className,
  children,
  ...props
}: ButtonLinkProps) {
  return (
    <Link className={getButtonClassName(variant, size, fullWidth, className)} {...props}>
      {children}
    </Link>
  );
}
