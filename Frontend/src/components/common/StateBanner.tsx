import { AlertCircle, CheckCircle2, Info, Loader2, RefreshCw } from 'lucide-react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';

export function LoadingPanel({ message = 'Loading...' }: { message?: string }) {
  return (
    <Card padding="lg" className="flex flex-col items-center justify-center gap-3 py-14 text-center">
      <Loader2 className="h-6 w-6 animate-spin text-[#2563EB]" aria-hidden="true" />
      <p className="text-sm font-medium text-[#64748B]">{message}</p>
    </Card>
  );
}

export function ErrorState({
  title = 'Unable to load data',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <Card padding="lg" className="border-red-200 bg-red-50/40 text-center space-y-4 py-10">
      <span
        className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-red-100 text-red-600"
        aria-hidden="true"
      >
        <AlertCircle className="h-5 w-5" />
      </span>
      <div className="space-y-1 max-w-md mx-auto min-w-0">
        <h3 className="text-base font-semibold text-[#10243A] break-words">
          {title}
        </h3>
        <p className="text-sm text-[#64748B] break-words">{message}</p>
      </div>
      {onRetry && (
        <div>
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try Again
          </Button>
        </div>
      )}
    </Card>
  );
}

export function StatusAlert({
  tone,
  message,
}: {
  tone: 'success' | 'error' | 'info';
  message: string;
}) {
  const styles = {
    success: 'border-green-200 bg-green-50 text-[#15803D]',
    error: 'border-red-200 bg-red-50 text-red-700',
    info: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1E40AF]',
  }[tone];

  const Icon =
    tone === 'success' ? CheckCircle2 : tone === 'error' ? AlertCircle : Info;

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 sm:px-4 text-sm min-w-0 ${styles}`}
    >
      <Icon className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
      <span className="min-w-0 break-words">{message}</span>
    </div>
  );
}
