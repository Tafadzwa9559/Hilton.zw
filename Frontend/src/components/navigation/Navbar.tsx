import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';
import { Button, ButtonLink } from '../ui/Button';
import { Container } from '../layout/Container';
import { useAuth } from '../../context/AuthContext';
import { isAdminRole } from '../../types/api';
import { useMobileMenu } from '../../hooks/useMobileMenu';
import { cn } from '../../utils/cn';

export function Navbar() {
  const { isOpen, toggle, close } = useMobileMenu();
  const { session, profile, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const handleSectionLink = (
    event: React.MouseEvent<HTMLAnchorElement>,
    sectionId: string,
  ) => {
    event.preventDefault();
    close();
    if (location.pathname === '/') {
      const target = document.getElementById(sectionId);
      target?.scrollIntoView({ behavior: 'smooth' });
      window.history.replaceState(null, '', `/#${sectionId}`);
    } else {
      navigate(`/#${sectionId}`);
    }
  };

  const handleSignOut = async () => {
    close();
    await signOut();
    navigate('/login');
  };

  const portalTo = isAdminRole(profile?.role) ? '/admin' : '/dashboard';
  const portalLabel = isAdminRole(profile?.role) ? 'Admin Console' : 'Dashboard';

  const isHomeActive = location.pathname === '/' && !location.hash;
  const isAboutActive = location.pathname === '/' && location.hash === '#about';
  const isCourseActive = location.pathname === '/' && location.hash === '#course';

  return (
    <header className="sticky top-0 z-40 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-xs">
      <Container>
        <div className="flex h-16 items-center justify-between gap-3">
          <BrandLogo to="/" />

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 lg:gap-7"
          >
            <Link
              to="/"
              className={cn(
                'text-sm font-medium transition-colors py-1',
                isHomeActive
                  ? 'text-[#2563EB]'
                  : 'text-[#64748B] hover:text-[#0F172A]',
              )}
            >
              Home
            </Link>
            <a
              href="/#about"
              onClick={(e) => handleSectionLink(e, 'about')}
              className={cn(
                'text-sm font-medium transition-colors py-1',
                isAboutActive
                  ? 'text-[#2563EB]'
                  : 'text-[#64748B] hover:text-[#0F172A]',
              )}
            >
              About
            </a>
            <a
              href="/#course"
              onClick={(e) => handleSectionLink(e, 'course')}
              className={cn(
                'text-sm font-medium transition-colors py-1',
                isCourseActive
                  ? 'text-[#2563EB]'
                  : 'text-[#64748B] hover:text-[#0F172A]',
              )}
            >
              Course
            </a>
          </nav>

          <div className="hidden md:flex items-center gap-2.5 lg:gap-3">
            {session ? (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void handleSignOut()}
                >
                  Sign Out
                </Button>
                <ButtonLink to={portalTo} variant="primary" size="sm">
                  {portalLabel}
                </ButtonLink>
              </>
            ) : (
              <>
                <ButtonLink to="/login" variant="ghost" size="sm">
                  Login
                </ButtonLink>
                <ButtonLink to="/register" variant="primary" size="sm">
                  Get Started
                </ButtonLink>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={toggle}
            aria-label={isOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={isOpen}
            aria-controls="public-mobile-nav"
            className="inline-flex md:hidden min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#E2E8F0] text-[#0F172A] hover:bg-[#F8FAFC] transition-colors shrink-0"
          >
            {isOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </Container>

      {/* Smooth animated mobile dropdown menu */}
      <div
        id="public-mobile-nav"
        aria-hidden={!isOpen}
        className={cn(
          'md:hidden grid transition-[grid-template-rows,opacity] duration-200 ease-out border-t bg-white',
          isOpen
            ? 'grid-rows-[1fr] opacity-100 border-[#E2E8F0] shadow-lg'
            : 'grid-rows-[0fr] opacity-0 border-transparent pointer-events-none',
        )}
      >
        <div className="overflow-hidden">
          <Container className="py-4 space-y-3">
            <nav aria-label="Mobile navigation" className="flex flex-col space-y-1">
              <Link
                to="/"
                tabIndex={isOpen ? 0 : -1}
                onClick={close}
                className={cn(
                  'flex min-h-[44px] items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isHomeActive
                    ? 'bg-[#EFF6FF] text-[#2563EB]'
                    : 'text-[#0F172A] hover:bg-[#F8FAFC]',
                )}
              >
                Home
              </Link>
              <a
                href="/#about"
                tabIndex={isOpen ? 0 : -1}
                onClick={(e) => handleSectionLink(e, 'about')}
                className={cn(
                  'flex min-h-[44px] items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isAboutActive
                    ? 'bg-[#EFF6FF] text-[#2563EB]'
                    : 'text-[#0F172A] hover:bg-[#F8FAFC]',
                )}
              >
                About
              </a>
              <a
                href="/#course"
                tabIndex={isOpen ? 0 : -1}
                onClick={(e) => handleSectionLink(e, 'course')}
                className={cn(
                  'flex min-h-[44px] items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isCourseActive
                    ? 'bg-[#EFF6FF] text-[#2563EB]'
                    : 'text-[#0F172A] hover:bg-[#F8FAFC]',
                )}
              >
                Course
              </a>
            </nav>

            <div className="grid grid-cols-1 xs:grid-cols-2 gap-2.5 border-t border-[#E2E8F0] pt-3">
              {session ? (
                <>
                  <ButtonLink
                    to={portalTo}
                    variant="primary"
                    fullWidth
                    tabIndex={isOpen ? 0 : -1}
                    onClick={close}
                  >
                    {portalLabel}
                  </ButtonLink>
                  <Button
                    variant="outline"
                    fullWidth
                    tabIndex={isOpen ? 0 : -1}
                    onClick={() => void handleSignOut()}
                  >
                    Sign Out
                  </Button>
                </>
              ) : (
                <>
                  <ButtonLink
                    to="/login"
                    variant="outline"
                    fullWidth
                    tabIndex={isOpen ? 0 : -1}
                    onClick={close}
                  >
                    Login
                  </ButtonLink>
                  <ButtonLink
                    to="/register"
                    variant="primary"
                    fullWidth
                    tabIndex={isOpen ? 0 : -1}
                    onClick={close}
                  >
                    Get Started
                  </ButtonLink>
                </>
              )}
            </div>
          </Container>
        </div>
      </div>
    </header>
  );
}
