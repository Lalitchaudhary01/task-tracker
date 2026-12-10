import React from 'react';
import { AdminDashboardShellLayout } from '../_components/AdminDashboardShellLayout';

export default function AdminFinanceAccessLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AdminDashboardShellLayout
      nextPath="/admin/finance-access"
      loadingLabel="Loading Finance access console..."
    >
      {children}
    </AdminDashboardShellLayout>
  );
}
