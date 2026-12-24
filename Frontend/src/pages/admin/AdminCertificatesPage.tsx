import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  Ban,
  Download,
  ExternalLink,
  Eye,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/common/EmptyState';
import {
  ErrorState,
  LoadingPanel,
  StatusAlert,
} from '../../components/common/StateBanner';
import { CertificatePreviewModal } from '../../components/certificates/CertificatePreviewModal';
import { useAuth } from '../../context/AuthContext';
import { adminApi, publicApi } from '../../services/api';
import {
  isSuperAdminRole,
  type ApiCertificate,
  type ApiCertificateVerification,
} from '../../types/api';
import { formatDate } from '../../utils/format';
import { triggerBlobDownload } from '../../utils/download';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export function AdminCertificatesPage() {
  useDocumentTitle('Certificates Management');
  const { profile } = useAuth();
  const isSuperAdmin = isSuperAdminRole(profile?.role);

  const [certificates, setCertificates] = useState<ApiCertificate[]>([]);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'revoked'>(
    'all',
  );
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const [previewCert, setPreviewCert] = useState<ApiCertificate | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  // Quick authenticity verification lookup
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyResult, setVerifyResult] =
    useState<ApiCertificateVerification | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const loadCertificates = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await adminApi.listCertificates({
        search: debouncedSearch || undefined,
        status: statusFilter,
      });
      setCertificates(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load issued certificates.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [debouncedSearch, statusFilter]);

  useEffect(() => {
    void loadCertificates();
  }, [loadCertificates]);

  const handleDownload = async (cert: ApiCertificate) => {
    setDownloadingId(cert.id);
    setBanner(null);
    try {
      const { blob, filename } = await adminApi.downloadCertificatePdf(
        cert.id,
        cert.certificate_code,
      );
      triggerBlobDownload(blob, filename);
    } catch (err) {
      setBanner({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to download certificate PDF.',
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const handleRevoke = async (cert: ApiCertificate) => {
    const confirmed = window.confirm(
      `Revoke certificate ${cert.certificate_code} issued to ${cert.student_full_name}? Public verification will immediately mark it revoked.`,
    );
    if (!confirmed) return;

    setRevokingId(cert.id);
    setBanner(null);
    try {
      await adminApi.revokeCertificate(cert.id, 'Revoked by Super Admin');
      setBanner({
        tone: 'success',
        text: `Certificate ${cert.certificate_code} has been revoked.`,
      });
      await loadCertificates();
    } catch (err) {
      setBanner({
        tone: 'error',
        text:
          err instanceof Error ? err.message : 'Unable to revoke certificate.',
      });
    } finally {
      setRevokingId(null);
    }
  };

  const handleVerifyLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyCode.trim()) return;
    setIsVerifying(true);
    setVerifyResult(null);
    try {
      const res = await publicApi.verifyCertificate(verifyCode.trim());
      setVerifyResult(res);
    } catch (err) {
      setBanner({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to verify certificate ID.',
      });
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeader
        eyebrow="Administration"
        title="Certificates & Verification"
        description="Review issued course completion certificates, search by student or certificate ID, download PDFs, and verify authenticity."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            isLoading={isLoading}
            onClick={() => void loadCertificates()}
          >
            <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      {banner && <StatusAlert tone={banner.tone} message={banner.text} />}

      {/* Instant Certificate Verification Lookup */}
      <Card padding="md" className="space-y-3.5">
        <div className="flex items-center gap-2.5">
          <span
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#2563EB]"
            aria-hidden="true"
          >
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-[#10243A]">
              Verify Certificate Authenticity
            </h2>
            <p className="text-xs text-[#64748B]">
              Validate any Hilton.zw Certificate ID against the authoritative database
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => void handleVerifyLookup(e)}
          className="flex flex-col gap-2.5 sm:flex-row"
        >
          <input
            type="text"
            value={verifyCode}
            onChange={(e) => setVerifyCode(e.target.value)}
            placeholder="Enter Certificate ID (e.g. HZ-2026-A1B2C3D4)"
            aria-label="Certificate ID to verify"
            className="min-h-[42px] flex-1 rounded-lg border border-[#E2E8F0] px-3 text-sm font-mono text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
          />
          <Button
            type="submit"
            variant="primary"
            size="sm"
            isLoading={isVerifying}
            className="sm:w-auto"
          >
            Verify ID
          </Button>
        </form>

        {verifyResult && (
          <div
            className={`rounded-xl border p-3.5 text-xs ${
              verifyResult.valid
                ? 'border-green-200 bg-green-50 text-green-900'
                : 'border-red-200 bg-red-50 text-red-900'
            }`}
          >
            {verifyResult.valid ? (
              <p>
                <strong>Authentic Certificate:</strong>{' '}
                <span className="font-mono">{verifyResult.certificate_code}</span>{' '}
                — issued to <strong>{verifyResult.recipient_display_name}</strong>{' '}
                for <strong>{verifyResult.course_title}</strong> on{' '}
                {verifyResult.issued_at ? formatDate(verifyResult.issued_at) : '—'}.
              </p>
            ) : verifyResult.status === 'revoked' ? (
              <p>
                <strong>Revoked Certificate:</strong>{' '}
                <span className="font-mono">{verifyResult.certificate_code}</span>{' '}
                is no longer valid.
              </p>
            ) : (
              <p>
                <strong>Not Found:</strong> No certificate matches ID{' '}
                <span className="font-mono">{verifyResult.certificate_code}</span>.
              </p>
            )}
          </div>
        )}
      </Card>

      {/* Issued Certificates Directory */}
      <Card padding="none" className="overflow-hidden">
        <div className="border-b border-[#E2E8F0] p-4 sm:px-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by student name or Certificate ID..."
              aria-label="Search issued certificates"
              className="min-h-[40px] w-full rounded-lg border border-[#E2E8F0] bg-white pl-9 pr-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter certificates by status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | 'active' | 'revoked')
            }
            className="min-h-[40px] rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
          >
            <option value="all">All Certificates</option>
            <option value="active">Active Only</option>
            <option value="revoked">Revoked Only</option>
          </select>
        </div>

        {isLoading ? (
          <div className="p-6">
            <LoadingPanel message="Loading issued certificates..." />
          </div>
        ) : error ? (
          <div className="p-6">
            <ErrorState
              title="Unable to load certificates"
              message={error}
              onRetry={() => void loadCertificates()}
            />
          </div>
        ) : certificates.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No certificates found"
              description={
                debouncedSearch
                  ? `No certificates matched "${debouncedSearch}".`
                  : 'Certificates are automatically issued when approved students complete all published course lessons.'
              }
            />
          </div>
        ) : (
          <>
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                    <th className="px-6 py-3">Certificate ID</th>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Course</th>
                    <th className="px-4 py-3">Issued Date</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-6 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {certificates.map((cert) => (
                    <tr
                      key={cert.id}
                      className="hover:bg-[#F8FAFC]/70 transition-colors"
                    >
                      <td className="px-6 py-3.5 font-mono text-xs font-semibold text-[#1E40AF] whitespace-nowrap">
                        {cert.certificate_code}
                      </td>
                      <td className="px-4 py-3.5 font-medium text-[#0F172A]">
                        {cert.student_full_name}
                      </td>
                      <td className="px-4 py-3.5 text-[#64748B]">
                        {cert.course_title}
                      </td>
                      <td className="px-4 py-3.5 text-[#64748B] whitespace-nowrap">
                        {formatDate(cert.issued_at)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <Badge
                          tone={cert.status === 'active' ? 'success' : 'danger'}
                        >
                          {cert.status === 'active' ? 'Active' : 'Revoked'}
                        </Badge>
                      </td>
                      <td className="px-6 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setPreviewCert(cert)}
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            Preview
                          </Button>
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            isLoading={downloadingId === cert.id}
                            onClick={() => void handleDownload(cert)}
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            PDF
                          </Button>
                          <Link
                            to={`/verify/${cert.certificate_code}`}
                            aria-label={`Public verification page for ${cert.certificate_code}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] text-[#64748B] hover:bg-[#EFF6FF] hover:text-[#2563EB]"
                          >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                          {isSuperAdmin && cert.status === 'active' && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              isLoading={revokingId === cert.id}
                              onClick={() => void handleRevoke(cert)}
                              className="text-red-600 hover:bg-red-50 hover:border-red-200"
                            >
                              <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                              Revoke
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-[#E2E8F0] lg:hidden">
              {certificates.map((cert) => (
                <div key={cert.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold text-[#1E40AF]">
                        {cert.certificate_code}
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-[#10243A] truncate">
                        {cert.student_full_name}
                      </p>
                      <p className="text-xs text-[#64748B] truncate">
                        {cert.course_title}
                      </p>
                    </div>
                    <Badge tone={cert.status === 'active' ? 'success' : 'danger'}>
                      {cert.status === 'active' ? 'Active' : 'Revoked'}
                    </Badge>
                  </div>

                  <p className="text-xs text-[#64748B] flex items-center gap-1.5">
                    <Award className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
                    Issued {formatDate(cert.issued_at)}
                  </p>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPreviewCert(cert)}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      Preview
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      isLoading={downloadingId === cert.id}
                      onClick={() => void handleDownload(cert)}
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Download PDF
                    </Button>
                    {isSuperAdmin && cert.status === 'active' && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        isLoading={revokingId === cert.id}
                        onClick={() => void handleRevoke(cert)}
                        className="text-red-600 hover:bg-red-50"
                      >
                        Revoke
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </Card>

      <CertificatePreviewModal
        certificate={previewCert}
        onClose={() => setPreviewCert(null)}
        onDownload={handleDownload}
        isDownloading={
          Boolean(previewCert) && downloadingId === previewCert?.id
        }
      />
    </div>
  );
}
