import { useState } from 'react';
import { Award, Check, Copy, Download, ShieldCheck, X } from 'lucide-react';
import { Button } from '../ui/Button';
import type { ApiCertificate } from '../../types/api';
import { formatDate } from '../../utils/format';

export interface CertificatePreviewModalProps {
  certificate: ApiCertificate | null;
  onClose: () => void;
  onDownload: (certificate: ApiCertificate) => Promise<void> | void;
  isDownloading?: boolean;
}

export function CertificatePreviewModal({
  certificate,
  onClose,
  onDownload,
  isDownloading = false,
}: CertificatePreviewModalProps) {
  const [copied, setCopied] = useState(false);

  if (!certificate) return null;

  const verifyUrl = `${window.location.origin}/verify/${certificate.certificate_code}`;

  const handleCopyVerifyLink = async () => {
    try {
      await navigator.clipboard.writeText(verifyUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures on insecure contexts
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/70 p-3 sm:p-6 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cert-preview-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-6 shadow-2xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#2563EB]"
              aria-hidden="true"
            >
              <Award className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2
                id="cert-preview-title"
                className="text-base sm:text-lg font-semibold text-[#10243A] truncate"
              >
                Course Completion Certificate
              </h2>
              <p className="text-xs text-[#64748B] truncate">
                Certificate ID: {certificate.certificate_code}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close certificate preview"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Faithful Landscape Blue, White & Subtle Gold Certificate Template */}
        <div className="rounded-xl bg-[#EFF6FF] p-2.5 sm:p-4">
          <div className="relative overflow-hidden rounded-lg border-2 border-[#10243A] bg-white p-3 sm:p-5">
            <div className="relative border border-[#C59B27] px-4 py-6 sm:px-10 sm:py-8 text-center space-y-5">
              {/* Top Navy Banner */}
              <div className="rounded-md bg-[#10243A] px-4 py-4 text-white border-b-4 border-[#2563EB]">
                <p className="text-lg sm:text-2xl font-bold tracking-[0.2em]">
                  HILTON.ZW
                </p>
                <p className="mt-1 text-[10px] sm:text-xs font-medium tracking-[0.22em] text-blue-200 uppercase">
                  Forex Trading Education Platform
                </p>
              </div>

              <div className="space-y-2 pt-1">
                <h3 className="text-base sm:text-2xl font-bold tracking-[0.14em] text-[#10243A] uppercase">
                  Certificate of Completion
                </h3>
                <div className="mx-auto h-0.5 w-36 bg-[#C59B27]" />
              </div>

              <p className="text-xs font-medium tracking-[0.16em] text-[#64748B] uppercase">
                This is to certify that
              </p>

              <div className="space-y-2">
                <p className="font-serif text-2xl sm:text-4xl font-bold text-[#10243A] break-words">
                  {certificate.student_full_name}
                </p>
                <div className="mx-auto h-px w-64 max-w-full bg-[#C59B27]/80" />
              </div>

              <p className="mx-auto max-w-xl text-xs sm:text-sm leading-relaxed text-[#64748B]">
                has successfully completed all required lessons and structured
                curriculum requirements for
              </p>

              <div className="mx-auto max-w-xl rounded-lg border border-[#E2E8F0] bg-[#EFF6FF] px-4 py-3">
                <p className="text-sm sm:text-xl font-bold text-[#1E40AF]">
                  {certificate.course_title}
                </p>
              </div>

              <p className="text-xs italic text-[#64748B]">
                Completed on {formatDate(certificate.completed_at)}
              </p>

              {/* Footer Credentials Row */}
              <div className="grid grid-cols-1 gap-4 border-t border-[#E2E8F0] pt-5 sm:grid-cols-3 sm:items-center text-left">
                <div className="space-y-2 text-center sm:text-left">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Date of Issue
                    </p>
                    <p className="text-xs sm:text-sm font-semibold text-[#10243A]">
                      {formatDate(certificate.issued_at)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Certificate ID
                    </p>
                    <p className="font-mono text-xs sm:text-sm font-semibold text-[#1E40AF]">
                      {certificate.certificate_code}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col items-center justify-center">
                  <div className="flex h-16 w-16 flex-col items-center justify-center rounded-full border-2 border-[#C59B27] bg-[#10243A] text-white shadow-xs">
                    <ShieldCheck
                      className="h-4 w-4 text-[#F9DF8F]"
                      aria-hidden="true"
                    />
                    <span className="mt-0.5 text-[8px] font-bold tracking-widest text-[#F9DF8F]">
                      VERIFIED
                    </span>
                  </div>
                </div>

                <div className="space-y-1 text-center sm:text-right">
                  <p className="font-serif text-sm italic text-[#10243A]">
                    Hilton.zw Academic Board
                  </p>
                  <div className="mx-auto sm:ml-auto sm:mr-0 h-px w-40 bg-[#10243A]" />
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                    Authorized Issuing Authority
                  </p>
                  <p className="text-xs font-medium text-[#10243A]">
                    {certificate.issuing_authority}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleCopyVerifyLink()}
            className="w-full sm:w-auto"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-[#16A34A]" aria-hidden="true" />
                Verification Link Copied
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" aria-hidden="true" />
                Copy Verification Link
              </>
            )}
          </Button>

          <div className="flex flex-col sm:flex-row gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="w-full sm:w-auto"
            >
              Close
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              isLoading={isDownloading}
              onClick={() => void onDownload(certificate)}
              className="w-full sm:w-auto"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              Download PDF Certificate
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
