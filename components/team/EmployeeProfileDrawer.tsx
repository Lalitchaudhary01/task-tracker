'use client';

import React from 'react';
import { UserDetailsDrawer } from '@/components/users/UserDetailsDrawer';
import { TeamMember } from '@/types';

interface EmployeeProfileDrawerProps {
  member: TeamMember | null;
  onClose: () => void;
  onEdit: (member: TeamMember) => void;
}

export function EmployeeProfileDrawer({
  member,
  onClose,
  onEdit,
}: EmployeeProfileDrawerProps) {
  return (
    <UserDetailsDrawer user={member} onClose={onClose} onEdit={onEdit} />
  );
}
