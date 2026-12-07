'use server';

import { prisma } from '@/lib/prisma';
import { getActionErrorMessage } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireDrivePortalPermission } from '../lib/authorization';
import {
  DEFAULT_CLIENT_SERVICES,
  DEFAULT_DOCUMENT_SUBFOLDERS,
} from '../constants';
import { recordDriveActivityLog } from '../lib/audit';
import {
  archiveClientSchema,
  createClientSchema,
  listClientsSchema,
  updateClientSchema,
} from '../schemas';
import type {
  DriveClientDTO,
  DriveClientListResultDTO,
  DriveEmployeeOptionDTO,
} from '../types';
import { computeUpdatedFolderPath } from '../utils';

const WORKSPACE_ID = 'default';

function mapClientRow(row: {
  id: string;
  workspaceId: string;
  name: string;
  code: string;
  contactPerson: string;
  contactEmail: string;
  phone: string;
  industry: string;
  notes: string;
  status: string;
  rootFolderId: string | null;
  ownerId: string | null;
  owner: { id: string; name: string; email: string } | null;
  _count: { folders: number; documents: number };
  createdAt: Date;
  updatedAt: Date;
}): DriveClientDTO {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    code: row.code,
    contactPerson: row.contactPerson,
    contactEmail: row.contactEmail,
    phone: row.phone,
    businessType: row.industry,
    notes: row.notes,
    status: row.status === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE',
    rootFolderId: row.rootFolderId,
    assignedEmployeeId: row.ownerId,
    assignedEmployeeName: row.owner?.name ?? null,
    assignedEmployeeEmail: row.owner?.email ?? null,
    folderCount: row._count.folders,
    documentCount: row._count.documents,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listDriveClientsAction(
  rawInput?: unknown
): Promise<ActionResult<DriveClientListResultDTO>> {
  try {
    await requireDrivePortalPermission('drive.clients.manage');
    const parsed = listClientsSchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return { ok: false, error: 'Invalid client filter parameters.' };
    }

    const { search, status, assignedEmployeeId, sortBy, sortDir, page, pageSize } = parsed.data;
    const where: Record<string, unknown> = { workspaceId: WORKSPACE_ID };

    if (status !== 'ALL') {
      where.status = status;
    }
    if (assignedEmployeeId && assignedEmployeeId !== 'ALL') {
      where.ownerId = assignedEmployeeId === 'UNASSIGNED' ? null : assignedEmployeeId;
    }
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { code: { contains: search, mode: 'insensitive' } },
        { contactPerson: { contains: search, mode: 'insensitive' } },
        { contactEmail: { contains: search, mode: 'insensitive' } },
        { industry: { contains: search, mode: 'insensitive' } },
      ];
    }

    const orderBy =
      sortBy === 'name'
        ? { name: sortDir }
        : sortBy === 'code'
        ? { code: sortDir }
        : sortBy === 'createdAt'
        ? { createdAt: sortDir }
        : { updatedAt: sortDir };

    const [
      rows,
      total,
      totalClientsCount,
      activeClientsCount,
      archivedClientsCount,
      totalFolders,
      totalDocuments,
      userRows,
    ] = await Promise.all([
      prisma.driveClient.findMany({
        where,
        include: {
          owner: { select: { id: true, name: true, email: true } },
          _count: {
            select: {
              folders: { where: { isArchived: false } },
              documents: { where: { isArchived: false } },
            },
          },
        },
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.driveClient.count({ where }),
      prisma.driveClient.count({ where: { workspaceId: WORKSPACE_ID } }),
      prisma.driveClient.count({ where: { workspaceId: WORKSPACE_ID, status: 'ACTIVE' } }),
      prisma.driveClient.count({ where: { workspaceId: WORKSPACE_ID, status: 'ARCHIVED' } }),
      prisma.driveFolder.count({ where: { workspaceId: WORKSPACE_ID, isArchived: false } }),
      prisma.driveDocument.count({ where: { workspaceId: WORKSPACE_ID, isArchived: false } }),
      prisma.user.findMany({
        where: { status: 'ACTIVE' },
        include: { department: { select: { name: true } } },
        orderBy: { name: 'asc' },
      }),
    ]);

    const employees: DriveEmployeeOptionDTO[] = userRows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      roleTitle: u.roleTitle,
      departmentName: u.department.name,
      status: u.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    }));

    return {
      ok: true,
      data: {
        clients: rows.map(mapClientRow),
        total,
        page,
        pageSize,
        summary: {
          totalClients: totalClientsCount,
          activeClients: activeClientsCount,
          archivedClients: archivedClientsCount,
          totalFolders,
          totalDocuments,
        },
        employees,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to load Drive clients.'),
    };
  }
}

