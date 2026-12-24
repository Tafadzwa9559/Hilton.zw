import { Link } from 'react-router-dom';
import { BrandLogo } from '../common/BrandLogo';
import { Container } from './Container';
import { BRAND_META } from '../../assets';

export function Footer() {
  return (
    <footer className="border-t border-[#E2E8F0] bg-white">
      <Container className="py-10 sm:py-12">
        <div className="grid grid-cols-1 gap-8 xs:grid-cols-2 md:grid-cols-4">
          <div className="xs:col-span-2 space-y-3 min-w-0">
            <BrandLogo showTagline />
            <p className="max-w-md text-sm leading-relaxed text-[#64748B]">
              Structured online Forex trading education designed to help students
              understand currency markets, price action, and responsible risk
              management.
            </p>
          </div>

          <div className="space-y-3 min-w-0">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#10243A]">
              Education
            </h2>
            <ul className="space-y-1.5 text-sm text-[#64748B]">
              <li>
                <Link
                  to="/"
                  className="inline-flex min-h-[36px] items-center hover:text-[#2563EB] transition-colors"
                >
                  Home
                </Link>
              </li>
              <li>
                <a
                  href="/#about"
                  className="inline-flex min-h-[36px] items-center hover:text-[#2563EB] transition-colors"
                >
                  About
                </a>
              </li>
              <li>
                <a
                  href="/#course"
                  className="inline-flex min-h-[36px] items-center hover:text-[#2563EB] transition-colors"
                >
                  Course
                </a>
              </li>
              <li>
                <a
                  href="/#how-it-works"
                  className="inline-flex min-h-[36px] items-center hover:text-[#2563EB] transition-colors"
                >
                  How It Works
                </a>
              </li>
              <li>
                <Link
                  to="/verify"
                  className="inline-flex min-h-[36px] items-center hover:text-[#2563EB] transition-colors"
                >
                  Verify Certificate
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-3 min-w-0">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#10243A]">
              Student Access
            </h2>
            <ul className="space-y-1.5 text-sm text-[#64748B]">
              <li>
                <Link
                  to="/register"
                  className="inline-flex min-h-[36px] items-center hover:text-[#2563EB] transition-colors"
                >
                  Get Started
                </Link>
              </li>
              <li>
                <Link
                  to="/login"
                  className="inline-flex min-h-[36px] items-center hover:text-[#2563EB] transition-colors"
                >
                  Student Login
                </Link>
              </li>
              <li>
                <Link
                  to="/dashboard"
                  className="inline-flex min-h-[36px] items-center hover:text-[#2563EB] transition-colors"
                >
                  Student Portal
                </Link>
              </li>
              <li>
                <Link
                  to="/admin"
                  className="inline-flex min-h-[36px] items-center hover:text-[#2563EB] transition-colors"
                >
                  Admin Console
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-8 sm:mt-10 space-y-4 border-t border-[#E2E8F0] pt-6">
          <p className="text-xs leading-relaxed text-[#64748B]">
            {BRAND_META.disclaimer}
          </p>
          <div className="flex flex-col items-start justify-between gap-3 text-xs text-[#64748B] sm:flex-row sm:items-center">
            <div className="space-y-1">
              <p className="font-semibold text-[#10243A]">
                Developed by MOrdec Solutions
              </p>
              <p>
                All credits to the{' '}
                <span className="font-semibold text-[#10243A]">
                  MOrdec Software Dev Team
                </span>
                .
              </p>
            </div>
            <div className="space-y-1 sm:text-right">
              <p>&copy; 2026 {BRAND_META.name}. All rights reserved.</p>
              <p className="font-medium text-[#10243A]">{BRAND_META.tagline}</p>
            </div>
          </div>
        </div>
      </Container>
    </footer>
  );
}
