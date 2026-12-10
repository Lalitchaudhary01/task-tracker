import React from 'react';
import { AdminDashboardShellLayout } from '../_components/AdminDashboardShellLayout';

export default function HrAccessLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AdminDashboardShellLayout
      nextPath="/admin/hr-access"
      loadingLabel="Loading HR access console..."
    >
      {children}
    </AdminDashboardShellLayout>
  );
}
