import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

export type BadgeTone = 'primary' | 'success' | 'neutral' | 'amber' | 'danger';

export interface BadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}

const toneClasses: Record<BadgeTone, string> = {
  primary: 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]',
  success: 'bg-green-50 text-[#16A34A] border-green-200',
  neutral: 'bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0]',
  amber: 'bg-amber-50 text-amber-700 border-amber-200',
  danger: 'bg-red-50 text-red-700 border-red-200',
};

export function Badge({ tone = 'neutral', children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        toneClasses[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
