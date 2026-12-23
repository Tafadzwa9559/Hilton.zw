import { Link, Outlet, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  MobileBottomNav,
  Sidebar,
  type SidebarNavItem,
} from '../components/navigation/Sidebar';
import { BrandLogo } from '../components/common/BrandLogo';
import { Badge } from '../components/ui/Badge';
import { useAuth } from '../context/AuthContext';
import {
  useCollapsibleSidebar,
  useMobileMenu,
} from '../hooks/useMobileMenu';
import { cn } from '../utils/cn';

const ADMIN_NAV_ITEMS: SidebarNavItem[] = [
  {
    label: 'Overview',
    shortLabel: 'Overview',
    to: '/admin',
    icon: LayoutDashboard,
    end: true,
  },
  {
    label: 'Students',
    shortLabel: 'Students',
    to: '/admin/students',
    icon: Users,
  },
  {
    label: 'Course & Lessons',
    shortLabel: 'Course',
    to: '/admin/courses',
    icon: BookOpen,
  },
  {
    label: 'Progress & Telegram',
    shortLabel: 'Progress',
    to: '/admin/progress',
    icon: BarChart3,
  },
];

export function AdminLayout() {
  const { isOpen, open, close } = useMobileMenu();
  const { collapsed, toggleCollapsed } = useCollapsibleSidebar();
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    close();
    await signOut();
    navigate('/admin/login', { replace: true });
  };

  const roleBadge = profile?.role === 'super_admin' ? 'Super Admin' : 'Admin';

  const sidebarFooter = (
    <div className="space-y-2">
      <div className="flex items-center gap-2.5 rounded-lg bg-[#EFF6FF] px-3 py-2.5">
        <ShieldCheck
          className="h-4 w-4 text-[#2563EB] shrink-0"
          aria-hidden="true"
        />
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-[#1E40AF]">
            {profile?.full_name || 'Administrator'}
          </p>
          <p className="truncate text-[11px] text-[#64748B]">
            {profile?.role === 'super_admin' ? 'Super Admin' : 'Admin Console'}
          </p>
        </div>
      </div>

      <Link
        to="/dashboard"
        onClick={close}
        className="flex min-h-[40px] items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A] transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Switch to Student View
      </Link>

      <button
        type="button"
        onClick={() => void handleSignOut()}
        className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A] transition-colors"
      >
        <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Sign out
      </button>
    </div>
  );

  const collapsedFooter = (
    <div className="flex flex-col items-center gap-2">
      <div
        title={`${profile?.full_name || 'Administrator'} (${roleBadge})`}
        className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#2563EB]"
      >
        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
      </div>

      <Link
        to="/dashboard"
        title="Switch to Student View"
        aria-label="Switch to Student View"
        className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A] transition-colors"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      </Link>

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
        items={ADMIN_NAV_ITEMS}
        sectionLabel="Administration"
        logoTo="/admin"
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
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-2.5 border-b border-[#E2E8F0] bg-white/95 px-3.5 xs:px-4 backdrop-blur-xs sm:px-6 md:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={open}
              aria-label="Open admin navigation"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#E2E8F0] text-[#0F172A] hover:bg-[#F8FAFC] shrink-0"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <BrandLogo to="/admin" size="sm" />
          </div>

          <Badge tone="primary" className="shrink-0">
            {roleBadge}
          </Badge>
        </header>

        <main className="flex-1 min-w-0 px-3.5 xs:px-4 pt-5 pb-24 sm:px-6 md:py-7 lg:px-8 lg:py-8 2xl:px-10">
          <div className="mx-auto w-full max-w-6xl 2xl:max-w-7xl min-w-0">
            <Outlet />
          </div>
        </main>
      </div>

      <MobileBottomNav
        items={ADMIN_NAV_ITEMS}
        ariaLabel="Admin quick navigation"
      />
    </div>
  );
}
