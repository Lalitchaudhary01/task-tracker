'use client';

import React from 'react';
import {
  Clock,
  FolderOpen,
  Lock,
  ShieldCheck,
  UserMinus,
  Users,
} from 'lucide-react';
import { formatTimestamp } from '@/lib/utils';
import type { TeamAccessAnalyticsDTO } from '../types';

interface AccessAnalyticsProps {
  analytics: TeamAccessAnalyticsDTO;
  onSelectEmployee: (userId: string) => void;
  onFilterExpiringSoon: () => void;
  onFilterUnassigned: () => void;
}

export function AccessAnalytics({
  analytics,
  onSelectEmployee,
  onFilterExpiringSoon,
  onFilterUnassigned,
}: AccessAnalyticsProps) {
  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-slate-900">Employee Access Analytics</h2>
        <p className="text-xs text-slate-500">
          Governance insights across assigned folders, sensitive folder access, expiring grants, and elevated capabilities.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {/* Top Assigned Employees */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <Users className="h-3.5 w-3.5 text-[#635BDB]" />
              Top Assigned Employees
            </span>
            <span className="text-[10px] font-medium text-slate-400">Folder count</span>
          </div>
          <div className="mt-3 space-y-2">
            {analytics.topAssignedEmployees.length === 0 ? (
              <p className="text-xs text-slate-400">No active folder assignments yet.</p>
            ) : (
              analytics.topAssignedEmployees.map((emp) => (
                <button
                  key={emp.userId}
                  type="button"
                  onClick={() => onSelectEmployee(emp.userId)}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2 text-left text-xs hover:border-indigo-200 hover:bg-indigo-50/30 cursor-pointer"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{emp.name}</p>
                    <p className="text-[11px] text-slate-500">{emp.departmentName}</p>
                  </div>
                  <div className="text-right">
                    <span className="font-semibold text-slate-900">
                      {emp.assignedFoldersCount} folders
                    </span>
                    <p className="text-[10px] font-medium text-indigo-600">{emp.label}</p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Sensitive Folder Access */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <Lock className="h-3.5 w-3.5 text-rose-500" />
              Sensitive Folder Coverage
            </span>
            <span className="text-[10px] font-medium text-slate-400">Restricted nodes</span>
          </div>
          <div className="mt-3 space-y-2">
            {analytics.sensitiveFolderAccess.length === 0 ? (
              <p className="text-xs text-slate-400">No employees hold sensitive folder access.</p>
            ) : (
              analytics.sensitiveFolderAccess.map((emp) => (
                <button
                  key={emp.userId}
                  type="button"
                  onClick={() => onSelectEmployee(emp.userId)}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2 text-left text-xs hover:border-rose-200 hover:bg-rose-50/30 cursor-pointer"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{emp.name}</p>
                    <p className="text-[11px] text-slate-500">{emp.departmentName}</p>
                  </div>
                  <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                    {emp.sensitiveFoldersCount} sensitive
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Expiring Access Soon */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <Clock className="h-3.5 w-3.5 text-amber-500" />
              Expiring Access (7 Days)
            </span>
            <button
              type="button"
              onClick={onFilterExpiringSoon}
              className="text-[11px] font-semibold text-[#635BDB] hover:underline cursor-pointer"
            >
              Filter Table
            </button>
          </div>
          <div className="mt-3 space-y-2">
            {analytics.expiringAccessEmployees.length === 0 ? (
              <p className="text-xs text-slate-400">No grants expiring within 7 days.</p>
            ) : (
              analytics.expiringAccessEmployees.map((emp) => (
                <button
                  key={emp.userId}
                  type="button"
                  onClick={() => onSelectEmployee(emp.userId)}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2 text-left text-xs hover:border-amber-200 hover:bg-amber-50/30 cursor-pointer"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{emp.name}</p>
                    <p className="text-[11px] text-slate-500">
                      Next expiry {formatTimestamp(emp.earliestExpiry)}
                    </p>
                  </div>
                  <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                    {emp.expiringCount} expiring
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Elevated Capabilities (Delete / Share) */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <ShieldCheck className="h-3.5 w-3.5 text-violet-600" />
              Elevated Capabilities
            </span>
            <span className="text-[10px] font-medium text-slate-400">Delete / Share</span>
          </div>
          <div className="mt-3 space-y-2">
            {analytics.broadCapabilityEmployees.length === 0 ? (
              <p className="text-xs text-slate-400">No employees with Delete or Share access.</p>
            ) : (
              analytics.broadCapabilityEmployees.map((emp) => (
                <button
                  key={emp.userId}
                  type="button"
                  onClick={() => onSelectEmployee(emp.userId)}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2 text-left text-xs hover:border-violet-200 hover:bg-violet-50/30 cursor-pointer"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{emp.name}</p>
                    <p className="text-[11px] text-slate-500">
                      Delete: {emp.canDeleteCount} · Share: {emp.canShareCount}
                    </p>
                  </div>
                  <span className="rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
                    {emp.label}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Broadly Shared Folders */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <FolderOpen className="h-3.5 w-3.5 text-sky-600" />
              Broadly Shared Folders
            </span>
            <span className="text-[10px] font-medium text-slate-400">Coverage</span>
          </div>
          <div className="mt-3 space-y-2">
            {analytics.broadFolders.length === 0 ? (
              <p className="text-xs text-slate-400">No broad folder distributions detected.</p>
            ) : (
              analytics.broadFolders.map((folder) => (
                <div
                  key={folder.folderId}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">{folder.clientName}</p>
                    <p className="truncate font-mono text-[11px] text-slate-500">
                      {folder.folderPath}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="font-semibold text-slate-900">
                      {folder.employeeCount} users
                    </span>
                    <p className="text-[10px] font-medium text-amber-700">{folder.label}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Unassigned Employees */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <UserMinus className="h-3.5 w-3.5 text-slate-500" />
              Unassigned Employees
            </span>
            <button
              type="button"
              onClick={onFilterUnassigned}
              className="text-[11px] font-semibold text-[#635BDB] hover:underline cursor-pointer"
            >
              Filter Table
            </button>
          </div>
          <div className="mt-3 space-y-2">
            {analytics.unassignedEmployees.length === 0 ? (
              <p className="text-xs text-slate-400">Every active employee has folder access.</p>
            ) : (
              analytics.unassignedEmployees.slice(0, 5).map((emp) => (
                <button
                  key={emp.userId}
                  type="button"
                  onClick={() => onSelectEmployee(emp.userId)}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2 text-left text-xs hover:border-slate-300 cursor-pointer"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{emp.name}</p>
                    <p className="text-[11px] text-slate-500">{emp.departmentName}</p>
                  </div>
                  <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-500">
                    {emp.systemRole}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
