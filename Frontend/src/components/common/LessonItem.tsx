import { CheckCircle2, Lock, PlayCircle } from 'lucide-react';
import type { LessonStatus } from '../../types';
import { cn } from '../../utils/cn';

export interface LessonItemProps {
  number: number;
  title: string;
  duration: string;
  status: LessonStatus;
  isSelected?: boolean;
  onSelect?: () => void;
}

export function LessonItem({
  number,
  title,
  duration,
  status,
  isSelected = false,
  onSelect,
}: LessonItemProps) {
  const isLocked = status === 'locked';
  const isCompleted = status === 'completed';

  return (
    <button
      type="button"
      disabled={isLocked}
      onClick={isLocked ? undefined : onSelect}
      aria-current={isSelected ? 'step' : undefined}
      className={cn(
        'w-full min-h-[56px] flex items-start gap-3 rounded-xl border p-3 xs:p-3.5 text-left transition-colors duration-150',
        isSelected && !isLocked
          ? 'border-[#2563EB] bg-[#EFF6FF]'
          : isLocked
            ? 'border-[#E2E8F0] bg-[#F8FAFC] opacity-75 cursor-not-allowed'
            : 'border-[#E2E8F0] bg-white hover:border-[#BFDBFE] hover:bg-[#F8FAFC]',
      )}
    >
      <span className="mt-0.5 shrink-0" aria-hidden="true">
        {isCompleted ? (
          <CheckCircle2 className="h-5 w-5 text-[#16A34A]" />
        ) : isLocked ? (
          <Lock className="h-4 w-4 text-[#64748B] mt-0.5" />
        ) : (
          <PlayCircle
            className={cn(
              'h-5 w-5',
              isSelected ? 'text-[#2563EB]' : 'text-[#1E40AF]',
            )}
          />
        )}
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#64748B]">
            Lesson {number}
          </span>
          <span className="text-xs text-[#64748B] shrink-0">{duration}</span>
        </span>
        <span
          className={cn(
            'mt-0.5 block text-sm font-medium leading-snug break-words',
            isLocked
              ? 'text-[#64748B]'
              : isSelected
                ? 'text-[#1E40AF]'
                : 'text-[#0F172A]',
          )}
        >
          {title}
        </span>
        <span className="mt-1 inline-block text-[11px] font-medium">
          {isCompleted ? (
            <span className="text-[#16A34A]">Completed</span>
          ) : isLocked ? (
            <span className="text-[#64748B]">Locked</span>
          ) : (
            <span className="text-[#2563EB]">
              {isSelected ? 'Currently viewing' : 'Available'}
            </span>
          )}
        </span>
      </span>
    </button>
  );
}
