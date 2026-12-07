import { resolveAnalyticsWorkspaceDefaults } from '../services/analytics-workspace.service';
import type { Phase3DatasetInput } from '../services/revenue-collections-calculations.service';

export async function resolveAnalyticsWorkspaceName(
  workspaceId: string
): Promise<string> {
  const defaults = await resolveAnalyticsWorkspaceDefaults(workspaceId);
  return defaults.workspaceName;
}

export function createEmptyPhase3FinanceDataset(): Phase3DatasetInput {
  return {
    schedules: [],
    installments: [],
    manualPayments: [],
    gatewayTransactions: [],
    refunds: [],
  };
}
