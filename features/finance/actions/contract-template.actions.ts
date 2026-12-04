'use server';

import { revalidatePath } from 'next/cache';
import { getActionErrorMessage, requireAuth } from '@/lib/rbac';
import type { ActionResult } from '@/types';
import { requireFinanceContext } from '../lib/authorization';
import {
  generateContractPdfSchema,
  saveContractTemplateSchema,
} from '../schemas/contract-template.schema';
import {
  generateContractPdfVersion,
  saveContractTemplate,
} from '../services/contract.service';
import { getOrInitializeFinanceProfile } from '../services/finance-profile.service';
import type { FinanceContractTemplateDTO } from '../types';

export async function saveContractTemplateAction(
  rawInput: unknown
): Promise<ActionResult<FinanceContractTemplateDTO>> {
  try {
    const parsed = saveContractTemplateSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid contract template input.',
      };
    }

    const actor = await requireAuth();
    const { context } = await requireFinanceContext(
      'finance.contracts.create',
      parsed.data.workspaceId
    );
    const saved = await saveContractTemplate(actor, context, parsed.data);
    revalidatePath('/finance/contracts');
    return { ok: true, data: saved };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to save contract template.'),
    };
  }
}

export async function generateContractPdfVersionAction(
  rawInput: unknown
): Promise<
  ActionResult<{
    versionNumber: number;
    persistedToDrive: boolean;
    driveDocumentId: string | null;
    notice: string;
  }>
> {
  try {
    const parsed = generateContractPdfSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid PDF generation input.',
      };
    }

    const actor = await requireAuth();
    const { context } = await requireFinanceContext(
      'finance.contracts.update',
      parsed.data.workspaceId
    );
    const profile = await getOrInitializeFinanceProfile(context.workspaceId);
    const result = await generateContractPdfVersion(
      actor,
      context,
      profile,
      parsed.data
    );
    revalidatePath('/finance/contracts');
    return { ok: true, data: result };
  } catch (err) {
    return {
      ok: false,
      error: getActionErrorMessage(err, 'Unable to generate contract PDF version.'),
    };
  }
}
