import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Award,
  CheckCircle2,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { Container } from '../../components/layout/Container';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { StatusAlert } from '../../components/common/StateBanner';
import { publicApi } from '../../services/api';
import type { ApiCertificateVerification } from '../../types/api';
import { formatDate } from '../../utils/format';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export function VerifyCertificatePage() {
  useDocumentTitle('Verify Certificate');
  const { code: routeCode } = useParams<{ code?: string }>();
  const navigate = useNavigate();

  const [inputCode, setInputCode] = useState(routeCode ?? '');
  const [result, setResult] = useState<ApiCertificateVerification | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runVerification = useCallback(async (codeToCheck: string) => {
    const clean = codeToCheck.trim();
    if (!clean) return;
    setIsLoading(true);
    setError(null);
    setResult(null);
    try {
      const data = await publicApi.verifyCertificate(clean);
      setResult(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to verify certificate right now. Please try again.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (routeCode) {
      setInputCode(routeCode);
      void runVerification(routeCode);
    }
  }, [routeCode, runVerification]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = inputCode.trim().toUpperCase();
    if (!clean) return;
    navigate(`/verify/${encodeURIComponent(clean)}`);
  };

  return (
    <div className="py-10 sm:py-16">
      <Container>
        <div className="mx-auto max-w-xl space-y-6">
          <div className="text-center space-y-2.5">
            <span
              className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2563EB]"
              aria-hidden="true"
            >
              <ShieldCheck className="h-6 w-6" />
            </span>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#10243A]">
              Verify a Hilton.zw Certificate
            </h1>
            <p className="text-sm text-[#64748B]">
              Enter a Certificate ID to confirm its authenticity directly with
              Hilton.zw Forex Trading Academy. Private student contact details
              are never exposed.
            </p>
          </div>

          <Card padding="lg" className="space-y-5">
            <form onSubmit={handleSubmit} className="flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={inputCode}
                  onChange={(e) => setInputCode(e.target.value)}
                  placeholder="e.g. HZ-2026-8F3A21C9"
                  aria-label="Certificate ID"
                  className="min-h-[44px] w-full rounded-lg border border-[#E2E8F0] pl-9 pr-3 font-mono text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
                  required
                />
              </div>
              <Button type="submit" isLoading={isLoading} className="sm:w-auto">
                Verify
              </Button>
            </form>

            {error && <StatusAlert tone="error" message={error} />}

            {result && (
              <div
                className={`rounded-xl border p-5 space-y-4 ${
                  result.valid
                    ? 'border-green-200 bg-green-50/60'
                    : result.status === 'revoked'
                      ? 'border-amber-200 bg-amber-50/60'
                      : 'border-red-200 bg-red-50/60'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    {result.valid ? (
                      <CheckCircle2
                        className="h-6 w-6 text-[#16A34A] shrink-0"
                        aria-hidden="true"
                      />
                    ) : result.status === 'revoked' ? (
                      <ShieldAlert
                        className="h-6 w-6 text-amber-600 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <XCircle
                        className="h-6 w-6 text-red-600 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <div>
                      <h2 className="text-base font-semibold text-[#10243A]">
                        {result.valid
                          ? 'Authentic Hilton.zw Certificate'
                          : result.status === 'revoked'
                            ? 'Certificate Revoked'
                            : 'Certificate Not Found'}
                      </h2>
                      <p className="font-mono text-xs text-[#64748B]">
                        ID: {result.certificate_code}
                      </p>
                    </div>
                  </div>
                  <Badge
                    tone={
                      result.valid
                        ? 'success'
                        : result.status === 'revoked'
                          ? 'amber'
                          : 'danger'
                    }
                  >
                    {result.valid
                      ? 'Verified'
                      : result.status === 'revoked'
                        ? 'Revoked'
                        : 'Invalid'}
                  </Badge>
                </div>

                {result.status !== 'not_found' && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-lg border border-[#E2E8F0] bg-white p-4 text-xs">
                    <div>
                      <p className="text-[#64748B]">Recipient</p>
                      <p className="mt-0.5 font-semibold text-[#10243A]">
                        {result.recipient_display_name}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#64748B]">Course Completed</p>
                      <p className="mt-0.5 font-semibold text-[#1E40AF]">
                        {result.course_title}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#64748B]">Completion Date</p>
                      <p className="mt-0.5 font-medium text-[#0F172A]">
                        {result.completed_at
                          ? formatDate(result.completed_at)
                          : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#64748B]">Date of Issue</p>
                      <p className="mt-0.5 font-medium text-[#0F172A]">
                        {result.issued_at ? formatDate(result.issued_at) : '—'}
                      </p>
                    </div>
                    <div className="sm:col-span-2 flex items-center gap-1.5 text-[#64748B]">
                      <Award className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
                      Issued by{' '}
                      <span className="font-medium text-[#10243A]">
                        {result.issuing_authority}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      </Container>
    </div>
  );
}
