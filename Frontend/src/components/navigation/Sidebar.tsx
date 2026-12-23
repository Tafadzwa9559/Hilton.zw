import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';
import { cn } from '../../utils/cn';

export interface SidebarNavItem {
  label: string;
  shortLabel?: string;
  to: string;
  icon: LucideIcon;
  end?: boolean;
}

export interface SidebarProps {
  items: SidebarNavItem[];
  sectionLabel: string;
  logoTo?: string;
  footer?: ReactNode;
  collapsedFooter?: ReactNode;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  mobileOpen: boolean;
  onMobileClose: () => void;
}

function SidebarContent({
  items,
  sectionLabel,
  logoTo = '/',
  footer,
  collapsedFooter,
  collapsed = false,
  onToggleCollapse,
  onNavigate,
  isDrawer = false,
}: {
  items: SidebarNavItem[];
  sectionLabel: string;
  logoTo?: string;
  footer?: ReactNode;
  collapsedFooter?: ReactNode;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
  isDrawer?: boolean;
}) {
  return (
    <div className="flex h-full flex-col">
      <div
        className={cn(
          'flex h-16 items-center border-b border-[#E2E8F0] shrink-0',
          collapsed
            ? 'justify-center px-2'
            : isDrawer
              ? 'justify-between pl-4 pr-14'
              : 'justify-between px-4',
        )}
      >
        <BrandLogo to={logoTo} size="sm" iconOnly={collapsed} />

        {!isDrawer && onToggleCollapse && !collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A] transition-colors shrink-0"
          >
            <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {!isDrawer && onToggleCollapse && collapsed && (
        <div className="flex justify-center border-b border-[#E2E8F0] py-2">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A] transition-colors"
          >
            <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-3 py-4">
        {!collapsed && (
          <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            {sectionLabel}
          </p>
        )}

        <nav
          aria-label={sectionLabel}
          className={cn('space-y-1', collapsed ? 'mt-0' : 'mt-2.5')}
        >
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onNavigate}
                title={collapsed ? item.label : undefined}
                aria-label={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-[44px] items-center rounded-lg text-sm font-medium transition-colors duration-150',
                    collapsed ? 'justify-center px-2' : 'gap-3 px-3 py-2.5',
                    isActive
                      ? 'bg-[#EFF6FF] text-[#2563EB]'
                      : 'text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]',
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>
      </div>

      {collapsed
        ? collapsedFooter && (
            <div className="border-t border-[#E2E8F0] p-2.5 shrink-0">
              {collapsedFooter}
            </div>
          )
        : footer && (
            <div className="border-t border-[#E2E8F0] p-4 shrink-0">{footer}</div>
          )}
    </div>
  );
}

export function Sidebar({
  items,
  sectionLabel,
  logoTo = '/',
  footer,
  collapsedFooter,
  collapsed = false,
  onToggleCollapse,
  mobileOpen,
  onMobileClose,
}: SidebarProps) {
  return (
    <>
      {/* Tablet (768px–1023px collapsible) and Laptop/Desktop (1024px+ full) sidebar */}
      <aside
        className={cn(
          'hidden md:fixed md:inset-y-0 md:left-0 md:z-30 md:flex md:flex-col border-r border-[#E2E8F0] bg-white transition-[width] duration-200 ease-out',
          collapsed ? 'md:w-20' : 'md:w-64',
        )}
      >
        <SidebarContent
          items={items}
          sectionLabel={sectionLabel}
          logoTo={logoTo}
          footer={footer}
          collapsedFooter={collapsedFooter}
          collapsed={collapsed}
          onToggleCollapse={onToggleCollapse}
        />
      </aside>

      {/* Mobile (<768px) animated slide-in drawer */}
      <div
        className={cn(
          'fixed inset-0 z-50 md:hidden transition-opacity duration-200 ease-out',
          mobileOpen
            ? 'opacity-100 pointer-events-auto'
            : 'opacity-0 pointer-events-none',
        )}
        role="dialog"
        aria-modal="true"
        aria-hidden={!mobileOpen}
        aria-label="Mobile navigation drawer"
      >
        <div
          className="fixed inset-0 bg-[#0F172A]/45 backdrop-blur-[1px]"
          onClick={onMobileClose}
          aria-hidden="true"
        />
        <div
          className={cn(
            'fixed inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl transition-transform duration-200 ease-out',
            mobileOpen ? 'translate-x-0' : '-translate-x-full',
          )}
        >
          <button
            type="button"
            onClick={onMobileClose}
            tabIndex={mobileOpen ? 0 : -1}
            aria-label="Close navigation menu"
            className="absolute right-2.5 top-2.5 inline-flex h-11 w-11 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          <SidebarContent
            items={items}
            sectionLabel={sectionLabel}
            logoTo={logoTo}
            footer={footer}
            onNavigate={onMobileClose}
            isDrawer
          />
        </div>
      </div>
    </>
  );
}

export interface MobileBottomNavProps {
  items: SidebarNavItem[];
  ariaLabel: string;
}

export function MobileBottomNav({ items, ariaLabel }: MobileBottomNavProps) {
  return (
    <nav
      aria-label={ariaLabel}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E2E8F0] bg-white/95 backdrop-blur-xs md:hidden safe-bottom"
    >
      <div
        className="grid items-stretch"
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
      >
        {items.map((item) => {
          const Icon = item.icon;
          const label = item.shortLabel ?? item.label;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'relative flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] font-medium transition-colors min-w-0',
                  isActive
                    ? 'text-[#2563EB]'
                    : 'text-[#64748B] hover:text-[#0F172A]',
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0 left-1/2 h-0.5 w-8 -translate-x-1/2 rounded-b-full bg-[#2563EB]"
                    />
                  )}
                  <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span className="max-w-full truncate leading-none">
                    {label}
                  </span>
                </>
              )}
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
