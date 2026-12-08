'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Bell, Building2, Mail, MapPin, Shield } from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { UserAvatar } from '@/components/common/UserAvatar';
import { RoleBadge } from '@/components/common/RoleBadge';
import { AvailabilityStatus } from '@/types';

const AVAILABILITIES: AvailabilityStatus[] = [
  'Available',
  'In Meeting',
  'Focus Mode',
  'On Leave',
];

interface ProfileDraft {
  name?: string;
  roleTitle?: string;
  location?: string;
  bio?: string;
  availability?: AvailabilityStatus;
}

export function ProfileClient() {
  const { currentMember, permissions, updateProfile } = useWorkspace();

  const [draft, setDraft] = useState<ProfileDraft>({});
  const [isSaving, setIsSaving] = useState(false);

  if (!currentMember) return null;

  const name = draft.name ?? currentMember.name ?? '';
  const roleTitle = draft.roleTitle ?? currentMember.roleTitle ?? '';
  const location = draft.location ?? currentMember.location ?? '';
  const bio = draft.bio ?? currentMember.bio ?? '';
  const availability = draft.availability ?? currentMember.availability ?? 'Available';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || permissions.isReadOnly) return;
    setIsSaving(true);
    try {
      const ok = await updateProfile({
        name: name.trim() || currentMember.name,
        roleTitle: roleTitle.trim() || currentMember.roleTitle,
        location: location.trim(),
        bio: bio.trim(),
        availability,
      });
      if (ok) {
        setDraft({});
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-[960px] space-y-6">
      <PageHeader
        title="My Profile"
        subtitle="View your workspace identity, reporting line, and granted permissions."
        actions={
          <Link
            href="/dashboard/settings/notifications"
            prefetch={false}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Bell className="h-3.5 w-3.5 text-[#635BDB]" />
            Notification Preferences
          </Link>
        }
      />

      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
          <div className="flex items-center gap-4">
            <UserAvatar member={currentMember} size="lg" showAvailability />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-slate-900">
                  {currentMember.name}
                </h2>
                <RoleBadge role={currentMember.systemRole} />
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {currentMember.roleTitle} · {currentMember.department}
              </p>
              <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Mail className="h-3 w-3" />
                  {currentMember.email}
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3" />
                  {currentMember.location}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Building2 className="h-3 w-3" />
                  {currentMember.department}
                </span>
              </div>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="min-w-0">
              <label
                htmlFor="profile-name"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Full Name
              </label>
              <input
                id="profile-name"
                type="text"
                disabled={permissions.isReadOnly}
                value={name}
                onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 disabled:bg-slate-50 focus:border-[#635BDB] focus:outline-none"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="profile-title"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Job Title
              </label>
              <input
                id="profile-title"
                type="text"
                disabled={permissions.isReadOnly}
                value={roleTitle}
                onChange={(e) => setDraft((prev) => ({ ...prev, roleTitle: e.target.value }))}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 disabled:bg-slate-50 focus:border-[#635BDB] focus:outline-none"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="profile-location"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Location
              </label>
              <input
                id="profile-location"
                type="text"
                disabled={permissions.isReadOnly}
                value={location}
                onChange={(e) => setDraft((prev) => ({ ...prev, location: e.target.value }))}
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 disabled:bg-slate-50 focus:border-[#635BDB] focus:outline-none"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="profile-availability"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Availability
              </label>
              <select
                id="profile-availability"
                disabled={permissions.isReadOnly}
                value={availability}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    availability: e.target.value as AvailabilityStatus,
                  }))
                }
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm text-slate-900 disabled:bg-slate-50 focus:border-[#635BDB] focus:outline-none"
              >
                {AVAILABILITIES.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="profile-bio"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Bio
            </label>
            <textarea
              id="profile-bio"
              rows={2}
              disabled={permissions.isReadOnly}
              value={bio}
              onChange={(e) => setDraft((prev) => ({ ...prev, bio: e.target.value }))}
              className="w-full rounded-[10px] border border-slate-200 px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50 focus:border-[#635BDB] focus:outline-none"
            />
          </div>

          {!permissions.isReadOnly && (
            <div>
              <button
                type="submit"
                disabled={isSaving}
                className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-60"
              >
                {isSaving ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          )}
        </form>
      </div>

      {/* Granted Permissions Summary */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-[#635BDB]" />
          <h3 className="text-xs font-semibold text-slate-900">
            Active Role Permissions ({currentMember.permissions?.length ?? 0})
          </h3>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(currentMember.permissions ?? []).map((p) => (
            <span
              key={p}
              className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-700"
            >
              {p}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

