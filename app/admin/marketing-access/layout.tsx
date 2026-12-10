import React from 'react';
import { AdminDashboardShellLayout } from '../_components/AdminDashboardShellLayout';

export default function MarketingAccessLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AdminDashboardShellLayout
      nextPath="/admin/marketing-access"
      loadingLabel="Loading Marketing access console..."
    >
      {children}
    </AdminDashboardShellLayout>
  );
}
