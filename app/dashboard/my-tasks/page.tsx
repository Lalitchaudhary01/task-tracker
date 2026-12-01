'use client';

import React from 'react';
import { TasksWorkspace } from '@/components/tasks/TasksWorkspace';
import { useWorkspace } from '@/components/providers/WorkspaceProvider';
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
