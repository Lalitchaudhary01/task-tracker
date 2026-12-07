'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bell,
  CheckCheck,
  ChevronRight,
  FolderKanban,
  ListTodo,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings,
  UserCircle,
  Users,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { UserAvatar } from '@/components/common/UserAvatar';
import { RoleBadge } from '@/components/common/RoleBadge';
import { formatRoleLabel } from '@/lib/auth-client';
import { cn } from '@/lib/utils';

const ROUTE_LABELS: Record<string, string> = {
  '/dashboard': 'Overview',
  '/dashboard/my-tasks': 'My Tasks',
  '/dashboard/tasks': 'Tasks',
  '/dashboard/projects': 'Projects',
  '/dashboard/users': 'User Management',
  '/dashboard/roles': 'Roles & Permissions',
  '/dashboard/analytics': 'Analytics',
  '/dashboard/reports': 'Reports',
  '/dashboard/audit-logs': 'Audit Logs',
  '/dashboard/team': 'Team Members',
  '/dashboard/calendar': 'Calendar',
  '/dashboard/notifications': 'Notifications',
  '/dashboard/profile': 'Profile',
  '/dashboard/my-documents': 'My Documents',
  '/dashboard/my-onboarding': 'My Onboarding',
  '/dashboard/my-training': 'My Training',
  '/dashboard/settings': 'Settings',
  '/dashboard/help': 'Help & Support',
};

interface HeaderProps {
  onOpenMobileNav: () => void;
}

