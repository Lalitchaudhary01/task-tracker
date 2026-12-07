'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Command,
  Keyboard,
  LifeBuoy,
  MessageSquare,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { useWorkspace } from '@/features/providers';

export function HelpSupportClient() {
  const { pushToast } = useWorkspace();
  const [subject, setSubject] = useState('');
  const [details, setDetails] = useState('');

  const handleSupportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim()) return;
    pushToast({
      title: 'Internal support ticket logged',
      description: `Operations team received: "${subject.trim()}"`,
      variant: 'success',
    });
    setSubject('');
    setDetails('');
  };

  return (
    <div className="mx-auto max-w-[1100px] space-y-6">
      <PageHeader
        title="Help & Support"
        subtitle="Workspace governance guidelines, keyboard shortcuts, and internal operations support."
      />

      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-[#635BDB]">
            <MessageSquare className="h-4 w-4" />
          </div>
          <h2 className="mt-3 text-sm font-semibold text-slate-900">
            Admin Notes &amp; Task Replies
          </h2>
          <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">
            Admin posts task instructions addressed to specific teammates, and only the addressed teammate can reply directly under that task.
          </p>
          <Link
            href="/dashboard/tasks"
            prefetch={false}
            className="mt-3 inline-block text-xs font-medium text-[#635BDB] hover:underline"
          >
            Open All Tasks
          </Link>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-[#635BDB]">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <h2 className="mt-3 text-sm font-semibold text-slate-900">
            Role-Based Access Control
          </h2>
          <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">
            Access is enforced server-side across ADMIN, MANAGER, TEAM_LEAD, EMPLOYEE, VIEWER, and custom roles via granular database permissions.
          </p>
          <Link
            href="/dashboard/profile"
            prefetch={false}
            className="mt-3 inline-block text-xs font-medium text-[#635BDB] hover:underline"
          >
            View My Permissions
          </Link>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-[#635BDB]">
            <Keyboard className="h-4 w-4" />
          </div>
          <h2 className="mt-3 text-sm font-semibold text-slate-900">
            Shortcuts
          </h2>
          <ul className="mt-2 space-y-1.5 text-xs text-slate-600">
            <li className="flex items-center justify-between">
              <span>Global Search</span>
              <kbd className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px]">
                <Command className="h-2.5 w-2.5" /> K
              </kbd>
            </li>
            <li className="flex items-center justify-between">
              <span>Close Modal / Drawer</span>
              <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px]">
                Esc
              </kbd>
            </li>
          </ul>
        </div>
      </div>

      {/* Internal IT / Ops Contact Form */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2 mb-3">
            <LifeBuoy className="h-4 w-4 text-[#635BDB]" />
            <h2 className="text-sm font-semibold text-slate-900">
              Contact Internal Operations
            </h2>
          </div>
          <form onSubmit={handleSupportSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Subject
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g., Request access to Meta Business Manager project"
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Details
              </label>
              <textarea
                rows={3}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Describe your request or issue..."
                className="w-full rounded-[10px] border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!subject.trim()}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" />
              Send Request
            </button>
          </form>
        </section>

        <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900">
              Quick Navigation
            </h2>
          </div>
          <div className="space-y-2 text-xs">
            <Link
              href="/dashboard/tasks"
              prefetch={false}
              className="block rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 font-medium text-slate-700 hover:border-slate-200"
            >
              All Tasks (Table, Kanban &amp; List views)
            </Link>
            <Link
              href="/dashboard/projects"
              prefetch={false}
              className="block rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 font-medium text-slate-700 hover:border-slate-200"
            >
              Projects &amp; Member Management
            </Link>
            <Link
              href="/dashboard/calendar"
              prefetch={false}
              className="block rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 font-medium text-slate-700 hover:border-slate-200"
            >
              Deadlines &amp; Milestone Calendar
            </Link>
            <Link
              href="/dashboard/team"
              prefetch={false}
              className="block rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 font-medium text-slate-700 hover:border-slate-200"
            >
              Team Members &amp; Availability
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
