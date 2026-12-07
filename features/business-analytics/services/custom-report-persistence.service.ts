import { prisma } from '@/lib/prisma';
import { AuthError, type AuthUser } from '@/lib/rbac';
import { customReportDefinitionSchema } from '../schemas';
import type {
  AnalyticsPortalContextDTO,
  CustomReportDataSourceKey,
  CustomReportDefinitionDTO,
  SavedCustomReportDTO,
} from '../types';
import { validateCustomReportDefinition } from './custom-report-query.service';
import { checkUserFinancePortalAccess } from './revenue-collections-dataset.service';

export async function listSavedCustomReports(
  context: AnalyticsPortalContextDTO
): Promise<SavedCustomReportDTO[]> {
  const rows = await prisma.analyticsSavedReport.findMany({
    where: { workspaceId: context.workspaceId },
    select: {
      id: true,
      workspaceId: true,
      name: true,
      description: true,
      dataSource: true,
      schemaVersion: true,
      definitionJson: true,
      createdById: true,
      createdBy: { select: { name: true } },
      createdAt: true,
      updatedAt: true,
    },
    orderBy: { updatedAt: 'desc' },
  });

  const result: SavedCustomReportDTO[] = [];
  for (const r of rows) {
    try {
      const parsed = customReportDefinitionSchema.safeParse(
        JSON.parse(r.definitionJson || '{}')
      );
      if (!parsed.success) continue;
      result.push({
        id: r.id,
        workspaceId: r.workspaceId,
        name: r.name,
        description: r.description,
        dataSource: parsed.data.dataSource,
        schemaVersion: r.schemaVersion,
        definition: parsed.data,
        createdById: r.createdById,
        createdByName: r.createdBy.name,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      });
    } catch {
      // Skip malformed legacy definitions safely
    }
  }
  return result;
}

export async function saveCustomReportDefinition(params: {
  user: AuthUser;
  context: AnalyticsPortalContextDTO;
  id?: string;
  name: string;
  description: string;
  definition: CustomReportDefinitionDTO;
}): Promise<SavedCustomReportDTO> {
  const { user, context, id, name, description, definition } = params;

  const canManage =
    context.isMainAdmin ||
    context.grantedPermissions.includes('analytics.reports.manage');
  if (!canManage) {
    throw new AuthError(
      'Forbidden: Saving custom reports requires analytics.reports.manage.',
      403
    );
  }

  const hasFinancePortalAccess = await checkUserFinancePortalAccess(user);
  validateCustomReportDefinition({
    definition,
    context,
    hasFinancePortalAccess,
  });

  const serializedDefinition = JSON.stringify({
    ...definition,
    schemaVersion: definition.schemaVersion || 1,
  });

  if (id) {
    const existing = await prisma.analyticsSavedReport.findUnique({
      where: { id },
      select: { id: true, workspaceId: true, schemaVersion: true },
    });
    if (!existing || existing.workspaceId !== context.workspaceId) {
      throw new AuthError(
        'Saved report not found in your workspace.',
        404
      );
    }

    const updated = await prisma.analyticsSavedReport.update({
      where: { id },
      data: {
        name,
        description,
        dataSource: definition.dataSource,
        schemaVersion: existing.schemaVersion + 1,
        definitionJson: serializedDefinition,
        updatedById: user.id,
      },
      select: {
        id: true,
        workspaceId: true,
        name: true,
        description: true,
        dataSource: true,
        schemaVersion: true,
        createdById: true,
        createdBy: { select: { name: true } },
        createdAt: true,
        updatedAt: true,
      },
    });

    return {
      id: updated.id,
      workspaceId: updated.workspaceId,
      name: updated.name,
      description: updated.description,
      dataSource: updated.dataSource as CustomReportDataSourceKey,
      schemaVersion: updated.schemaVersion,
      definition,
      createdById: updated.createdById,
      createdByName: updated.createdBy.name,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  const created = await prisma.analyticsSavedReport.create({
    data: {
      workspaceId: context.workspaceId,
      name,
      description,
      dataSource: definition.dataSource,
      schemaVersion: definition.schemaVersion || 1,
      definitionJson: serializedDefinition,
      createdById: user.id,
      updatedById: user.id,
    },
    select: {
      id: true,
      workspaceId: true,
      name: true,
      description: true,
      dataSource: true,
      schemaVersion: true,
      createdById: true,
      createdBy: { select: { name: true } },
      createdAt: true,
      updatedAt: true,
    },
  });

  return {
    id: created.id,
    workspaceId: created.workspaceId,
    name: created.name,
    description: created.description,
    dataSource: created.dataSource as CustomReportDataSourceKey,
    schemaVersion: created.schemaVersion,
    definition,
    createdById: created.createdById,
    createdByName: created.createdBy.name,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
}

export async function deleteSavedCustomReport(params: {
  context: AnalyticsPortalContextDTO;
  id: string;
}): Promise<void> {
  const { context, id } = params;
  const canManage =
    context.isMainAdmin ||
    context.grantedPermissions.includes('analytics.reports.manage');
  if (!canManage) {
    throw new AuthError(
      'Forbidden: Deleting custom reports requires analytics.reports.manage.',
      403
    );
  }

  const existing = await prisma.analyticsSavedReport.findUnique({
    where: { id },
    select: { id: true, workspaceId: true },
  });
  if (!existing || existing.workspaceId !== context.workspaceId) {
    throw new AuthError('Saved report not found in your workspace.', 404);
  }

  await prisma.analyticsSavedReport.delete({ where: { id } });
}
