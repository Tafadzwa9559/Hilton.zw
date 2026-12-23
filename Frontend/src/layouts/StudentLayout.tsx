import { Link, Outlet, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  User,
} from 'lucide-react';
import {
  MobileBottomNav,
  Sidebar,
  type SidebarNavItem,
} from '../components/navigation/Sidebar';
import { BrandLogo } from '../components/common/BrandLogo';
import { StudentAvatar } from '../components/common/StudentAvatar';
import { useAuth } from '../context/AuthContext';
import { isAdminRole } from '../types/api';
import {
  useCollapsibleSidebar,
  useMobileMenu,
} from '../hooks/useMobileMenu';
import { cn } from '../utils/cn';

const STUDENT_NAV_ITEMS: SidebarNavItem[] = [
  {
    label: 'Dashboard',
    shortLabel: 'Home',
    to: '/dashboard',
    icon: LayoutDashboard,
    end: true,
  },
  {
    label: 'Course Player',
    shortLabel: 'Learn',
    to: '/learn',
    icon: BookOpen,
  },
  {
    label: 'Profile',
    shortLabel: 'Profile',
    to: '/profile',
    icon: User,
  },
];

export function StudentLayout() {
  const { isOpen, open, close } = useMobileMenu();
  const { collapsed, toggleCollapsed } = useCollapsibleSidebar();
  const { profile, isProfileLoading, signOut } = useAuth();
  const navigate = useNavigate();

  const cleanFullName =
    profile?.full_name?.trim() && !profile.full_name.includes('@')
      ? profile.full_name.trim()
      : '';
  const displayName = cleanFullName || 'Student';
  const isAdmin = isAdminRole(profile?.role);
  const roleLabel =
    profile?.role === 'super_admin'
      ? 'Super Admin'
      : profile?.role === 'admin'
        ? 'Administrator'
        : 'Student Account';

  const handleSignOut = async () => {
    close();
    await signOut();
    navigate('/login', { replace: true });
  };

  const sidebarFooter = (
    <div className="space-y-2">
      <Link
        to="/profile"
        onClick={close}
        className="flex items-center gap-3 rounded-lg p-1.5 hover:bg-[#F8FAFC] transition-colors"
      >
        <StudentAvatar name={displayName} size="sm" />
        <div className="min-w-0 flex-1">
          {isProfileLoading ? (
            <span className="block h-4 w-24 rounded bg-slate-200 animate-pulse" />
          ) : (
            <p className="truncate text-sm font-medium text-[#0F172A]">
              {displayName}
            </p>
          )}
          <p className="truncate text-xs text-[#64748B]">{roleLabel}</p>
        </div>
      </Link>

      {isAdmin && (
        <Link
          to="/admin"
          onClick={close}
          className="flex min-h-[40px] items-center gap-2.5 rounded-lg bg-[#EFF6FF] px-2.5 py-2 text-xs font-medium text-[#1E40AF] hover:bg-[#DBEAFE] transition-colors"
        >
          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          Admin Console
        </Link>
      )}

      <button
        type="button"
        onClick={() => void handleSignOut()}
        className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A] transition-colors"
      >
        <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
        Sign out
      </button>
    </div>
  );

  const collapsedFooter = (
    <div className="flex flex-col items-center gap-2">
      <Link
        to="/profile"
        title={displayName}
        aria-label={`Profile: ${displayName}`}
        className="inline-flex h-10 w-10 items-center justify-center rounded-lg hover:bg-[#F8FAFC] transition-colors"
      >
        <StudentAvatar name={displayName} size="sm" />
      </Link>

      {isAdmin && (
        <Link
          to="/admin"
          title="Admin Console"
          aria-label="Admin Console"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#1E40AF] hover:bg-[#DBEAFE] transition-colors"
        >
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
        </Link>
      )}

      <button
        type="button"
        onClick={() => void handleSignOut()}
        title="Sign out"
        aria-label="Sign out"
        className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A] transition-colors"
      >
        <LogOut className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );

  return (
    <div className="min-h-dvh bg-[#F8FAFC] overflow-x-clip">
      <Sidebar
        items={STUDENT_NAV_ITEMS}
        sectionLabel="Student Portal"
        logoTo="/dashboard"
        footer={sidebarFooter}
        collapsedFooter={collapsedFooter}
        collapsed={collapsed}
        onToggleCollapse={toggleCollapsed}
        mobileOpen={isOpen}
        onMobileClose={close}
      />

      <div
        className={cn(
          'flex min-h-dvh flex-col transition-[padding-left] duration-200 ease-out min-w-0',
          collapsed ? 'md:pl-20' : 'md:pl-64',
        )}
      >
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white/95 px-3.5 xs:px-4 backdrop-blur-xs sm:px-6 md:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={open}
              aria-label="Open student navigation"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#E2E8F0] text-[#0F172A] hover:bg-[#F8FAFC] shrink-0"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <BrandLogo to="/dashboard" size="sm" />
          </div>

          <Link
            to="/profile"
            aria-label="Open student profile"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full shrink-0"
          >
            <StudentAvatar name={displayName} size="sm" />
          </Link>
        </header>

        <main className="flex-1 min-w-0 px-3.5 xs:px-4 pt-5 pb-24 sm:px-6 md:py-7 lg:px-8 lg:py-8 2xl:px-10">
          <div className="mx-auto w-full max-w-6xl 2xl:max-w-7xl min-w-0">
            <Outlet />
          </div>
        </main>
      </div>

      <MobileBottomNav
        items={STUDENT_NAV_ITEMS}
        ariaLabel="Student quick navigation"
      />
    </div>
  );
}
