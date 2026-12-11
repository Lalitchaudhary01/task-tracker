import { prisma } from '@/lib/prisma';
import type { HrmsEmployeeLiteDTO } from '../types';

export async function listHrmsEmployeesLite(
  workspaceId: string,
  options?: { managerId?: string }
): Promise<HrmsEmployeeLiteDTO[]> {
  const rows = await prisma.user.findMany({
    where: {
      workspaceId,
      deletedAt: null,
      status: 'ACTIVE',
      ...(options?.managerId ? { managerId: options.managerId } : {}),
    },
    select: {
      id: true,
      name: true,
      email: true,
      employeeCode: true,
      roleTitle: true,
      departmentId: true,
      managerId: true,
      loginRole: true,
      status: true,
      department: { select: { name: true } },
    },
    orderBy: { name: 'asc' },
  });

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    employeeCode: r.employeeCode,
    jobTitle: r.roleTitle,
    roleTitle: r.roleTitle,
    departmentId: r.departmentId,
    departmentName: r.department?.name ?? null,
    managerId: r.managerId,
    loginRole: r.loginRole,
    status: r.status,
  }));
}

export async function listHrmsDepartmentsLite(
  workspaceId: string,
  options?: { departmentIds?: string[] }
): Promise<Array<{ id: string; name: string }>> {
  return prisma.department.findMany({
    where: {
      workspaceId,
      isActive: true,
      ...(options?.departmentIds ? { id: { in: options.departmentIds } } : {}),
    },
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
}
