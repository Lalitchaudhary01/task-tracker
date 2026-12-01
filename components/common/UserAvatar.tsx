import React from 'react';
import { AvailabilityStatus, TeamMember } from '@/types';
import { cn } from '@/lib/utils';

interface UserAvatarProps {
  member?: Pick<TeamMember, 'name' | 'initials' | 'avatarColor' | 'availability'>;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showAvailability?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'h-5 w-5 text-[10px]',
  sm: 'h-6 w-6 text-[11px]',
  md: 'h-8 w-8 text-xs',
  lg: 'h-10 w-10 text-sm',
};

const AVAILABILITY_COLOR: Record<AvailabilityStatus, string> = {
  Available: 'bg-emerald-500',
  'In Meeting': 'bg-amber-500',
  'Focus Mode': 'bg-[#635BDB]',
  'On Leave': 'bg-slate-400',
};

export function UserAvatar({
  member,
  name,
  size = 'sm',
  showAvailability = false,
  className,
}: UserAvatarProps) {
  const displayName = member?.name ?? name ?? 'Unassigned';
  const initials =
    member?.initials ??
    displayName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0].toUpperCase())
      .join('');
  const bg = member?.avatarColor ?? '#64748B';

  return (
    <span
      className={cn('relative inline-flex shrink-0 items-center justify-center', className)}
      title={displayName}
    >
      <span
        className={cn(
          'inline-flex items-center justify-center rounded-full font-medium text-white ring-1 ring-black/5 select-none',
          SIZE_CLASSES[size]
        )}
        style={{ backgroundColor: bg }}
        aria-hidden="true"
      >
        {initials || '?'}
      </span>
      {showAvailability && member?.availability && (
        <span
          className={cn(
            'absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white',
            AVAILABILITY_COLOR[member.availability]
          )}
          title={member.availability}
        />
      )}
    </span>
  );
}

