'use client';

import React from 'react';
import Link from 'next/link';
import { ProgressBar } from '@/components/common/ProgressBar';
import {
  ArrowRight,
  Building2,
  UserCheck,
  UserMinus,
  Users,
  UsersRound,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import type { HrAccessContextDTO, HrOverviewMetricsDTO } from '../types';
import { cn } from '@/lib/utils';

export function HrOverviewClient({
  context,
  metrics,
}: {
  context: HrAccessContextDTO;
  metrics: HrOverviewMetricsDTO;
}) {
  const kpiCards = [
    {
      label: 'Total Employees',
      value: metrics.totalEmployees,
      sub: `${metrics.softDeletedEmployees} soft-deleted preserved`,
      icon: Users,
      tone: 'bg-indigo-50 text-[#635BDB]',
    },
    {
      label: 'Active Employees',
      value: metrics.activeEmployees,
      sub: 'Enabled for workspace sign-in',
      icon: UserCheck,
      tone: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: 'Inactive Employees',
      value: metrics.inactiveEmployees,
      sub: 'Access paused, history intact',
      icon: UserMinus,
      tone: 'bg-amber-50 text-amber-600',
    },
    {
      label: 'Departments',
      value: metrics.departmentCount,
      sub: `${metrics.activeDepartmentCount} active`,
      icon: Building2,
      tone: 'bg-sky-50 text-sky-600',
    },
    {
      label: 'Teams',
      value: metrics.teamCount,
      sub: `${metrics.activeTeamCount} active`,
      icon: UsersRound,
      tone: 'bg-violet-50 text-violet-600',
    },
  ];

  const maxDeptCount = Math.max(
    1,
    ...metrics.employeesByDepartment.map((d) => d.total)
  );

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <PageHeader
        title="HR Overview"
        subtitle={`Database-backed workforce metrics for ${context.workspaceName}.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/hr/employees"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Directory
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            {context.canManageDepartments && (
              <Link
                href="/hr/departments"
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
              >
                Manage Departments
              </Link>
            )}
          </div>
        }
      />

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-xl border border-slate-200 bg-white p-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">
                  {card.label}
                </span>
                <span
                  className={cn(
                    'inline-flex h-8 w-8 items-center justify-center rounded-lg',
                    card.tone
                  )}
                >
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                {card.value}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">{card.sub}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Employees by Department */}
        <section className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Employees by Department
              </h2>
              <p className="text-xs text-slate-500">
                Active vs. inactive headcount and team distribution per department.
              </p>
            </div>
            <Link
              href="/hr/departments"
              className="text-xs font-medium text-[#635BDB] hover:underline"
            >
              View all
            </Link>
          </div>

          <div className="space-y-3">
            {metrics.employeesByDepartment.map((dept) => {
              const pct = Math.round((dept.total / maxDeptCount) * 100);
              return (
                <div
                  key={dept.departmentId}
                  className="rounded-xl border border-slate-100 bg-slate-50/60 p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 font-semibold text-slate-900">
                      <span>{dept.departmentName}</span>
                      {!dept.isActive && (
                        <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                          Inactive
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-600 tabular-nums">
                      <strong>{dept.active}</strong> active ·{' '}
                      <span>{dept.inactive}</span> inactive ·{' '}
                      <span>{dept.teamCount}</span> teams
                    </div>
                  </div>
                  <ProgressBar
                    value={dept.total === 0 ? 0 : Math.max(6, pct)}
                    size="md"
                    label={`${dept.departmentName} headcount share`}
                    trackClassName="bg-slate-200/70"
                    barClassName="transition-none"
                  />
                </div>
              );
            })}
          </div>
        </section>

        {/* Status & Employment Type Breakdown */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Employment Status
            </h2>
            <p className="text-xs text-slate-500">
              Current account lifecycle distribution.
            </p>
            <div className="mt-3 space-y-2">
              {metrics.employeesByStatus.map((item) => (
                <div
                  key={item.status}
                  className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
                >
                  <span className="font-medium text-slate-700">{item.label}</span>
                  <span className="font-bold text-slate-900 tabular-nums">
                    {item.count}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Employment Types
            </h2>
            <div className="mt-3 space-y-2">
              {metrics.employeesByEmploymentType.map((item) => (
                <div
                  key={item.employmentType}
                  className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
                >
                  <span className="font-medium text-slate-700">{item.label}</span>
                  <span className="font-bold text-slate-900 tabular-nums">
                    {item.count}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Recent Employees */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Recently Added Employees
            </h2>
            <p className="text-xs text-slate-500">
              Latest employee records created in the workspace.
            </p>
          </div>
          <Link
            href="/hr/employees"
            className="text-xs font-medium text-[#635BDB] hover:underline"
          >
            Open Directory
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {metrics.recentEmployees.map((emp) => (
            <div
              key={emp.id}
              className="flex items-center gap-3 rounded-xl border border-slate-200/80 p-3"
            >
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                style={{ backgroundColor: emp.avatarColor }}
              >
                {emp.initials}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold text-slate-900">
                  {emp.name}
                </div>
                <div className="truncate text-[11px] text-slate-500">
                  {emp.roleTitle} · {emp.departmentName}
                </div>
                <div className="mt-0.5 text-[10px] text-slate-400">
                  Joined {emp.joinedDate}
                  {emp.employeeCode ? ` · ${emp.employeeCode}` : ''}
                </div>
              </div>
              <span
                className={cn(
                  'rounded-md border px-1.5 py-0.5 text-[10px] font-medium',
                  emp.status === 'ACTIVE'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-slate-100 text-slate-600'
                )}
              >
                {emp.status === 'ACTIVE' ? 'Active' : 'Inactive'}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
