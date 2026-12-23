import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

export interface PageHeaderProps {
  title: ReactNode;
  description?: string;
  eyebrow?: string;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-3 sm:gap-4 sm:flex-row sm:items-end sm:justify-between min-w-0',
        className,
      )}
    >
      <div className="space-y-1 min-w-0">
        {eyebrow && (
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
            {eyebrow}
          </p>
        )}
        <h1 className="text-xl xs:text-2xl sm:text-3xl font-bold tracking-tight text-[#10243A] break-words">
          {title}
        </h1>
        {description && (
          <p className="text-sm sm:text-base text-[#64748B] max-w-2xl leading-relaxed">
            {description}
          </p>
        )}
      </div>

      {actions && (
        <div className="flex flex-wrap items-center gap-2.5 shrink-0 w-full sm:w-auto">
          {actions}
        </div>
      )}
    </div>
  );
}
