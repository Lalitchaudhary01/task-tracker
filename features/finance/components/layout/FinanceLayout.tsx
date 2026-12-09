'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  BadgeIndianRupee,
  BarChart3,
  Building2,
  CalendarClock,
  ChevronRight,
  CreditCard,
  FileText,
  Landmark,
  Layers,
  Link2,
  LogOut,
  Menu,
  Receipt,
  RotateCcw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { logoutAction } from '@/features/auth/actions/auth.actions';
import { PortalNotificationBell } from '@/features/notifications/components/PortalNotificationBell';
import { useGlobalToasts } from '@/components/providers/ToastProvider';
import { FINANCE_ROUTES } from '../../constants/navigation';
import type { FinanceAccessContextDTO } from '../../types';
import { formatFinanceRoleDisplay } from '../../utils/format';

function getRouteIcon(key: string) {
  switch (key) {
    case 'overview':
      return BadgeIndianRupee;
    case 'clients':
      return Building2;
    case 'contracts':
      return FileText;
    case 'schedules':
      return CalendarClock;
    case 'installments':
      return Layers;
    case 'milestones':
      return Wallet;
    case 'payment-links':
      return Link2;
    case 'transactions':
      return CreditCard;
    case 'reconciliation':
      return ShieldAlert;
    case 'collections':
      return Receipt;
    case 'refunds':
      return RotateCcw;
    case 'reports':
      return BarChart3;
    case 'settings':
      return Settings;
    default:
      return Landmark;
  }
}

interface FinanceSidebarProps {
  context: FinanceAccessContextDTO;
  onNavigate?: () => void;
  mobile?: boolean;
}

