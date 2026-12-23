import { ArrowLeft } from 'lucide-react';
import { Container } from '../../components/layout/Container';
import { Card } from '../../components/ui/Card';
import { ButtonLink } from '../../components/ui/Button';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export function NotFoundPage() {
  useDocumentTitle('Page Not Found');

  return (
    <div className="py-20">
      <Container>
        <Card padding="lg" className="mx-auto max-w-md text-center space-y-5">
          <p className="text-sm font-semibold uppercase tracking-wider text-[#2563EB]">
            404
          </p>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-[#0F172A]">Page not found</h1>
            <p className="text-sm text-[#64748B]">
              The page you are looking for does not exist or may have moved.
            </p>
          </div>
          <div className="pt-1 flex justify-center">
            <ButtonLink to="/" variant="primary">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to Home
            </ButtonLink>
          </div>
        </Card>
      </Container>
    </div>
  );
}
