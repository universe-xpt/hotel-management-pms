'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, useRef } from 'react';
import { Nav, type NavItem } from './nav';
import { CustomDropdown } from './dropdown';
import { CommandSearchModal } from './command-search-modal';
import { ThemeToggle } from './theme-toggle';
import { PaletteSelector } from './palette-selector';
import { SubscriptionReminderPopup } from './subscription-reminder-popup';
import { AiAssistantWidget } from './ai-assistant-widget';

import { hasAnyRole, type Role, type WorkspaceOption } from '@erp/shared';
import { formatRoleSummary } from '@/lib/role-routing';

type PropertyOption = { id: string; name: string };
type FormAction = (formData: FormData) => void | Promise<void>;

const pageNames: Record<string, string> = {
  '/dashboard': 'Today at Front Desk',
  '/room-calendar': 'Room Calendar & Availability',
  '/room-calander': 'Room Calendar & Availability',
  '/tape-chart': 'Room Calendar & Availability',
  '/reservations': 'Bookings & Reservations',
  '/rooms': 'Rooms & Floors',
  '/guests': 'Guest Directory & Profiles',
  '/billing': 'Bills & Payments',
  '/housekeeping': 'Housekeeping & Cleaning',
  '/night-audit': 'Daily Closing (Night Audit)',
  '/compliance': 'Police Reports & Govt Form C',
  '/channel-manager': 'Online Booking Channels (OTAs)',
  '/restaurant': 'Restaurant & Dining',
  '/keycards': 'Room Keys & Locks',
  '/marketing': 'Guest Loyalty & Offers',
  '/staff': 'Staff & Roles',
  '/guide': 'Help & Training Guide',
  '/settings': 'Hotel Settings',
  '/super-admin': 'All Hotel Branches',
  '/platform-admin': 'Platform Founder HQ',
  '/upgrade': 'Subscription Plans',
  '/profile': 'My Staff Profile',
};

