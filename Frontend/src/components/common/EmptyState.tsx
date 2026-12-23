import type { ReactNode } from 'react';
import { Inbox } from 'lucide-react';

export interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8FAFC] px-4 py-10 sm:px-6 sm:py-12 text-center">
      <span
        className="flex h-11 w-11 items-center justify-center rounded-full bg-[#EFF6FF] text-[#2563EB] shrink-0"
        aria-hidden="true"
      >
        <Inbox className="h-5 w-5" />
      </span>
      <h3 className="mt-4 text-base font-semibold text-[#0F172A] break-words">
        {title}
      </h3>
      <p className="mt-1 max-w-sm text-sm text-[#64748B] break-words">
        {description}
      </p>
      {action && <div className="mt-5 w-full xs:w-auto">{action}</div>}
    </div>
  );
}
