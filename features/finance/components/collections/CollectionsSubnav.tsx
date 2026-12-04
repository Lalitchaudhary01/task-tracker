'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  BellRing,
  Receipt,
  Settings2,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const COLLECTIONS_TABS = [
  { href: '/finance/collections', label: 'Overview & Overdue', icon: Receipt },
  { href: '/finance/collections/reminders', label: 'Rules & Reminder Queue', icon: BellRing },
  { href: '/finance/collections/activity', label: 'Collection Activity', icon: Activity },
  { href: '/finance/collections/settings', label: 'Channels & Preferences', icon: Settings2 },
];

export function CollectionsSubnav() {
  const pathname = usePathname();

  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white p-1.5 shadow-2xs">
      {COLLECTIONS_TABS.map((tab) => {
        const Icon = tab.icon;
        const active =
          tab.href === '/finance/collections'
            ? pathname === '/finance/collections'
            : pathname.startsWith(tab.href);

        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors',
              active
                ? 'bg-[#635BDB] text-white shadow-2xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