export async function createDriveClientAction(
  rawInput: unknown
): Promise<ActionResult<{ client: DriveClientDTO }>> {
  try {
    const admin = await requireDrivePortalPermission('drive.clients.manage');
    const parsed = createClientSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid client details.',
      };
    }

    const input = parsed.data;
    const existingCode = await prisma.driveClient.findUnique({
      where: { code: input.code },
      select: { id: true },
    });
    if (existingCode) {
      return { ok: false, error: `Client code "${input.code}" is already in use.` };
    }

    if (input.assignedEmployeeId) {
      const assignee = await prisma.user.findUnique({
        where: { id: input.assignedEmployeeId },
        select: { id: true, status: true },
      });
      if (!assignee || assignee.status !== 'ACTIVE') {
        return { ok: false, error: 'Selected relationship manager is not an active workspace member.' };
      }
    }

    const folderOwnerId = input.assignedEmployeeId ?? admin.id;

    const createdClient = await prisma.$transaction(async (tx) => {
      const client = await tx.driveClient.create({
        data: {
          workspaceId: WORKSPACE_ID,
          name: input.name,
          code: input.code,
          contactPerson: input.contactPerson,
          contactEmail: input.contactEmail,
          phone: input.phone,
          industry: input.businessType,
          notes: input.notes,
          status: 'ACTIVE',
          ownerId: input.assignedEmployeeId,
        },
      });

      const rootFolder = await tx.driveFolder.create({
        data: {
          workspaceId: WORKSPACE_ID,
          clientId: client.id,
          parentId: null,
          name: input.name,
          serviceName: '',
          path: `/${input.name}`,
          isSensitive: false,
          ownerId: folderOwnerId,
        },
      });

      if (input.templateMode === 'STANDARD_SERVICES') {
        const services =
          input.services.length > 0 ? input.services : [DEFAULT_CLIENT_SERVICES[0]];
        const docSubfolders =
          input.documentSubfolders.length > 0
            ? input.documentSubfolders
            : [...DEFAULT_DOCUMENT_SUBFOLDERS];

        for (const service of Array.from(new Set(services))) {
          const servicePath = computeUpdatedFolderPath(rootFolder.path, service);
          const serviceFolder = await tx.driveFolder.create({
            data: {
              workspaceId: WORKSPACE_ID,
              clientId: client.id,
              parentId: rootFolder.id,
              name: service,
              serviceName: service,
              path: servicePath,
              isSensitive: false,
              ownerId: folderOwnerId,
            },
          });

          const docsPath = computeUpdatedFolderPath(servicePath, 'Documents');
          const docsFolder = await tx.driveFolder.create({
            data: {
              workspaceId: WORKSPACE_ID,
              clientId: client.id,
              parentId: serviceFolder.id,
              name: 'Documents',
              serviceName: service,
              path: docsPath,
              isSensitive: false,
              ownerId: folderOwnerId,
            },
          });

          for (const sub of Array.from(new Set(docSubfolders))) {
            const sensitiveSub = /^(PAN|KYC|Financial Documents)$/i.test(sub);
            await tx.driveFolder.create({
              data: {
                workspaceId: WORKSPACE_ID,
                clientId: client.id,
                parentId: docsFolder.id,
                name: sub,
                serviceName: service,
                path: computeUpdatedFolderPath(docsPath, sub),
                isSensitive: sensitiveSub,
                ownerId: folderOwnerId,
              },
            });
          }
        }
      } else if (input.templateMode === 'CUSTOM_FOLDERS' && input.customPaths.length > 0) {
        const createdByPath = new Map<string, { id: string; path: string; serviceName: string }>();
        createdByPath.set(rootFolder.path, {
          id: rootFolder.id,
          path: rootFolder.path,
          serviceName: '',
        });

        for (const rawPath of input.customPaths) {
          const segments = rawPath
            .split('/')
            .map((s) => s.trim())
            .filter(Boolean);
          let parent = createdByPath.get(rootFolder.path)!;

          for (let i = 0; i < segments.length; i++) {
            const seg = segments[i];
            if (seg === '.' || seg === '..' || /[<>:"|?*]/.test(seg)) continue;
            const nextPath = computeUpdatedFolderPath(parent.path, seg);
            if (!createdByPath.has(nextPath)) {
              const serviceName = i === 0 ? seg : parent.serviceName;
              const node = await tx.driveFolder.create({
                data: {
                  workspaceId: WORKSPACE_ID,
                  clientId: client.id,
                  parentId: parent.id,
                  name: seg,
                  serviceName,
                  path: nextPath,
                  isSensitive: /^(PAN|KYC|Financial Documents)$/i.test(seg),
                  ownerId: folderOwnerId,
                },
              });
              createdByPath.set(nextPath, {
                id: node.id,
                path: node.path,
                serviceName,
              });
            }
            parent = createdByPath.get(nextPath)!;
          }
        }
      }

      return tx.driveClient.update({
        where: { id: client.id },
        data: { rootFolderId: rootFolder.id },
        include: {
          owner: { select: { id: true, name: true, email: true } },
          _count: {
            select: {
              folders: { where: { isArchived: false } },
              documents: { where: { isArchived: false } },
            },
          },
        },
      });
    });

    await recordDriveActivityLog({
      workspaceId: WORKSPACE_ID,
      actorId: admin.id,
      action: 'CLIENT_CREATED',
      clientId: createdClient.id,
      targetLabel: `${createdClient.name} (${createdClient.code})`,
      metadata: {
        templateMode: input.templateMode,
        folderCount: createdClient._count.folders,
      },
    });

    return { ok: true, data: { client: mapClientRow(createdClient) } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to create Drive client.'),
    };
  }
}

