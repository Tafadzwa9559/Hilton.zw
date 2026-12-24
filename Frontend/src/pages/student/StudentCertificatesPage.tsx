import { useCallback, useEffect, useState } from 'react';
import { Award, Download, Eye, ExternalLink, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button, ButtonLink } from '../../components/ui/Button';
import { EmptyState } from '../../components/common/EmptyState';
import {
  ErrorState,
  LoadingPanel,
  StatusAlert,
} from '../../components/common/StateBanner';
import { CertificatePreviewModal } from '../../components/certificates/CertificatePreviewModal';
import { certificateApi } from '../../services/api';
import type { ApiCertificate } from '../../types/api';
import { formatDate } from '../../utils/format';
import { triggerBlobDownload } from '../../utils/download';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export function StudentCertificatesPage() {
  useDocumentTitle('My Certificates');

  const [certificates, setCertificates] = useState<ApiCertificate[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [previewCert, setPreviewCert] = useState<ApiCertificate | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const loadCertificates = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await certificateApi.listMine();
      setCertificates(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load your earned certificates.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCertificates();
  }, [loadCertificates]);

  const handleDownload = async (cert: ApiCertificate) => {
    setDownloadingId(cert.id);
    setDownloadError(null);
    try {
      const { blob, filename } = await certificateApi.downloadPdf(
        cert.id,
        cert.certificate_code,
      );
      triggerBlobDownload(blob, filename);
    } catch (err) {
      setDownloadError(
        err instanceof Error
          ? err.message
          : 'Unable to download PDF certificate right now.',
      );
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeader
        eyebrow="Credentials"
        title="My Certificates"
        description="Preview, verify, and download official Hilton.zw PDF course completion certificates."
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

      {downloadError && <StatusAlert tone="error" message={downloadError} />}

      {isLoading ? (
        <LoadingPanel message="Loading your certificates..." />
      ) : error ? (
        <ErrorState
          title="Unable to load certificates"
          message={error}
          onRetry={() => void loadCertificates()}
        />
      ) : certificates.length === 0 ? (
        <EmptyState
          title="No certificates earned yet"
          description="Complete all required published lessons in your Forex Trading course to automatically unlock your verified PDF certificate."
          action={
            <ButtonLink to="/learn" size="sm">
              Go to Course Player
            </ButtonLink>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {certificates.map((cert) => (
            <Card
              key={cert.id}
              padding="lg"
              className="flex flex-col justify-between gap-5"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <span
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2563EB]"
                    aria-hidden="true"
                  >
                    <Award className="h-5 w-5" />
                  </span>
                  <Badge tone={cert.status === 'active' ? 'success' : 'danger'}>
                    {cert.status === 'active' ? 'Verified Active' : 'Revoked'}
                  </Badge>
                </div>

                <div>
                  <h2 className="text-base sm:text-lg font-semibold text-[#10243A]">
                    {cert.course_title}
                  </h2>
                  <p className="mt-1 text-xs sm:text-sm text-[#64748B]">
                    Recipient:{' '}
                    <span className="font-medium text-[#0F172A]">
                      {cert.student_full_name}
                    </span>
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2.5 xs:grid-cols-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs">
                  <div>
                    <p className="text-[#64748B]">Certificate ID</p>
                    <p className="mt-0.5 font-mono font-semibold text-[#1E40AF] break-all">
                      {cert.certificate_code}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">Issued On</p>
                    <p className="mt-0.5 font-medium text-[#10243A]">
                      {formatDate(cert.issued_at)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">Completed On</p>
                    <p className="mt-0.5 font-medium text-[#10243A]">
                      {formatDate(cert.completed_at)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">Issuing Authority</p>
                    <p className="mt-0.5 font-medium text-[#10243A]">
                      {cert.issuing_authority}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPreviewCert(cert)}
                  disabled={cert.status !== 'active'}
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  Preview
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  isLoading={downloadingId === cert.id}
                  disabled={cert.status !== 'active'}
                  onClick={() => void handleDownload(cert)}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Download PDF
                </Button>
                <Link
                  to={`/verify/${cert.certificate_code}`}
                  className="inline-flex min-h-[36px] items-center gap-1 px-2 text-xs font-medium text-[#2563EB] hover:text-[#1E40AF]"
                >
                  Verify
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}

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
