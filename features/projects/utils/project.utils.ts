import type { Task } from '@/types';
import type { ProjectAccessRow } from '../types/project.types';

export interface ProjectTaskStats {
  total: number;
  completed: number;
  inProgress: number;
  blocked: number;
  pct: number;
}

/**
 * Single O(T) pass indexing task completion and workload counts by projectId.
 */
export function buildProjectTaskStatsMap(
  tasks: ReadonlyArray<Pick<Task, 'projectId' | 'status'>>
): Map<string, ProjectTaskStats> {
  const map = new Map<string, ProjectTaskStats>();
  for (const t of tasks) {
    let entry = map.get(t.projectId);
    if (!entry) {
      entry = { total: 0, completed: 0, inProgress: 0, blocked: 0, pct: 0 };
      map.set(t.projectId, entry);
    }
    entry.total += 1;
    if (t.status === 'Completed') entry.completed += 1;
    else if (t.status === 'In Progress') entry.inProgress += 1;
    else if (t.status === 'Blocked') entry.blocked += 1;
  }
  for (const entry of map.values()) {
    entry.pct =
      entry.total > 0 ? Math.round((entry.completed / entry.total) * 100) : 0;
  }
  return map;
}

const EMPTY_PROJECT_STATS: ProjectTaskStats = {
  total: 0,
  completed: 0,
  inProgress: 0,
  blocked: 0,
  pct: 0,
};

export function getStatsFromMap(
  statsMap: Map<string, ProjectTaskStats>,
  projectId: string
): ProjectTaskStats {
  return statsMap.get(projectId) ?? EMPTY_PROJECT_STATS;
}

/**
 * Derives an uppercase 1–4 char prefix code from explicit code or project name words.
 */
export function deriveBaseProjectCode(explicitCode: string, projectName: string): string {
  const trimmedCode = explicitCode.trim();
  if (trimmedCode) {
    return trimmedCode.toUpperCase();
  }
  const acronym = projectName
    .trim()
    .split(/\s+/)
    .map((word) => word[0] ?? '')
    .join('')
    .slice(0, 4)
    .toUpperCase();
  return acronym || 'PRJ';
}

/**
 * Appends a random 2-digit suffix if the candidate project code already exists.
 */
export function resolveUniqueProjectCode(
  baseCode: string,
  hasCollision: boolean
): string {
  if (!hasCollision) return baseCode;
  return `${baseCode.slice(0, 4)}-${Math.floor(10 + Math.random() * 89)}`;
}

/**
 * Computes set difference operations for ProjectMember synchronization without N+1 loops.
 */
export function computeProjectMemberDiff(input: {
  ownerId: string;
  existingMembers: Array<{ userId: string; projectRole: string }>;
  nextMemberIds: string[];
}): {
  removedUserIds: string[];
  addedMembers: Array<{ userId: string; projectRole: string }>;
  promoteOwnerUserId: string | null;
  demoteOwnerUserIds: string[];
} {
  const { ownerId, existingMembers, nextMemberIds } = input;
  const nextSet = new Set(nextMemberIds);
  const existingMap = new Map(
    existingMembers.map((m) => [m.userId, m.projectRole])
  );

  const removedUserIds = existingMembers
    .filter((m) => !nextSet.has(m.userId))
    .map((m) => m.userId);

  const addedMembers = nextMemberIds
    .filter((id) => !existingMap.has(id))
    .map((userId) => ({
      userId,
      projectRole: userId === ownerId ? 'OWNER' : 'MEMBER',
    }));

  const currentOwnerRole = existingMap.get(ownerId);
  const promoteOwnerUserId =
    currentOwnerRole !== undefined &&
    currentOwnerRole !== 'OWNER' &&
    nextSet.has(ownerId)
      ? ownerId
      : null;

  const demoteOwnerUserIds = existingMembers
    .filter(
      (m) =>
        m.userId !== ownerId &&
        m.projectRole === 'OWNER' &&
        nextSet.has(m.userId)
    )
    .map((m) => m.userId);

  return {
    removedUserIds,
    addedMembers,
    promoteOwnerUserId,
    demoteOwnerUserIds,
  };
}

/**
 * Filters out Workspace Admins (who have implicit org oversight) from operational ProjectMember lists,
 * ensuring a non-admin project owner is always included cleanly.
 */
export function buildOperationalMemberList(
  ownerId: string,
  candidateIds: string[],
  users: Array<{ id: string; role: { name: string; isAdmin: boolean } }>
): string[] {
  const nonAdminIds = new Set(
    users
      .filter((u) => !u.role.isAdmin && u.role.name !== 'ADMIN')
      .map((u) => u.id)
  );

  const result = candidateIds.filter((id) => nonAdminIds.has(id));
  if (nonAdminIds.has(ownerId) && !result.includes(ownerId)) {
    result.unshift(ownerId);
  }
  return Array.from(new Set(result));
}

export function isProjectRowInWorkspace(
  row: Pick<ProjectAccessRow, 'department'>,
  workspaceId: string
): boolean {
  return row.department.workspaceId === workspaceId;
}

export function buildProjectScopeTarget(row: ProjectAccessRow) {
  return {
    id: row.id,
    ownerId: row.ownerId,
    departmentId: row.departmentId,
    memberIds: row.members.map((m) => m.userId),
  };
}
