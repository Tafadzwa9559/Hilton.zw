import { useEffect, useState, type FormEvent } from 'react';
import { KeyRound, ShieldCheck, X } from 'lucide-react';
import { PasswordInput } from '../ui/PasswordInput';
import { Button } from '../ui/Button';
import { verifyInitPasscode } from '../../utils/portalAuth';

export interface InitAdminPasscodeDialogProps {
  open: boolean;
  onClose: () => void;
  onVerified: () => void;
}

/**
 * Clean, responsive passcode dialog protecting the Initialize Admin entry point.
 * Acts as an initial UI gate only; backend initialization remains protected by
 * SUPER_ADMIN_SETUP_SECRET and single-Super-Admin database constraints.
 */
export function InitAdminPasscodeDialog({
  open,
  onClose,
  onVerified,
}: InitAdminPasscodeDialogProps) {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setPasscode('');
      setError(null);
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = verifyInitPasscode(passcode);
    if (!result.ok) {
      setError(result.error);
      return;
    }

    setPasscode('');
    setError(null);
    onVerified();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="init-admin-dialog-title"
      aria-describedby="init-admin-dialog-desc"
    >
      <div
        className="fixed inset-0 bg-[#0F172A]/50 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2563EB]"
              aria-hidden="true"
            >
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div className="min-w-0 space-y-1">
              <h2
                id="init-admin-dialog-title"
                className="text-base sm:text-lg font-semibold text-[#10243A]"
              >
                Initialize Admin
              </h2>
              <p
                id="init-admin-dialog-desc"
                className="text-xs sm:text-sm text-[#64748B]"
              >
                Enter the initialization passcode to continue.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close initialization dialog"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A] transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <PasswordInput
            label="Initialization passcode"
            name="initPasscode"
            autoComplete="off"
            autoFocus
            placeholder="Enter initialization passcode"
            value={passcode}
            onChange={(e) => {
              setPasscode(e.target.value);
              if (error) setError(null);
            }}
            error={error ?? undefined}
            required
          />

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" className="w-full sm:w-auto">
              <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
              Continue
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
