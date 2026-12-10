'use client';

import React, { memo } from 'react';
import {
  Briefcase,
  Code2,
  Landmark,
  Layers,
  Megaphone,
  Server,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { LoginRole } from '@/types';
import { cn } from '@/lib/utils';
import { LOGIN_ROLE_CATALOG } from '../utils/auth.utils';

const ROLE_ICONS: Record<LoginRole, React.ComponentType<{ className?: string }>> =
  {
    Admin: ShieldCheck,
    IT: Code2,
    Marketing: Megaphone,
    Operation: Briefcase,
    Backend: Server,
    Finance: Landmark,
    HR: Users,
    Other: Layers,
  };

interface RoleSelectorProps {
  selectedRole: LoginRole;
  onSelectRole: (role: LoginRole) => void;
}

export const RoleSelector = memo(function RoleSelector({
  selectedRole,
  onSelectRole,
}: RoleSelectorProps) {
  const activeRoleMeta = LOGIN_ROLE_CATALOG.find(
    (r) => r.role === selectedRole
  );

  return (
    <div>
      <span className="block text-xs font-medium text-slate-700 mb-1.5">
        Role
      </span>
      <div
        role="radiogroup"
        aria-label="Select workspace login role"
        className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-[10px] border border-slate-200 bg-slate-50 p-1"
      >
        {LOGIN_ROLE_CATALOG.map((item) => {
          const Icon = ROLE_ICONS[item.role];
          const selected = selectedRole === item.role;
          return (
            <button
              key={item.role}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onSelectRole(item.role)}
              className={cn(
                'flex items-center justify-center gap-1.5 rounded-lg py-2 px-2 text-xs font-medium transition-all',
                selected
                  ? 'bg-white text-[#5249C9] shadow-xs ring-1 ring-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
      {activeRoleMeta && (
        <p className="mt-1.5 text-[11px] text-slate-500">
          {activeRoleMeta.hint}
        </p>
      )}
    </div>
  );
});
