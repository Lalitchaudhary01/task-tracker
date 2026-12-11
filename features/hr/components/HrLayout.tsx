'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowLeft,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  CalendarRange,
  ChevronRight,
  Clock,
  FileBarChart2,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Megaphone,
  Menu,
  ScanFace,
  Settings,
  ShieldCheck,
  UserCog,
  UserMinus,
  UserPlus,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { WorkspaceNotificationBell } from '@/features/notifications/components/WorkspaceNotificationBell';
import { HR_ROUTES } from '../constants/navigation';
import type { HrAccessContextDTO } from '../types';

function getHrIcon(key: string) {
  switch (key) {
    case 'overview':
      return LayoutDashboard;
    case 'employees':
      return Users;
    case 'documents':
      return FileText;
    case 'offboarding':
      return UserMinus;
    case 'onboarding':
      return UserPlus;
    case 'training':
      return GraduationCap;
    case 'departments':
      return Building2;
    case 'teams':
      return UsersRound;
    case 'attendance':
      return Clock;
    case 'face-registration':
      return ScanFace;
    case 'leaves':
      return CalendarRange;
    case 'holidays':
    case 'events':
      return CalendarDays;
    case 'announcements':
      return Megaphone;
    case 'reports':
      return FileBarChart2;
    case 'settings':
      return Settings;
    default:
      return BriefcaseBusiness;
  }
}

function HrSidebar({
  context,
  onNavigate,
  mobile = false,
}: {
  context: HrAccessContextDTO;
  onNavigate?: () => void;
  mobile?: boolean;
}) {
  const pathname = usePathname();
  const visibleRoutes = HR_ROUTES.filter(
    (r) =>
      (!r.requiredPermission ||
        context.grantedPermissions.includes(r.requiredPermission)) &&
      (!r.anyOfPermissions ||
        r.anyOfPermissions.some((p) => context.grantedPermissions.includes(p)))
  );

  return (
    <aside
      className={cn(
        'flex h-full flex-col border-r border-slate-200/90 bg-white',
        mobile ? 'w-72' : 'hidden w-[264px] shrink-0 lg:flex'
      )}
    >
      <div className="flex h-16 items-center gap-3 border-b border-slate-100 px-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#635BDB] to-[#4338CA] text-white shadow-sm">
          <BriefcaseBusiness className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-bold tracking-tight text-slate-900">
            ArthoVista HR
          </div>
          <p className="truncate text-[11px] font-medium text-slate-500">
            {context.workspaceName}
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        <div>
          <p className="mb-2 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            HR Navigation
          </p>
          <nav className="space-y-1">
            {visibleRoutes.map((route) => {
              const Icon = getHrIcon(route.key);
              const isActive =
                route.href === '/hr'
                  ? pathname === '/hr'
                  : pathname === route.href || pathname.startsWith(`${route.href}/`);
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

        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Active HR Grants
          </div>
          <div className="flex flex-wrap gap-1">
            {context.grantedPermissions.map((perm) => (
              <span
                key={perm}
                className="rounded-md border border-indigo-200/80 bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#5249C9]"
              >
                {perm}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="border-t border-slate-100 p-3 space-y-1.5">
        {context.isMainAdmin && (
          <>
            <Link
              href="/dashboard/users"
              onClick={onNavigate}
              className="flex items-center gap-2 rounded-[10px] px-2.5 py-2 text-[12px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <UserCog className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span className="truncate">User Management</span>
            </Link>
            <Link
              href="/dashboard/roles"
              onClick={onNavigate}
              className="flex items-center gap-2 rounded-[10px] border border-indigo-100 bg-indigo-50/50 px-2.5 py-2 text-[12px] font-semibold text-[#5249C9] transition-colors hover:bg-indigo-50"
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Roles &amp; Permissions</span>
            </Link>
          </>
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

export function HrLayout({
  context,
  children,
}: {
  context: HrAccessContextDTO;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex h-dvh overflow-hidden bg-[#F8F9FB]">
      <HrSidebar context={context} />

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Close HR navigation"
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
          />
          <div className="relative z-10 flex h-full">
            <HrSidebar
              context={context}
              mobile
              onNavigate={() => setMobileOpen(false)}
            />
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close drawer"
              className="m-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-white text-slate-600 shadow"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-slate-200/80 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open HR navigation"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 truncate">
                HR &amp; Workforce Governance
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {context.workspaceName} · Role: {context.systemRole}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <WorkspaceNotificationBell
              enableTaskDrawer={false}
              buttonClassName="h-9 w-9"
            />
            <div
              className="flex h-8 w-8 items-center justify-center rounded-full text-[11px] font-bold text-white"
              style={{ backgroundColor: context.avatarColor }}
              title={`${context.userName} (${context.userEmail})`}
            >
              {context.userInitials}
            </div>
            <div className="hidden sm:block text-right leading-tight">
              <div className="text-xs font-semibold text-slate-900">
                {context.userName}
              </div>
              <div className="text-[10px] text-slate-500">{context.userEmail}</div>
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}
