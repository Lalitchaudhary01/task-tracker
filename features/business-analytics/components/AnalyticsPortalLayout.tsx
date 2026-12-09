'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Briefcase,
  Building2,
  CalendarClock,
  ChevronRight,
  Coins,
  FileBarChart2,
  FileCog,
  Handshake,
  LayoutDashboard,
  LineChart,
  LogOut,
  Megaphone,
  Menu,
  Settings,
  Target,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { logoutAction } from '@/features/auth/actions/auth.actions';
import { PortalNotificationBell } from '@/features/notifications/components/PortalNotificationBell';
import { useGlobalToasts } from '@/components/providers/ToastProvider';
import { cn } from '@/lib/utils';
import { useAnalyticsContext } from '../hooks';
import type { AnalyticsPortalAccessContextDTO, AnalyticsRouteGroup } from '../types';
import { AnalyticsAccessDeniedCard } from './AnalyticsAccessDeniedCard';

interface AnalyticsPortalLayoutProps {
  context: AnalyticsPortalAccessContextDTO;
  children: React.ReactNode;
}

const ROUTE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  overview: LayoutDashboard,
  revenue: Coins,
  sales: TrendingUp,
  marketing: Megaphone,
  employees: Users,
  services: Briefcase,
  collections: Wallet,
  operations: Activity,
  partners: Handshake,
  reports: FileBarChart2,
  'custom-reports': FileCog,
  goals: Target,
  'scheduled-reports': CalendarClock,
  settings: Settings,
};

const GROUP_LABELS: Record<AnalyticsRouteGroup, string> = {
  CORE: 'Executive',
  DOMAINS: 'Functional Domains',
  MIS_GOVERNANCE: 'MIS, Targets & Settings',
};

const GROUP_ORDER: AnalyticsRouteGroup[] = ['CORE', 'DOMAINS', 'MIS_GOVERNANCE'];

function AnalyticsSidebarContent({
  context,
  pathname,
  onNavigate,
}: {
  context: AnalyticsPortalAccessContextDTO;
  pathname: string;
  onNavigate?: () => void;
}) {
  const { authorizedRoutes } = useAnalyticsContext(context, pathname);

  const isPathActive = (href: string) =>
    href === '/analytics'
      ? pathname === '/analytics'
      : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 px-4">
        <Link
          href="/analytics"
          prefetch={false}
          onClick={onNavigate}
          className="flex items-center gap-2.5"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#635BDB] text-white shadow-xs">
            <LineChart className="h-4 w-4" />
          </div>
          <div className="leading-tight">
            <span className="block text-sm font-semibold tracking-tight text-slate-900">
              Analytics & MIS
            </span>
            <span className="block text-[10px] font-medium uppercase tracking-wider text-[#5249C9]">
              ArthoVista Portal
            </span>
          </div>
        </Link>
      </div>

      <div className="px-3 pt-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Workspace Scope
          </p>
          <p className="mt-0.5 truncate text-xs font-medium text-slate-800">
            {context.workspaceName}
          </p>
        </div>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {GROUP_ORDER.map((group) => {
          const items = authorizedRoutes.filter((r) => r.group === group);
          if (items.length === 0) return null;

          return (
            <div key={group}>
              <div className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {GROUP_LABELS[group]}
              </div>
              <div className="space-y-0.5">
                {items.map((item) => {
                  const active = isPathActive(item.href);
                  const Icon = ROUTE_ICONS[item.key] || BarChart3;

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      prefetch={false}
                      onClick={onNavigate}
                      className={cn(
                        'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors',
                        active
                          ? 'bg-indigo-50/90 text-[#5249C9]'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      )}
                    >
                      <Icon
                        className={cn(
                          'h-4 w-4 shrink-0',
                          active ? 'text-[#5249C9]' : 'text-slate-400'
                        )}
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-3 space-y-1.5">
        <div className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
          <div className="flex items-center justify-between">
            <span className="font-medium text-slate-700">Active MIS Grants</span>
            <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#5249C9] ring-1 ring-slate-200">
              {context.grantedPermissions.length}
            </span>
          </div>
          <p className="mt-1 truncate text-[10px] text-slate-500">
            Role: {context.roleTitle}
          </p>
        </div>

        <Link
          href="/dashboard"
          prefetch={false}
          onClick={onNavigate}
          className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5 text-slate-400" />
          Back to Task Tracker
        </Link>
      </div>
    </div>
  );
}

export function AnalyticsPortalLayout({
  context,
  children,
}: AnalyticsPortalLayoutProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { pushToast } = useGlobalToasts();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    await logoutAction();
    pushToast({
      title: 'Signed out of ArthoVista Workspace',
      variant: 'default',
    });
    router.replace('/login');
  };

  const { activeRoute, sectionAllowed } = useAnalyticsContext(context, pathname);

  return (
    <div className="flex min-h-screen bg-[#F8F9FB]">
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:block">
        <AnalyticsSidebarContent context={context} pathname={pathname} />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col bg-white shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Close navigation menu"
            >
              <X className="h-4 w-4" />
            </button>
            <AnalyticsSidebarContent
              context={context}
              pathname={pathname}
              onNavigate={() => setMobileOpen(false)}
            />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 min-w-0">
              <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span className="hidden font-medium text-slate-700 sm:inline">
                Business Analytics & MIS
              </span>
              <ChevronRight className="hidden h-3.5 w-3.5 text-slate-300 sm:inline" />
              <span className="truncate font-semibold text-slate-900">
                {activeRoute?.label ?? 'Portal'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <PortalNotificationBell />
            {context.isMainAdmin && (
              <span className="hidden items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-[#5249C9] md:inline-flex">
                Admin Oversight
              </span>
            )}
            <div className="hidden items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 sm:flex">
              <span
                className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-white"
                style={{ backgroundColor: context.avatarColor || '#635BDB' }}
              >
                {context.userInitials}
              </span>
              <span className="text-xs font-medium text-slate-700">
                {context.userName}
              </span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
              title="Sign Out"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <div className="mx-auto max-w-7xl">
            {sectionAllowed ? (
              children
            ) : (
              <AnalyticsAccessDeniedCard
                message={`Your role does not include "${activeRoute?.requiredPermission}" required for the ${activeRoute?.label ?? 'requested'} view.`}
                requiredPermission={activeRoute?.requiredPermission}
                isMainAdmin={context.isMainAdmin}
                backHref="/analytics"
                backLabel="Back to Analytics Portal"
              />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
