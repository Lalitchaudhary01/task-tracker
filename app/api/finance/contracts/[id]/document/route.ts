import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { measurePerf } from '@/lib/perf';
import { runAfterResponseSafely } from '@/lib/server-after';
import { AuthError } from '@/lib/rbac';
import { requireFinanceContext } from '@/features/finance/lib/authorization';
import { loadContractPdfDownloadBytes } from '@/features/finance/services/contract-document.service';
import { getOrInitializeFinanceProfile } from '@/features/finance/services/finance-profile.service';

export async function GET(
  request: NextRequest,
  routeContext: { params: Promise<{ id: string }> }
) {
  try {
    const { user, context } = await requireFinanceContext(
      'finance.contracts.download'
    );
    const { id } = await routeContext.params;
    const versionParam = request.nextUrl.searchParams.get('version');
    const requestedVersionNum = versionParam
      ? Number.parseInt(versionParam, 10)
      : null;

    const [contract, profile] = await Promise.all([
      prisma.financeContract.findFirst({
        where: {
          id,
          workspaceId: context.workspaceId,
        },
        include: {
          client: { select: { name: true } },
          project: { select: { name: true } },
          versions: {
            ...(requestedVersionNum
              ? { where: { versionNumber: requestedVersionNum } }
              : {}),
            orderBy: { versionNumber: 'desc' },
            take: 1,
          },
        },
      }),
      getOrInitializeFinanceProfile(context.workspaceId),
    ]);

    if (!contract) {
      return NextResponse.json(
        { error: 'Contract not found in this workspace.' },
        { status: 404 }
      );
    }

    const targetVersion = contract.versions[0] ?? null;

    if (requestedVersionNum && !targetVersion) {
      return NextResponse.json(
        { error: `Contract version v${requestedVersionNum} not found.` },
        { status: 404 }
      );
    }

    const pdfBytes = await measurePerf(
      'api:financeContractDownload',
      () =>
        loadContractPdfDownloadBytes({
          contract,
          version: targetVersion,
          companyName: profile.legalBusinessName || 'ArthoVista Workspace',
        }),
      'api',
      { route: '/api/finance/contracts/[id]/document' }
    );

    const versionNumber =
      targetVersion?.versionNumber ?? contract.currentVersionNumber;
    const safeRef = contract.contractReference.replace(/[^a-zA-Z0-9_-]/g, '-');
    const fileName = `${safeRef}-v${versionNumber}.pdf`;

    await runAfterResponseSafely('api:financeContractDownload:audit', () =>
      recordAuditLog({
        actor: user,
        action: 'FINANCE_CONTRACT_DOCUMENT_DOWNLOADED',
        targetType: 'FINANCE_CONTRACT',
        targetId: contract.id,
        targetLabel: fileName,
        metadata: {
          workspaceId: context.workspaceId,
          versionNumber,
          status: contract.status,
        },
      })
    );

    return new NextResponse(new Uint8Array(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store, max-age=0',
      },
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: 'Unable to retrieve contract document.' },
      { status: 500 }
    );
  }
}
