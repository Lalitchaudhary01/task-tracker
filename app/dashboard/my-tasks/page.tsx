'use client';

import React from 'react';
import { TasksWorkspace } from '@/features/tasks';
import { useWorkspace } from '@/features/providers';
import { AccessDenied } from '@/components/common/AccessDenied';

export default function MyTasksPage() {
  const { permissions } = useWorkspace();

  if (permissions.isReadOnly) {
    return (
      <AccessDenied
        title="Personal Task Queue Unavailable"
        description="Viewer accounts have read-only access to authorized project tasks via Authorized Tasks."
        backHref="/dashboard/tasks"
        backLabel="Go to Authorized Tasks"
      />
    );
  }

  return <TasksWorkspace onlyMine />;
}