export async function updateDriveClientAction(
  rawInput: unknown
): Promise<ActionResult<{ client: DriveClientDTO }>> {
  try {
    const admin = await requireDrivePortalPermission('drive.clients.manage');
    const parsed = updateClientSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid client update.',
      };
    }

    const input = parsed.data;
    const existing = await prisma.driveClient.findUnique({
      where: { id: input.clientId },
    });
    if (!existing || existing.workspaceId !== WORKSPACE_ID) {
      return { ok: false, error: 'Client not found.' };
    }

    if (input.assignedEmployeeId) {
      const assignee = await prisma.user.findUnique({
        where: { id: input.assignedEmployeeId },
        select: { id: true, status: true },
      });
      if (!assignee || assignee.status !== 'ACTIVE') {
        return { ok: false, error: 'Assigned employee must be an active workspace member.' };
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (existing.name !== input.name && existing.rootFolderId) {
        const root = await tx.driveFolder.findUnique({
          where: { id: existing.rootFolderId },
          select: { id: true, path: true },
        });
        if (root) {
          const oldPrefix = root.path;
          const newPrefix = `/${input.name}`;
          const clientFolders = await tx.driveFolder.findMany({
            where: { clientId: existing.id },
            select: { id: true, path: true },
          });
          await tx.driveFolder.update({
            where: { id: root.id },
            data: { name: input.name, path: newPrefix },
          });
          for (const f of clientFolders) {
            if (f.id === root.id) continue;
            if (f.path.startsWith(`${oldPrefix}/`)) {
              await tx.driveFolder.update({
                where: { id: f.id },
                data: { path: `${newPrefix}${f.path.slice(oldPrefix.length)}` },
              });
            }
          }
        }
      }

      return tx.driveClient.update({
        where: { id: existing.id },
        data: {
          name: input.name,
          contactPerson: input.contactPerson,
          contactEmail: input.contactEmail,
          phone: input.phone,
          industry: input.businessType,
          ownerId: input.assignedEmployeeId,
          notes: input.notes,
        },
        include: {
          owner: { select: { id: true, name: true, email: true } },
          _count: {
            select: {
              folders: { where: { isArchived: false } },
              documents: { where: { isArchived: false } },
            },
          },
        },
      });
    });

    await recordDriveActivityLog({
      workspaceId: WORKSPACE_ID,
      actorId: admin.id,
      action: 'CLIENT_UPDATED',
      clientId: updated.id,
      targetLabel: `${updated.name} (${updated.code})`,
    });

    return { ok: true, data: { client: mapClientRow(updated) } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update client.'),
    };
  }
}

export async function archiveDriveClientAction(
  rawInput: unknown
): Promise<ActionResult<{ client: DriveClientDTO }>> {
  try {
    const admin = await requireDrivePortalPermission('drive.clients.manage');
    const parsed = archiveClientSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: 'Invalid archive request.' };
    }

    const existing = await prisma.driveClient.findUnique({
      where: { id: parsed.data.clientId },
    });
    if (!existing || existing.workspaceId !== WORKSPACE_ID) {
      return { ok: false, error: 'Client not found.' };
    }

    const updated = await prisma.driveClient.update({
      where: { id: existing.id },
      data: { status: parsed.data.archived ? 'ARCHIVED' : 'ACTIVE' },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        _count: {
          select: {
            folders: { where: { isArchived: false } },
            documents: { where: { isArchived: false } },
          },
        },
      },
    });

    await recordDriveActivityLog({
      workspaceId: WORKSPACE_ID,
      actorId: admin.id,
      action: 'CLIENT_ARCHIVED',
      clientId: updated.id,
      targetLabel: `${updated.name} (${updated.code})`,
      metadata: { status: updated.status },
    });

    return { ok: true, data: { client: mapClientRow(updated) } };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Failed to update client status.'),
    };
  }
}
