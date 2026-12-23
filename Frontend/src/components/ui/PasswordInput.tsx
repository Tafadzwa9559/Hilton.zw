import { useId, useState, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface PasswordInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string;
  error?: string;
  hint?: string;
  showLeftIcon?: boolean;
}

export function PasswordInput({
  label,
  error,
  hint,
  showLeftIcon = true,
  id,
  className,
  required,
  ...props
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;

  return (
    <div className="w-full space-y-1.5">
      <label
        htmlFor={inputId}
        className="block text-sm font-medium text-[#0F172A]"
      >
        {label}
        {required && (
          <span className="ml-0.5 text-[#2563EB]" aria-hidden="true">
            *
          </span>
        )}
      </label>

      <div className="relative">
        {showLeftIcon && (
          <span
            className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-[#64748B]"
            aria-hidden="true"
          >
            <Lock className="h-4 w-4" />
          </span>
        )}

        <input
          id={inputId}
          type={visible ? 'text' : 'password'}
          required={required}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          className={cn(
            'block w-full min-h-[44px] rounded-lg border bg-white py-2.5 pr-12 text-base sm:text-sm text-[#0F172A] placeholder:text-[#94A3B8] transition-colors duration-150 focus:outline-none focus:ring-2',
            showLeftIcon ? 'pl-10' : 'pl-3.5',
            error
              ? 'border-red-400 focus:border-red-500 focus:ring-red-100'
              : 'border-[#E2E8F0] hover:border-[#CBD5E1] focus:border-[#2563EB] focus:ring-[#2563EB]/15',
            className,
          )}
          {...props}
        />

        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={visible}
          className="absolute inset-y-0 right-0 flex min-w-[44px] items-center justify-center px-3 text-[#64748B] hover:text-[#0F172A] transition-colors"
        >
          {visible ? (
            <EyeOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Eye className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {error ? (
        <p id={errorId} role="alert" className="text-xs font-medium text-red-600">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-xs text-[#64748B]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
