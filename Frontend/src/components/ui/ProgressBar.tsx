import { cn } from '../../utils/cn';

export interface ProgressBarProps {
  value: number;
  label?: string;
  showPercentage?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

export function ProgressBar({
  value,
  label,
  showPercentage = true,
  size = 'md',
  className,
}: ProgressBarProps) {
  const clamped = Math.min(100, Math.max(0, Math.round(value)));
  const isComplete = clamped === 100;

  return (
    <div className={cn('w-full space-y-2', className)}>
      {(label || showPercentage) && (
        <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
          {label ? (
            <span className="font-medium text-[#0F172A]">{label}</span>
          ) : (
            <span />
          )}
          {showPercentage && (
            <span
              className={cn(
                'font-semibold tabular-nums',
                isComplete ? 'text-[#16A34A]' : 'text-[#2563EB]',
              )}
            >
              {clamped}%
            </span>
          )}
        </div>
      )}

      <div
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label ?? 'Course progress'}
        className={cn(
          'w-full overflow-hidden rounded-full bg-[#E2E8F0]',
          size === 'sm' ? 'h-2' : 'h-2.5',
        )}
      >
        <div
          style={{ width: `${clamped}%` }}
          className={cn(
            'h-full rounded-full transition-all duration-300 ease-out',
            isComplete ? 'bg-[#16A34A]' : 'bg-[#2563EB]',
          )}
        />
      </div>
    </div>
  );
}
