'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Bell,
  Building,
  Palette,
  Shield,
  Sliders,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { AccessDenied } from '@/components/common/AccessDenied';
import { cn } from '@/lib/utils';

type SettingsTab = 'workspace' | 'notifications' | 'appearance' | 'governance';

const TABS: Array<{
  id: SettingsTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'workspace', label: 'Workspace', icon: Building },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'governance', label: 'RBAC & Governance', icon: Shield },
];

export function SettingsClient() {
  const { permissions, settings, updateSettings } = useWorkspace();

  const [activeTab, setActiveTab] = useState<SettingsTab>('workspace');
  const [draft, setDraft] = useState<{
    workspaceName?: string;
    workspaceSlug?: string;
    timezone?: string;
    workingDays?: string;
  }>({});

  const wsName = draft.workspaceName ?? settings.workspaceName;
  const wsSlug = draft.workspaceSlug ?? settings.workspaceSlug;
  const wsTimezone = draft.timezone ?? settings.timezone;
  const wsWorkingDays = draft.workingDays ?? settings.workingDays;

  if (!permissions.canViewSettings && !permissions.canEditSettings) {
    return (
      <AccessDenied
        title="System Settings Restricted (403)"
        description="Only ADMIN accounts can access or modify global system settings."
      />
    );
  }

  const handleSaveWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!permissions.canEditSettings) return;
    await updateSettings({
      workspaceName: wsName.trim() || settings.workspaceName,
      workspaceSlug: wsSlug.trim() || settings.workspaceSlug,
      timezone: wsTimezone,
      workingDays: wsWorkingDays,
    });
    setDraft({});
  };

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <PageHeader
        title="System Settings"
        subtitle="Configure company-wide workspace defaults, notification rules, and RBAC governance links."
        badge={
          <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-[#5249C9]">
            <Sliders className="h-3 w-3" />
            {permissions.canEditSettings ? 'ADMIN' : 'READ ONLY'}
          </span>
        }
      />

      {!permissions.canEditSettings && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          You have view-only access to workspace settings. Contact an administrator with settings permissions to make changes.
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div
          role="tablist"
          aria-label="Settings sections"
          className="flex overflow-x-auto border-b border-slate-200 px-3"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`tab-${tab.id}`}
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'relative flex shrink-0 items-center gap-2 px-3.5 py-3 text-xs font-medium transition-colors whitespace-nowrap',
                  selected
                    ? 'text-[#5249C9]'
                    : 'text-slate-500 hover:text-slate-800'
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                {selected && (
                  <span className="absolute inset-x-2 bottom-0 h-0.5 bg-[#635BDB]" />
                )}
              </button>
            );
          })}
        </div>

        <div className="p-6">
          {activeTab === 'workspace' && (
            <div role="tabpanel" aria-labelledby="tab-workspace" className="max-w-2xl space-y-6">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Workspace Configuration
                </h2>
                <p className="text-xs text-slate-500">
                  Company-wide regional settings, working hours, and workspace identifier.
                </p>
              </div>

              <form onSubmit={handleSaveWorkspace} className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="min-w-0">
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Workspace Name
                    </label>
                    <input
                      type="text"
                      disabled={!permissions.canEditSettings}
                      value={wsName}
                      onChange={(e) => setDraft((prev) => ({ ...prev, workspaceName: e.target.value }))}
                      className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Workspace Slug
                    </label>
                    <input
                      type="text"
                      disabled={!permissions.canEditSettings}
                      value={wsSlug}
                      onChange={(e) => setDraft((prev) => ({ ...prev, workspaceSlug: e.target.value }))}
                      className="h-9 w-full rounded-[10px] border border-slate-200 px-3 font-mono text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Timezone
                    </label>
                    <select
                      disabled={!permissions.canEditSettings}
                      value={wsTimezone}
                      onChange={(e) => setDraft((prev) => ({ ...prev, timezone: e.target.value }))}
                      className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
                    >
                      <option value="Asia/Kolkata (IST, UTC+05:30)">
                        Asia/Kolkata (IST, UTC+05:30)
                      </option>
                      <option value="UTC (GMT+00:00)">UTC (GMT+00:00)</option>
                      <option value="America/New_York (EST, UTC-05:00)">
                        America/New_York (EST, UTC-05:00)
                      </option>
                    </select>
                  </div>
                  <div className="min-w-0">
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Working Schedule
                    </label>
                    <input
                      type="text"
                      disabled={!permissions.canEditSettings}
                      value={wsWorkingDays}
                      onChange={(e) => setDraft((prev) => ({ ...prev, workingDays: e.target.value }))}
                      className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
                    />
                  </div>
                </div>

                {permissions.canEditSettings && (
                  <div className="pt-2">
                    <button
                      type="submit"
                      className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
                    >
                      Save Workspace Settings
                    </button>
                  </div>
                )}
              </form>
            </div>
          )}

          {activeTab === 'notifications' && (
            <div role="tabpanel" aria-labelledby="tab-notifications" className="max-w-2xl space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Notification Policies
                </h2>
                <p className="text-xs text-slate-500">
                  Configure workspace-wide assignment, deadline, and comment alert defaults.
                </p>
              </div>

              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {(
                  [
                    {
                      key: 'emailNotifications',
                      title: 'Daily Email Digest',
                      desc: 'Send morning summaries of overdue and upcoming tasks.',
                    },
                    {
                      key: 'deadlineReminders',
                      title: 'Upcoming Deadline Reminders',
                      desc: 'Notify assignees 24 hours before task deadlines.',
                    },
                    {
                      key: 'commentMentions',
                      title: 'Comments & Thread Updates',
                      desc: 'Alert teammates when comments are posted on their tasks.',
                    },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3.5"
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-900">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {item.desc}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      disabled={!permissions.canEditSettings}
                      checked={settings[item.key]}
                      onChange={(e) =>
                        void updateSettings({ [item.key]: e.target.checked })
                      }
                      className="h-4 w-4 rounded border-slate-300 text-[#635BDB] focus:ring-[#635BDB]"
                    />
                  </label>
                ))}
              </div>

              <div className="flex items-center justify-between gap-4 rounded-xl border border-indigo-200/80 bg-indigo-50/40 px-4 py-3.5">
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    Personal Notification Preferences
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Manage your personal In-App, Email, WhatsApp, category, and event overrides.
                  </div>
                </div>
                <Link
                  href="/dashboard/settings/notifications"
                  prefetch={false}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-[10px] border border-indigo-200 bg-white px-3 py-1.5 text-xs font-medium text-[#5249C9] hover:bg-indigo-50"
                >
                  Open Preferences
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          )}

          {activeTab === 'appearance' && (
            <div role="tabpanel" aria-labelledby="tab-appearance" className="max-w-2xl space-y-6">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Interface Defaults
                </h2>
                <p className="text-xs text-slate-500">
                  Set default task board view and layout density.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {(['comfortable', 'compact'] as const).map((density) => {
                  const selected = settings.density === density;
                  return (
                    <button
                      key={density}
                      type="button"
                      disabled={!permissions.canEditSettings}
                      onClick={() => void updateSettings({ density })}
                      className={cn(
                        'rounded-xl border p-4 text-left transition-colors',
                        selected
                          ? 'border-[#635BDB] bg-indigo-50/40'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      )}
                    >
                      <div className="text-xs font-semibold capitalize text-slate-900">
                        {density}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {density === 'comfortable'
                          ? 'Balanced padding for readability across cards and tables.'
                          : 'Higher information density for power users.'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'governance' && (
            <div role="tabpanel" aria-labelledby="tab-governance" className="max-w-2xl space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Security &amp; RBAC Governance
                </h2>
                <p className="text-xs text-slate-500">
                  Manage user accounts, role permissions, and global security audit logs from dedicated consoles.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Link
                  href="/dashboard/users"
                  prefetch={false}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 p-4 hover:border-[#635BDB]"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      User Management
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Create accounts, change roles, activate/deactivate users.
                    </p>
                  </div>
                  <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-medium text-[#635BDB]">
                    Open console <ArrowRight className="h-3 w-3" />
                  </span>
                </Link>

                <Link
                  href="/dashboard/roles"
                  prefetch={false}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 p-4 hover:border-[#635BDB]"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      Roles &amp; Permissions
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Manage custom roles and checkbox permission matrix.
                    </p>
                  </div>
                  <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-medium text-[#635BDB]">
                    Open matrix <ArrowRight className="h-3 w-3" />
                  </span>
                </Link>

                <Link
                  href="/dashboard/audit-logs"
                  prefetch={false}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 p-4 hover:border-[#635BDB]"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      Audit Logs
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Review immutable actor, target, and metadata logs.
                    </p>
                  </div>
                  <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-medium text-[#635BDB]">
                    Inspect logs <ArrowRight className="h-3 w-3" />
                  </span>
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