export function FinanceSidebar({
  context,
  onNavigate,
  mobile = false,
}: FinanceSidebarProps) {
  const pathname = usePathname();
  const activeRoutes = FINANCE_ROUTES.filter(
    (r) =>
      r.status === 'ACTIVE' &&
      (!r.requiredCapability || context.capabilities.includes(r.requiredCapability))
  );

  return (
    <aside
      className={cn(
        'flex h-full flex-col border-r border-slate-200/90 bg-white',
        mobile ? 'w-72' : 'hidden w-[264px] shrink-0 lg:flex'
      )}
    >
      {/* Brand Block */}
      <div className="flex h-16 items-center gap-3 border-b border-slate-100 px-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#635BDB] to-[#4338CA] text-white shadow-sm">
          <Landmark className="h-4.5 w-4.5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[14px] font-bold tracking-tight text-slate-900">
              ArthoVista Finance
            </span>
          </div>
          <p className="truncate text-[11px] font-medium text-slate-500">
            {context.workspaceName}
          </p>
        </div>
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        <div>
          <p className="mb-2 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Finance Navigation
          </p>
          <nav className="space-y-1">
            {activeRoutes.map((route) => {
              const Icon = getRouteIcon(route.key);
              const isActive =
                pathname === route.href || pathname.startsWith(`${route.href}/`);
              return (
                <Link
                  key={route.key}
                  href={route.href}
                  onClick={onNavigate}
                  className={cn(
                    'group flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-[13px] font-medium transition-colors',
                    isActive
                      ? 'bg-indigo-50/90 text-[#5249C9]'
                      : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                  )}
                >
                  <Icon
                    className={cn(
                      'h-4 w-4 shrink-0',
                      isActive
                        ? 'text-[#635BDB]'
                        : 'text-slate-400 group-hover:text-slate-600'
                    )}
                  />
                  <span className="truncate flex-1">{route.label}</span>
                  {isActive && (
                    <ChevronRight className="h-3.5 w-3.5 text-[#635BDB]" />
                  )}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Footer / Back links */}
      <div className="border-t border-slate-100 p-3 space-y-1.5">
        {context.canManageFinanceAccessInAdmin && (
          <Link
            href="/admin/finance-access"
            onClick={onNavigate}
            className="flex items-center gap-2 rounded-[10px] border border-indigo-100 bg-indigo-50/50 px-2.5 py-2 text-[12px] font-semibold text-[#5249C9] transition-colors hover:bg-indigo-50"
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Admin Finance Access</span>
          </Link>
        )}
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="flex items-center gap-2 rounded-[10px] px-2.5 py-2 text-[12px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span className="truncate">Back to Task Workspace</span>
        </Link>
      </div>
    </aside>
  );
}

interface FinanceLayoutProps {
  context: FinanceAccessContextDTO;
  children: React.ReactNode;
}

export function FinanceLayout({ context, children }: FinanceLayoutProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { pushToast } = useGlobalToasts();
  const [mobileOpen, setMobileOpen] = useState(false);

  const pageLabel = pathname.startsWith('/finance/settings')
    ? 'Finance Settings'
    : pathname.startsWith('/finance/schedules')
      ? 'Payment Schedules'
      : pathname.startsWith('/finance/installments')
        ? 'Installments'
        : pathname.startsWith('/finance/milestones')
          ? 'Milestones & Work Release'
          : pathname.startsWith('/finance/collections/reminders')
            ? 'Collections • Reminder Rules & Queue'
            : pathname.startsWith('/finance/collections/settings')
              ? 'Collections • Channels & Preferences'
              : pathname.startsWith('/finance/collections/activity')
                ? 'Collections • Follow-Up Activity'
                : pathname.startsWith('/finance/collections')
                  ? 'Collections & Overdue Follow-Up'
                  : pathname.startsWith('/finance/payment-links')
            ? 'Payment Links'
            : pathname.startsWith('/finance/transactions')
              ? 'Transactions Ledger'
              : pathname.startsWith('/finance/reconciliation')
                ? 'Reconciliation'
                : pathname.startsWith('/finance/contracts')
                  ? 'Contracts & Vault'
                  : pathname.startsWith('/finance/reports')
                    ? 'Financial Reports & Exports'
                    : pathname.startsWith('/finance/refunds')
                      ? 'Refund Management'
                      : 'Finance Overview';

  const handleLogout = async () => {
    await logoutAction();
    pushToast({
      title: 'Signed out of ArthoVista Workspace',
      variant: 'default',
    });
    router.replace('/login');
  };

  return (
    <div className="flex min-h-dvh bg-[#F8F9FB]">
      <FinanceSidebar context={context} />

      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden">
        {/* Finance Top Header */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200/80 bg-white/95 px-4 backdrop-blur-sm lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open Finance navigation"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-4.5 w-4.5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
              <span className="hidden sm:inline font-medium text-slate-500">
                Finance Panel
              </span>
              <ChevronRight className="hidden sm:inline h-3.5 w-3.5 text-slate-300" />
              <span className="truncate text-[13px] font-semibold text-slate-900">
                {pageLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <PortalNotificationBell buttonClassName="h-9 w-9" />
            <span
              className={cn(
                'hidden sm:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold',
                context.effectiveRole === 'ADMIN_OVERSIGHT' ||
                  context.effectiveRole === 'FINANCE_ADMIN'
                  ? 'border-indigo-200 bg-indigo-50 text-[#5249C9]'
                  : context.effectiveRole === 'FINANCE_EXECUTIVE'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-slate-100 text-slate-700'
              )}
            >
              <ShieldCheck className="h-3 w-3" />
              {formatFinanceRoleDisplay(context.effectiveRole)}
            </span>

            <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50/70 py-1 pl-1.5 pr-3">
              <span
                className="flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-semibold text-white"
                style={{ backgroundColor: context.avatarColor || '#635BDB' }}
              >
                {context.userInitials}
              </span>
              <div className="hidden md:block leading-tight">
                <p className="text-[12px] font-semibold text-slate-900">
                  {context.userName}
                </p>
                <p className="text-[10px] text-slate-500">{context.userEmail}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[12px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        <main className="w-full min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
          <div className="mx-auto max-w-[1360px]">{children}</div>
        </main>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 flex h-full">
            <FinanceSidebar
              context={context}
              mobile
              onNavigate={() => setMobileOpen(false)}
            />
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
              className="ml-2 mt-3 flex h-8 w-8 items-center justify-center rounded-full bg-white text-slate-600 shadow"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
