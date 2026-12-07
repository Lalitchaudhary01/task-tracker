import React, { Suspense } from 'react';
import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { HrDocumentsClient } from '@/features/hr';
import { resolveOptionalHrContextForCurrentUser } from '@/features/hr/lib/authorization';
import HrLoading from '../../loading';

async function HrEmployeeDocumentsContent({
  employeeId,
}: {
  employeeId: string;
}) {
  const { context } = await resolveOptionalHrContextForCurrentUser();
  if (!context) return null;

  if (!context.canViewDocuments) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <ShieldAlert className="mx-auto h-8 w-8 text-rose-500" />
        <h1 className="mt-3 text-sm font-bold text-slate-900">
          HR Documents Restricted (403)
        </h1>
        <p className="mt-1.5 text-xs text-slate-600">
          Your role lacks HR document access permissions.
        </p>
        <Link
          href="/hr"
          className="mt-4 inline-flex rounded-lg bg-[#635BDB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5249C9]"
        >
          Back to HR Overview
        </Link>
      </div>
    );
  }

  const employee = await prisma.user.findUnique({
    where: { id: employeeId },
    select: {
      id: true,
      workspaceId: true,
      name: true,
      email: true,
      employeeCode: true,
      roleTitle: true,
      department: { select: { name: true } },
    },
  });

  if (!employee || employee.workspaceId !== context.workspaceId) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <h1 className="text-sm font-bold text-slate-900">Employee Not Found</h1>
        <p className="mt-1 text-xs text-slate-500">
          The requested employee record does not exist in this workspace.
        </p>
        <Link
          href="/hr/documents"
          className="mt-4 inline-flex rounded-lg bg-[#635BDB] px-4 py-2 text-xs font-semibold text-white"
        >
          Return to Documents
        </Link>
      </div>
    );
  }

  return (
    <HrDocumentsClient
      context={context}
      fixedEmployee={{
        id: employee.id,
        name: employee.name,
        email: employee.email,
        employeeCode: employee.employeeCode,
        departmentName: employee.department.name,
        roleTitle: employee.roleTitle,
      }}
    />
  );
}

export default async function HrEmployeeDocumentsPage(props: {
  params: Promise<{ employeeId: string }>;
}) {
  const { employeeId } = await props.params;
  return (
    <Suspense fallback={<HrLoading />}>
      <HrEmployeeDocumentsContent employeeId={employeeId} />
    </Suspense>
  );
}
