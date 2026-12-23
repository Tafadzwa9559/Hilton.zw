import { cn } from '../../utils/cn';
import { getInitials } from '../../utils/format';

export interface StudentAvatarProps {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const sizeClasses = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-16 w-16 text-lg',
};

export function StudentAvatar({
  name,
  size = 'md',
  className,
}: StudentAvatarProps) {
  const initials = getInitials(name);

  return (
    <div
      aria-label={`Avatar for ${name}`}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-[#EFF6FF] font-semibold text-[#2563EB] ring-1 ring-[#BFDBFE]',
        sizeClasses[size],
        className,
      )}
    >
      {initials}
    </div>
  );
}
