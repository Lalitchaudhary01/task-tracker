import { measurePerf } from '@/lib/perf';
import { prisma } from '@/lib/prisma';
import type { EmploymentType, OnboardingStatus, UserStatus } from '@/types';
import type { HrOverviewMetricsDTO } from '../types';

const EMPLOYMENT_LABELS: Record<EmploymentType, string> = {
  FULL_TIME: 'Full-Time',
  PART_TIME: 'Part-Time',
  CONTRACT: 'Contract',
  INTERN: 'Intern',
};

export async function getHrOverviewMetrics(
  workspaceId: string
): Promise<HrOverviewMetricsDTO> {
  return measurePerf(
    'hr:overview',
    async () => {
      const [users, recentEmployeeRows, departments, teams] = await Promise.all([
    prisma.user.findMany({
      where: { workspaceId },
      select: {
        departmentId: true,
        status: true,
        employmentType: true,
        deletedAt: true,
      },
    }),
    prisma.user.findMany({
      where: { workspaceId, deletedAt: null },
      select: {
        id: true,
        workspaceId: true,
        name: true,
        email: true,
        employeeCode: true,
        employmentType: true,
        phone: true,
        onboardingStatus: true,
        roleTitle: true,
        roleId: true,
        departmentId: true,
        teamId: true,
        managerId: true,
        teamLeadId: true,
        status: true,
        availability: true,
        avatarColor: true,
        initials: true,
        location: true,
        joinedDate: true,
        bio: true,
        offboardedAt: true,
        tokenVersion: true,
        role: { select: { name: true } },
        department: { select: { name: true } },
        team: { select: { name: true } },
        manager: { select: { name: true } },
        teamLead: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 6,
    }),
    prisma.department.findMany({
      where: { workspaceId },
      select: {
        id: true,
        name: true,
        isActive: true,
        _count: { select: { teams: true } },
      },
      orderBy: { name: 'asc' },
    }),
    prisma.team.findMany({
      where: { workspaceId },
      select: { id: true, isActive: true },
    }),
  ]);

  const nonDeleted = users.filter((u) => u.deletedAt === null);
  const softDeletedEmployees = users.length - nonDeleted.length;
  const activeEmployees = nonDeleted.filter((u) => u.status === 'ACTIVE').length;
  const inactiveEmployees = nonDeleted.filter((u) => u.status !== 'ACTIVE').length;

  const deptBuckets = new Map<
    string,
    { total: number; active: number; inactive: number }
  >();
  for (const d of departments) {
    deptBuckets.set(d.id, { total: 0, active: 0, inactive: 0 });
  }
  for (const u of nonDeleted) {
    const bucket = deptBuckets.get(u.departmentId) ?? {
      total: 0,
      active: 0,
      inactive: 0,
    };
    bucket.total += 1;
    if (u.status === 'ACTIVE') bucket.active += 1;
    else bucket.inactive += 1;
    deptBuckets.set(u.departmentId, bucket);
  }

  const employeesByDepartment = departments.map((d) => {
    const bucket = deptBuckets.get(d.id) ?? { total: 0, active: 0, inactive: 0 };
    return {
      departmentId: d.id,
      departmentName: d.name,
      isActive: d.isActive,
      total: bucket.total,
      active: bucket.active,
      inactive: bucket.inactive,
      teamCount: d._count.teams,
    };
  });

  const employeesByStatus = [
    { status: 'ACTIVE', label: 'Active', count: activeEmployees },
    { status: 'INACTIVE', label: 'Inactive', count: inactiveEmployees },
    { status: 'DELETED', label: 'Soft-Deleted', count: softDeletedEmployees },
  ];

  const typeCounts = new Map<EmploymentType, number>([
    ['FULL_TIME', 0],
    ['PART_TIME', 0],
    ['CONTRACT', 0],
    ['INTERN', 0],
  ]);
  for (const u of nonDeleted) {
    const key = (
      u.employmentType in EMPLOYMENT_LABELS ? u.employmentType : 'FULL_TIME'
    ) as EmploymentType;
    typeCounts.set(key, (typeCounts.get(key) ?? 0) + 1);
  }

  const employeesByEmploymentType = Array.from(typeCounts.entries()).map(
    ([employmentType, count]) => ({
      employmentType,
      label: EMPLOYMENT_LABELS[employmentType],
      count,
    })
  );

  const recentEmployees = recentEmployeeRows.map((u) => ({
    id: u.id,
    workspaceId: u.workspaceId,
    name: u.name,
    email: u.email,
    employeeCode: u.employeeCode,
    employmentType: (u.employmentType || 'FULL_TIME') as EmploymentType,
    phone: u.phone,
    onboardingStatus: (u.onboardingStatus || 'NOT_STARTED') as OnboardingStatus,
    roleTitle: u.roleTitle,
    roleId: u.roleId,
    roleName: u.role.name,
    departmentId: u.departmentId,
    departmentName: u.department.name,
    teamId: u.teamId,
    teamName: u.team?.name ?? null,
    managerId: u.managerId,
    managerName: u.manager?.name ?? null,
    teamLeadId: u.teamLeadId,
    teamLeadName: u.teamLead?.name ?? null,
    status: u.status as UserStatus,
    availability: u.availability,
    avatarColor: u.avatarColor,
    initials: u.initials,
    location: u.location,
    joinedDate: u.joinedDate,
    bio: u.bio,
    offboardedAt: u.offboardedAt ? u.offboardedAt.toISOString() : null,
    deletedAt: null,
    tokenVersion: u.tokenVersion,
    activeTaskCount: 0,
    projectCount: 0,
  }));

  return {
    totalEmployees: nonDeleted.length,
    activeEmployees,
    inactiveEmployees,
    softDeletedEmployees,
    departmentCount: departments.length,
    activeDepartmentCount: departments.filter((d) => d.isActive).length,
    teamCount: teams.length,
    activeTeamCount: teams.filter((t) => t.isActive).length,
    employeesByDepartment,
    employeesByStatus,
    employeesByEmploymentType,
    recentEmployees,
  };
    },
    'dashboard',
    { route: '/hr' }
  );
}
