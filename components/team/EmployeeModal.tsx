'use client';

import React from 'react';
import { UserFormModal } from '@/components/users/UserFormModal';
import { TeamMember } from '@/types';

interface EmployeeModalProps {
  open: boolean;
  onClose: () => void;
  editingMember?: TeamMember | null;
}

export function EmployeeModal({
  open,
  onClose,
  editingMember = null,
}: EmployeeModalProps) {
  return (
    <UserFormModal
      open={open}
      onClose={onClose}
      editingUser={editingMember}
    />
  );
}
