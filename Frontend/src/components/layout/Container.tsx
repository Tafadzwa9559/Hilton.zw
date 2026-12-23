import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

export interface ContainerProps {
  children: ReactNode;
  className?: string;
}

export function Container({ children, className }: ContainerProps) {
  return (
    <div
      className={cn(
        'mx-auto w-full max-w-7xl px-3.5 xs:px-4 sm:px-6 lg:px-8 2xl:px-10',
        className,
      )}
    >
      {children}
    </div>
  );
}
