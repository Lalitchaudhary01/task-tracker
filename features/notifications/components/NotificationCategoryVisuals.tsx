import React from 'react';
import {
  Bell,
  CheckSquare,
  FolderKanban,
  HardDrive,
  Landmark,
  LineChart,
  Settings,
  ShieldAlert,
  Users,
} from 'lucide-react';
import type { NotificationCategoryKey, NotificationSeverityKey } from '@/types';
import { cn } from '@/lib/utils';

export function NotificationCategoryIcon({
  category,
  className,
}: {
  category?: NotificationCategoryKey | string;
  className?: string;
}) {
  switch (category) {
    case 'TASKS':
      return <CheckSquare className={cn('h-4 w-4 text-[#635BDB]', className)} />;
    case 'PROJECTS':
      return <FolderKanban className={cn('h-4 w-4 text-sky-600', className)} />;
    case 'HR':
      return <Users className={cn('h-4 w-4 text-emerald-600', className)} />;
    case 'DRIVE':
      return <HardDrive className={cn('h-4 w-4 text-amber-600', className)} />;
    case 'ANALYTICS':
      return <LineChart className={cn('h-4 w-4 text-violet-600', className)} />;
    case 'FINANCE':
      return <Landmark className={cn('h-4 w-4 text-teal-600', className)} />;
    case 'SECURITY':
      return <ShieldAlert className={cn('h-4 w-4 text-rose-600', className)} />;
    case 'SYSTEM':
      return <Settings className={cn('h-4 w-4 text-slate-600', className)} />;
    default:
      return <Bell className={cn('h-4 w-4 text-slate-500', className)} />;
  }
}

export function getNotificationSeverityBadgeClass(
  severity?: NotificationSeverityKey | string
): string {
  if (severity === 'URGENT') {
    return 'bg-rose-50 text-rose-700 border-rose-200';
  }
  if (severity === 'WARNING') {
    return 'bg-amber-50 text-amber-700 border-amber-200';
  }
  if (severity === 'SUCCESS') {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
  return 'bg-slate-50 text-slate-600 border-slate-200';
}
