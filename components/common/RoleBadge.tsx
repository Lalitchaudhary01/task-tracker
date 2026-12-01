import React from 'react';
import { Eye, Shield, ShieldCheck, User, UserCheck, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatRoleLabel } from '@/lib/auth-client';

interface RoleBadgeProps {
  role: string;
  isSystem?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

const ROLE_STYLES: Record<string, { bg: string; text: string; border: string }> = {
  ADMIN: {
    bg: 'bg-indigo-50',
    text: 'text-[#5249C9]',
    border: 'border-indigo-200',
  },
  MANAGER: {
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200',
  },
  TEAM_LEAD: {
    bg: 'bg-amber-50',
    text: 'text-amber-700',
    border: 'border-amber-200',
  },
  EMPLOYEE: {
    bg: 'bg-sky-50',
    text: 'text-sky-700',
    border: 'border-sky-200',
  },
  VIEWER: {
    bg: 'bg-slate-100',
    text: 'text-slate-700',
    border: 'border-slate-200',
  },
};

function renderRoleIcon(role: string) {
  switch (role) {
    case 'ADMIN':
      return <ShieldCheck className="h-3 w-3 shrink-0" />;
    case 'MANAGER':
      return <Users className="h-3 w-3 shrink-0" />;
    case 'TEAM_LEAD':
      return <UserCheck className="h-3 w-3 shrink-0" />;
    case 'EMPLOYEE':
      return <User className="h-3 w-3 shrink-0" />;
    case 'VIEWER':
      return <Eye className="h-3 w-3 shrink-0" />;
    default:
      return <Shield className="h-3 w-3 shrink-0" />;
  }
}

export function RoleBadge({
  role,
  size = 'sm',
  className,
}: RoleBadgeProps) {
  const style = ROLE_STYLES[role] ?? {
    bg: 'bg-violet-50',
    text: 'text-violet-700',
    border: 'border-violet-200',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border font-semibold whitespace-nowrap',
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
        style.bg,
        style.text,
        style.border,
        className
      )}
    >
      {renderRoleIcon(role)}
      <span>{formatRoleLabel(role)}</span>
    </span>
  );
}