export function Header({ onOpenMobileNav }: HeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    activeWorkspace,
    currentMember,
    activeRole,
    permissions,
    logout,
    tasks,
    projects,
    teamMembers,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    openTaskDrawer,
    openCreateTaskModal,
    openCreateProjectModal,
    getProjectById,
  } = useWorkspace();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const createRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (searchRef.current && !searchRef.current.contains(target)) {
        setSearchOpen(false);
      }
      if (createRef.current && !createRef.current.contains(target)) {
        setCreateOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(target)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const breadcrumbs = useMemo(() => {
    if (
      pathname.startsWith('/dashboard/projects/') &&
      pathname !== '/dashboard/projects'
    ) {
      const id = pathname.split('/').pop();
      const proj = getProjectById(id);
      return [
        { label: activeWorkspace.name, href: '/dashboard' },
        { label: 'Projects', href: '/dashboard/projects' },
        { label: proj?.name ?? 'Project Details', href: pathname },
      ];
    }
    const label = ROUTE_LABELS[pathname] ?? 'Overview';
    return [
      { label: activeWorkspace.name, href: '/dashboard' },
      { label, href: pathname },
    ];
  }, [pathname, activeWorkspace.name, getProjectById]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    return {
      tasks: tasks
        .filter(
          (t) =>
            t.title.toLowerCase().includes(q) || t.code.toLowerCase().includes(q)
        )
        .slice(0, 4),
      projects: projects
        .filter(
          (p) =>
            p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q)
        )
        .slice(0, 3),
      members: permissions.canViewUsers
        ? teamMembers
            .filter(
              (m) =>
                m.name.toLowerCase().includes(q) ||
                m.roleTitle.toLowerCase().includes(q)
            )
            .slice(0, 3)
        : [],
    };
  }, [searchQuery, tasks, projects, teamMembers, permissions.canViewUsers]);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const canQuickCreate =
    permissions.canCreateTask ||
    permissions.canCreateSelfTask ||
    permissions.canCreateProject;

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs lg:px-6">
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <nav aria-label="Breadcrumb" className="hidden sm:flex items-center gap-1.5 text-xs">
          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <React.Fragment key={`${idx}-${crumb.href}`}>
                {idx > 0 && (
                  <ChevronRight className="h-3.5 w-3.5 text-slate-300 shrink-0" />
                )}
                {isLast ? (
                  <span className="font-semibold text-slate-900 truncate max-w-[200px]">
                    {crumb.label}
                  </span>
                ) : (
                  <Link
                    href={crumb.href}
                    prefetch={false}
                    className="font-medium text-slate-500 hover:text-slate-800 truncate max-w-[180px]"
                  >
                    {crumb.label}
                  </Link>
                )}
              </React.Fragment>
            );
          })}
        </nav>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Global Search */}
        <div className="relative" ref={searchRef}>
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Search..."
              aria-label="Global workspace search"
              className="h-8 w-28 sm:w-56 md:w-60 rounded-[10px] border border-slate-200 bg-slate-50/70 pl-8 pr-3 sm:pr-12 text-xs text-slate-900 placeholder:text-slate-400 transition-all focus:w-40 sm:focus:w-72 focus:border-[#635BDB] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
            />
            <kbd className="pointer-events-none absolute right-2 hidden rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-400 sm:inline-block">
              ⌘K
            </kbd>
          </div>

          {searchOpen && searchQuery.trim() && searchResults && (
            <div className="fixed inset-x-3 top-14 sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-1.5 sm:w-[min(92vw,360px)] rounded-xl border border-slate-200 bg-white p-2 shadow-xl z-40">
              {searchResults.tasks.length === 0 &&
              searchResults.projects.length === 0 &&
              searchResults.members.length === 0 ? (
                <p className="px-3 py-6 text-center text-xs text-slate-500">
                  No matches found for &ldquo;{searchQuery}&rdquo;
                </p>
              ) : (
                <div className="max-h-80 overflow-y-auto space-y-2.5">
                  {searchResults.tasks.length > 0 && (
                    <div>
                      <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Tasks
                      </div>
                      {searchResults.tasks.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            openTaskDrawer(t.id);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-slate-50"
                        >
                          <ListTodo className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span className="font-mono text-[11px] text-slate-500 shrink-0">
                            {t.code}
                          </span>
                          <span className="truncate font-medium text-slate-800">
                            {t.title}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.projects.length > 0 && (
                    <div>
                      <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Projects
                      </div>
                      {searchResults.projects.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            router.push(`/dashboard/projects/${p.id}`);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-slate-50"
                        >
                          <FolderKanban className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span className="truncate font-medium text-slate-800">
                            {p.name}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.members.length > 0 && (
                    <div>
                      <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Team Members
                      </div>
                      {searchResults.members.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            router.push(
                              permissions.canCreateUsers || permissions.canEditUsers
                                ? '/dashboard/users'
                                : '/dashboard/team'
                            );
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-slate-50"
                        >
                          <Users className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span className="font-medium text-slate-800">
                            {m.name}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            · {m.roleTitle}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Quick Create — only if role has create permission */}
        {canQuickCreate && (
          <div className="relative" ref={createRef}>
            <button
              type="button"
              onClick={() => setCreateOpen((v) => !v)}
              aria-expanded={createOpen}
              aria-label="Quick create"
              title="Quick create"
              className="inline-flex h-8 items-center gap-1 rounded-[10px] bg-[#635BDB] px-2.5 text-xs font-medium text-white transition-colors hover:bg-[#5249C9]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Create</span>
            </button>

            {createOpen && (
              <div className="absolute right-0 mt-1.5 w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
                <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Quick Create
                </div>
                {(permissions.canCreateTask || permissions.canCreateSelfTask) && (
                  <button
                    type="button"
                    onClick={() => {
                      setCreateOpen(false);
                      openCreateTaskModal();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <ListTodo className="h-3.5 w-3.5 text-[#635BDB]" />
                    {permissions.canCreateTask ? 'New Task' : 'Plan Self Task'}
                  </button>
                )}
                {permissions.canCreateProject && (
                  <button
                    type="button"
                    onClick={() => {
                      setCreateOpen(false);
                      openCreateProjectModal();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <FolderKanban className="h-3.5 w-3.5 text-[#635BDB]" />
                    New Project
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Notifications */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setNotifOpen((v) => !v)}
            aria-expanded={notifOpen}
            aria-label="Notifications"
            className="relative inline-flex h-8 w-8 items-center justify-center rounded-[10px] border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#635BDB] px-1 text-[10px] font-semibold text-white">
                {unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="fixed inset-x-3 top-14 sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-1.5 sm:w-[min(92vw,340px)] rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden z-40">
              <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2.5">
                <span className="text-xs font-semibold text-slate-900">
                  Notifications ({unreadCount} unread)
                </span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void markAllNotificationsRead()}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#635BDB] hover:underline"
                  >
                    <CheckCheck className="h-3 w-3" />
                    Mark all read
                  </button>
                )}
              </div>
              <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                {notifications.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-400">
                    No notifications yet.
                  </div>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        void markNotificationRead(n.id);
                        setNotifOpen(false);
                        if (n.targetType === 'task' && n.targetId) {
                          openTaskDrawer(n.targetId);
                        } else {
                          router.push('/dashboard/notifications');
                        }
                      }}
                      className={cn(
                        'flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-slate-50',
                        !n.read && 'bg-indigo-50/35'
                      )}
                    >
                      <span
                        className={cn(
                          'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                          n.read ? 'bg-slate-200' : 'bg-[#635BDB]'
                        )}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {n.title}
                          </span>
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {n.timestamp}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-600 line-clamp-2">
                          {n.message}
                        </p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Authenticated User Profile Menu (No client-side role spoofing) */}
        {currentMember && (
          <div className="relative" ref={profileRef}>
            <button
              type="button"
              onClick={() => setProfileOpen((v) => !v)}
              aria-expanded={profileOpen}
              className="flex items-center gap-2 rounded-[10px] border border-slate-200 bg-white py-1 pl-1.5 pr-2.5 hover:bg-slate-50"
            >
              <UserAvatar member={currentMember} size="xs" />
              <div className="hidden md:block text-left">
                <div className="text-xs font-semibold text-slate-800 leading-none">
                  {currentMember.name.split(' ')[0]}
                </div>
                <div className="text-[10px] text-[#635BDB] font-medium leading-none mt-0.5">
                  {formatRoleLabel(activeRole ?? '')} · {currentMember.department}
                </div>
              </div>
            </button>

            {profileOpen && (
              <div className="absolute right-0 mt-1.5 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                <div className="border-b border-slate-100 px-2.5 pb-2.5 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {currentMember.name}
                    </p>
                    <RoleBadge role={currentMember.systemRole} />
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 truncate">
                    {currentMember.email}
                  </p>
                  <p className="mt-1 text-[10px] text-slate-400">
                    {currentMember.department} · {currentMember.permissions?.length ?? 0} permissions
                  </p>
                </div>

                <div className="pt-1.5 space-y-0.5">
                  <Link
                    href="/dashboard/profile"
                    prefetch={false}
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <UserCircle className="h-3.5 w-3.5 text-slate-400" />
                    My Profile &amp; Permissions
                  </Link>
                  {permissions.canViewSettings && (
                    <Link
                      href="/dashboard/settings"
                      prefetch={false}
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Settings className="h-3.5 w-3.5 text-slate-400" />
                      Workspace Settings
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      setProfileOpen(false);
                      await logout();
                      router.replace('/login');
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-rose-600 hover:bg-rose-50"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