export function AppShell({
  children,
  tenantId,
  property,
  properties,
  workspaces = [],
  fullName,
  role,
  roles,
  plan,
  readOnly,
  items,
  selectProperty,
  createProperty,
  logout,
}: {
  children: ReactNode;
  tenantId: string;
  property: PropertyOption;
  properties: PropertyOption[];
  workspaces?: WorkspaceOption[];
  fullName: string;
  role: string;
  roles?: Role[];
  plan: string | null;
  readOnly: boolean;
  items: NavItem[];
  selectProperty: FormAction;
  createProperty: FormAction;
  logout: FormAction;
}) {
  const pathname = usePathname();
  const effectiveRoles = (roles && roles.length > 0 ? roles : [role]) as Role[];
  const isOwnerRole = hasAnyRole(effectiveRoles, ['owner']);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [addPropertyOpen, setAddPropertyOpen] = useState(false);
  const propertyFormRef = useRef<HTMLFormElement>(null);

  // Global Ctrl+K / Cmd+K search listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    setCollapsed(window.localStorage.getItem('erp.sidebar.collapsed') === 'true');
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  // Handle Escape key to close mobile navigation
  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen]);

  function toggleCollapsed() {
    setCollapsed((value) => {
      window.localStorage.setItem('erp.sidebar.collapsed', String(!value));
      return !value;
    });
  }

  const initials = fullName
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const tierBadge =
    plan === 'enterprise'
      ? { label: 'Enterprise Edition', color: 'bg-amber-400/25 text-amber-200 border-amber-400/50' }
      : plan === 'growth' || plan === 'plus'
      ? { label: 'Growth Edition', color: 'bg-teal-400/25 text-teal-200 border-teal-400/50' }
      : { label: 'Starter Edition', color: 'bg-white/15 text-white border-white/30' };

  return (
    <div className="min-h-dvh md:flex bg-ground">
      {/* Skip to Main Content Link for Keyboard and Screen-Reader Users (WCAG 2.2 AA) */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-xl focus:bg-slate-900 focus:px-4 focus:py-2.5 focus:text-xs focus:font-bold focus:text-white focus:shadow-xl focus:ring-2 focus:ring-amber-400 focus:outline-none"
      >
        Skip to main content
      </a>

      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm lg:hidden animate-in fade-in-50 cursor-pointer"
        />
      )}

      {/* Main Sidebar Navigation - Drawer on mobile/tablets (<1024px), fixed on desktop (>=1024px) */}
      <aside
        id="app-navigation"
        className={`fixed inset-y-0 left-0 z-50 flex w-[min(85vw,300px)] flex-col border-r border-border bg-sidebar px-4 py-5 text-sidebar-foreground shadow-2xl transition-all duration-200 lg:h-screen lg:h-dvh lg:translate-x-0 ${
          collapsed ? 'lg:w-[84px] lg:px-3' : 'lg:w-[280px] lg:px-4'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Brand / Property Header */}
        <div className={`flex min-h-12 items-center gap-3.5 px-1 ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}>
          <div
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sidebar-accent text-sidebar-foreground ring-1 ring-border shadow-sm"
            aria-hidden
          >
            <HotelMark />
          </div>
          <div className={`${collapsed ? 'lg:hidden' : ''} min-w-0 flex-1`}>
            <p className="truncate font-display text-[15px] font-bold tracking-tight text-sidebar-foreground leading-tight">
              {property.name}
            </p>
            <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Hotel Operations PMS
            </p>
          </div>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
            className="ml-auto rounded-lg p-2 text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground lg:hidden cursor-pointer"
          >
            <CloseIcon />
          </button>
        </div>

        {/* Multi-Hotel / Multi-Property Switcher */}
        {(workspaces.length > 1 || properties.length > 1) && (
          <form
            ref={propertyFormRef}
            action={selectProperty}
            className={`mt-4 rounded-xl border border-border bg-sidebar-accent/50 p-2.5 backdrop-blur-xs ${
              collapsed ? 'lg:hidden' : ''
            }`}
          >
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="sidebar-property"
                className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground"
              >
                {workspaces.some((w) => w.tenantId !== tenantId) ? 'Hotel Dashboard' : 'Active Property'}
              </label>
              {workspaces.length > 1 && (
                <Link
                  href="/select-hotel"
                  className="text-[10px] font-semibold text-primary hover:underline"
                >
                  All Hotels
                </Link>
              )}
            </div>
            <CustomDropdown
              id="sidebar-property"
              name="propertyId"
              defaultValue={
                workspaces.length > 1
                  ? `${tenantId}:${property.id}`
                  : property.id
              }
              size="sm"
              options={
                workspaces.length > 1
                  ? workspaces.map((w) => {
                      const baseLabel =
                        w.propertyName &&
                        w.propertyName.trim().toLowerCase() !== w.tenantName.trim().toLowerCase()
                          ? `${w.tenantName} — ${w.propertyName}`
                          : w.tenantName;
                      return {
                        value: `${w.tenantId}:${w.propertyId}`,
                        label: `${baseLabel} (${formatRoleSummary(w.role, w.roles)})`,
                      };
                    })
                  : properties.map((item) => ({
                      value: item.id,
                      label: item.name,
                    }))
              }
              onChange={() => {
                setTimeout(() => {
                  propertyFormRef.current?.requestSubmit();
                }, 50);
              }}
              aria-label="Active Hotel Workspace"
            />
          </form>
        )}

        {/* Navigation Items (Grouped) */}
        <div className="mt-5 min-h-0 flex-1 overflow-y-auto pr-1.5 custom-scrollbar">
          <Nav items={items} collapsed={collapsed} onNavigate={() => setMobileOpen(false)} />
        </div>

        {/* Add Property Action for Owners */}
        {isOwnerRole && (
          <div className={`border-t border-border pt-3.5 ${collapsed ? 'lg:hidden' : ''}`}>
            <button
              type="button"
              onClick={() => setAddPropertyOpen((open) => !open)}
              aria-expanded={addPropertyOpen}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-bold text-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground transition-colors cursor-pointer"
            >
              <span>{addPropertyOpen ? '✕ Cancel' : '+ Add hotel property'}</span>
            </button>
            {addPropertyOpen && (
              <form action={createProperty} className="mt-2 space-y-2 px-1">
                <label htmlFor="new-property-name" className="sr-only">
                  New property name
                </label>
                <input
                  id="new-property-name"
                  name="name"
                  required
                  minLength={2}
                  maxLength={120}
                  placeholder="e.g. Sea Breeze Resort"
                  className="h-9 w-full rounded-xl border border-border bg-card px-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                />
                <button className="h-8 w-full rounded-xl bg-primary px-3 text-xs font-bold text-primary-foreground hover:opacity-90 transition-opacity cursor-pointer">
                  Create and switch
                </button>
              </form>
            )}
          </div>
        )}

        {/* User Profile Bar */}
        <div
          className={`mt-3 flex items-center gap-3 border-t border-border px-1 pt-3.5 ${
            collapsed ? 'lg:justify-center lg:px-0' : ''
          }`}
        >
          <Link
            href="/profile"
            title="My profile and contact details"
            className={`group flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-1.5 outline-none transition-all hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-primary ${
              collapsed ? 'lg:flex-none lg:justify-center' : ''
            }`}
          >
            <div
              className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sidebar-accent text-xs font-bold text-sidebar-foreground ring-1 ring-border shadow-sm"
              aria-hidden
            >
              {initials}
            </div>
            <div className={`${collapsed ? 'lg:hidden' : ''} min-w-0 flex-1 text-left`}>
              <p className="truncate text-[13.5px] font-semibold text-sidebar-foreground group-hover:text-sidebar-foreground/80 transition-colors">
                {fullName}
              </p>
              <div className="mt-0.5 flex items-center gap-1.5 flex-wrap">
                <span className="capitalize text-[11px] font-medium text-muted-foreground" title={effectiveRoles.map((r) => formatRoleSummary(r)).join(', ')}>
                  {formatRoleSummary(role, effectiveRoles)}
                </span>
                <span
                  className="inline-flex rounded-full border border-border bg-sidebar-accent px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-sidebar-foreground/80"
                >
                  {tierBadge.label}
                </span>
              </div>
            </div>
          </Link>

          {!collapsed && (
            <form action={logout}>
              <button
                type="submit"
                aria-label="Sign out"
                title="Sign out of this session"
                className="rounded-xl p-2.5 text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground transition-colors cursor-pointer"
              >
                <SignOutIcon />
              </button>
            </form>
          )}
        </div>
      </aside>

      {/* Main Content Area - Offset by fixed sidebar width on desktop */}
      <div
        className={`min-w-0 flex-1 transition-all duration-200 ${
          collapsed ? 'lg:pl-[84px]' : 'lg:pl-[280px]'
        }`}
      >
        {/* Sticky Top Header */}
        <header className="sticky top-0 z-40 flex min-h-[56px] sm:min-h-[60px] items-center justify-between gap-2 sm:gap-4 border-b border-border bg-card/95 px-3 sm:px-6 lg:px-8 backdrop-blur-md shadow-2xs text-card-foreground">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <button
              type="button"
              aria-label="Open navigation"
              aria-expanded={mobileOpen}
              aria-controls="app-navigation"
              onClick={() => setMobileOpen(true)}
              className="grid h-8 w-8 sm:h-9 sm:w-9 shrink-0 place-items-center rounded-xl border border-border bg-card text-foreground shadow-2xs hover:bg-muted/50 lg:hidden transition-colors cursor-pointer"
            >
              <MenuIcon />
            </button>
            <button
              type="button"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={toggleCollapsed}
              className="hidden h-9 w-9 shrink-0 place-items-center rounded-xl border border-border bg-card text-muted-foreground shadow-2xs hover:bg-muted/50 lg:grid transition-colors cursor-pointer"
            >
              <CollapseIcon collapsed={collapsed} />
            </button>

            {/* Breadcrumb Navigation - Responsive: Compact on mobile, full on tablet/desktop */}
            <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
              <ol className="flex items-center gap-1.5 sm:gap-2 text-xs font-medium list-none p-0 m-0">
                <li className="hidden sm:inline text-muted-foreground truncate max-w-[120px] lg:max-w-none">{property.name}</li>
                <li className="hidden sm:inline text-border shrink-0" aria-hidden="true">/</li>
                <li className="font-semibold text-foreground truncate max-w-[110px] sm:max-w-[200px] lg:max-w-none" aria-current="page">
                  {pageNames[pathname] ?? 'Hotel Operations'}
                </li>
              </ol>
            </nav>
          </div>

          {/* Header Right Actions */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            {/* Universal Search (Ctrl + K) Button */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex items-center justify-center h-8 sm:h-9 px-2.5 sm:px-3.5 rounded-full border border-border bg-card text-xs font-semibold text-foreground shadow-2xs hover:bg-muted/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer shrink-0"
              title="Click or press Ctrl+K to search any page, room, or action"
            >
              <span className="text-sm">🔍</span>
              <span className="hidden md:inline md:ml-1.5">Search</span>
              <kbd className="hidden lg:inline-block rounded bg-muted px-1.5 py-0.2 text-[10px] font-mono text-muted-foreground border border-border ml-1.5">
                Ctrl K
              </kbd>
            </button>

            {/* Quick ERP Guide & Journeys Pill - Large Desktop only */}
            <Link
              href="/guide"
              className="hidden 2xl:inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold text-foreground shadow-2xs hover:bg-muted/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary shrink-0"
              title="Click to view SOP, Page Directory & Step-by-Step Journeys"
            >
              <span>📖 Journeys</span>
            </Link>

            {/* Live Indian Time & Date Capsule */}
            <span
              suppressHydrationWarning
              className="hidden 2xl:inline-flex items-center gap-2 rounded-full border border-border bg-card px-3.5 py-1 text-xs font-medium text-foreground shadow-2xs shrink-0"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
              {new Intl.DateTimeFormat('en-IN', {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                timeZone: 'Asia/Kolkata',
              }).format(new Date())}
            </span>

            {/* Tier / Edition Link Capsule - Desktop only to preserve tablet/mobile header space */}
            <Link
              href="/upgrade"
              className="hidden xl:inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold text-foreground shadow-2xs hover:bg-muted/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary shrink-0"
            >
              <span>{plan === 'enterprise' ? '👑 Enterprise' : plan === 'growth' || plan === 'plus' ? '⚡ Growth' : '🌱 Starter'}</span>
            </Link>

            {/* Role Badge */}
            <span className="hidden sm:inline-flex rounded-full border border-border bg-card px-2.5 sm:px-3 py-1 text-xs font-medium capitalize text-foreground shadow-2xs shrink-0">
              {role.replaceAll('_', ' ')}
            </span>

            {/* Theme Palette Switcher */}
            <PaletteSelector />

            {/* Theme Toggle (Light / Dark Mode) */}
            <ThemeToggle />
          </div>
        </header>

        {/* Page Content Body */}
        <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[1600px] px-3 py-4 sm:px-6 sm:py-8 lg:px-8 focus:outline-none">
          {readOnly ? (
            <div
              role="status"
              className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning/30 bg-warning/10 p-4 text-xs font-medium text-ink shadow-sm"
            >
              <div className="flex items-start gap-3">
                <span
                  className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-warning/20 text-xs font-bold text-amber-800"
                  aria-hidden
                >
                  !
                </span>
                <p>
                  <strong className="font-bold">Read-only mode:</strong> Your property subscription requires attention.
                  Data can be inspected, but charges, check-ins, and modifications are paused.
                </p>
              </div>
              {isOwnerRole && (
                <Link
                  href="/upgrade"
                  className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:opacity-90 transition shrink-0"
                >
                  Renew Plan →
                </Link>
              )}
            </div>
          ) : (
            <SubscriptionReminderPopup />
          )}
          {children}
        </main>
      </div>

      {/* Global Command Search Modal */}
      <CommandSearchModal isOpen={searchOpen} onClose={() => setSearchOpen(false)} />

      {/* Multi-Hotel AI Assistant Widget */}
      <AiAssistantWidget />
    </div>
  );
}

function HotelMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 20V6.5L12 3l8 3.5V20M2.5 20h19M8 8v2M12 8v2M16 8v2M8 13v2M12 13v7M16 13v2" />
    </svg>
  );
}

function MenuIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}

function SignOutIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 4H5.5A1.5 1.5 0 0 0 4 5.5v13A1.5 1.5 0 0 0 5.5 20H10M14 8l4 4-4 4M8 12h10" />
    </svg>
  );
}

function CollapseIcon({ collapsed }: { collapsed: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={`h-5 w-5 transition-transform duration-200 ${collapsed ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3.5" y="4" width="17" height="16" rx="2" />
      <path d="M9 4v16M14 9l-3 3 3 3" />
    </svg>
  );
}
