import { Link } from 'react-router-dom';
import { TrendingUp } from 'lucide-react';
import { cn } from '../../utils/cn';
import { BRAND_META } from '../../assets';

export interface BrandLogoProps {
  to?: string;
  showTagline?: boolean;
  iconOnly?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

export function BrandLogo({
  to = '/',
  showTagline = false,
  iconOnly = false,
  size = 'md',
  className,
}: BrandLogoProps) {
  const iconBox = size === 'sm' ? 'h-8 w-8 rounded-lg' : 'h-9 w-9 rounded-lg';
  const iconSize = size === 'sm' ? 'h-4 w-4' : 'h-5 w-5';
  const textSize = size === 'sm' ? 'text-base' : 'text-lg';

  return (
    <Link
      to={to}
      aria-label={iconOnly ? BRAND_META.name : undefined}
      title={iconOnly ? BRAND_META.name : undefined}
      className={cn(
        'inline-flex items-center gap-2.5 group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] rounded-lg shrink-0',
        className,
      )}
    >
      <span
        className={cn(
          'flex items-center justify-center bg-[#10243A] text-white transition-colors duration-150 group-hover:bg-[#2563EB] shrink-0',
          iconBox,
        )}
      >
        <TrendingUp className={iconSize} aria-hidden="true" />
      </span>
      {!iconOnly && (
        <span className="flex flex-col leading-tight min-w-0">
          <span className={cn('font-bold tracking-tight text-[#10243A]', textSize)}>
            Hilton<span className="text-[#2563EB]">.zw</span>
          </span>
          {showTagline && (
            <span className="text-[11px] font-medium text-[#64748B]">
              {BRAND_META.tagline}
            </span>
          )}
        </span>
      )}
    </Link>
  );
}
