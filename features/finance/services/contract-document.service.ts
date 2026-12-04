import { createHash } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import {
  getDriveStorageStatus,
  readPrivateDriveObject,
  writePrivateDriveObject,
} from '@/features/drive-management/lib/storage';
import { STARTER_CONTRACT_TEMPLATE_TEXT } from '../constants/navigation';
import { formatCurrencyPaise, parseDecimalToPaise } from './payment-calculation.service';

export { STARTER_CONTRACT_TEMPLATE_TEXT };

export interface ContractPlaceholderVars {
  clientName: string;
  companyName: string;
  projectName: string;
  contractReference: string;
  contractValue: string;
  effectiveDate: string;
  expiryDate: string;
  scheduleReference: string;
  paymentTerms: string;
}

export function substituteContractPlaceholders(
  templateBody: string,
  vars: ContractPlaceholderVars
): string {
  const source = templateBody.trim() || STARTER_CONTRACT_TEMPLATE_TEXT;
  return source
    .replace(/\{\{clientName\}\}/g, vars.clientName)
    .replace(/\{\{companyName\}\}/g, vars.companyName)
    .replace(/\{\{projectName\}\}/g, vars.projectName || 'General Services')
    .replace(/\{\{contractReference\}\}/g, vars.contractReference)
    .replace(/\{\{contractValue\}\}/g, vars.contractValue)
    .replace(/\{\{effectiveDate\}\}/g, vars.effectiveDate || 'Upon Activation')
    .replace(/\{\{expiryDate\}\}/g, vars.expiryDate || 'Upon Completion')
    .replace(/\{\{scheduleReference\}\}/g, vars.scheduleReference || 'Unlinked')
    .replace(/\{\{paymentTerms\}\}/g, vars.paymentTerms || 'Net 15 Days');
}

function escapePdfText(input: string): string {
  // Normalize non-ASCII characters cleanly to WinAnsi/ASCII safe equivalents (e.g. ₹ -> INR )
  const asciiSafe = input
    .replace(/₹/g, 'INR ')
    .replace(/[•·]/g, '-')
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E]/g, ' ');
  return asciiSafe
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapTextLine(text: string, maxChars = 86): string[] {
  if (!text.trim()) return [''];
  const words = text.split(/\s+/);
  const result: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      result.push(current);
      current = word;
    }
  }
  if (current) result.push(current);
  return result;
}

/**
 * Generates a pure Node zero-dependency standards-compliant PDF 1.4 document buffer.
 */
export function buildMinimalPdfBuffer(params: {
  title: string;
  subtitle: string;
  watermarkBanner: string;
  bodyLines: string[];
}): Buffer {
  const wrappedLines: string[] = [];
  for (const rawLine of params.bodyLines) {
    const parts = rawLine.split(/\r?\n/);
    for (const part of parts) {
      wrappedLines.push(...wrapTextLine(part, 86));
    }
  }

  const linesPerPage = 44;
  const pages: string[][] = [];
  for (let i = 0; i < Math.max(1, wrappedLines.length); i += linesPerPage) {
    pages.push(wrappedLines.slice(i, i + linesPerPage));
  }

  const objects: string[] = [];
  const addObject = (content: string) => {
    objects.push(content);
    return objects.length;
  };

  // Obj 1: Catalog, Obj 2: Pages (placeholder updated after pages generated)
  addObject('<< /Type /Catalog /Pages 2 0 R >>');
  addObject('<< /Type /Pages /Kids [] /Count 0 >>');
  const fontRegularId = addObject(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  );
  const fontBoldId = addObject(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'
  );

  const pageObjIds: number[] = [];

  pages.forEach((pageLines, idx) => {
    const ops: string[] = [];
    // Watermark / Draft Header Banner
    ops.push('BT');
    ops.push(`/F2 9 Tf`);
    ops.push('0.68 0.12 0.12 rg');
    ops.push(`50 765 Td (${escapePdfText(params.watermarkBanner)}) Tj`);
    ops.push('ET');

    // Title & Subtitle
    ops.push('BT');
    ops.push(`/F2 15 Tf`);
    ops.push('0.09 0.09 0.11 rg');
    ops.push(`50 742 Td (${escapePdfText(params.title)}) Tj`);
    ops.push(`/F1 9 Tf`);
    ops.push('0.38 0.41 0.48 rg');
    ops.push(
      `0 -16 Td (${escapePdfText(`${params.subtitle}   |   Page ${idx + 1} of ${pages.length}`)}) Tj`
    );
    ops.push('ET');

    // Horizontal Rule
    ops.push('0.85 0.87 0.91 RG 0.8 w 50 716 m 562 716 l S');

    // Body Lines
    ops.push('BT');
    ops.push('/F1 10 Tf');
    ops.push('0.12 0.14 0.18 rg');
    let y = 696;
    for (const line of pageLines) {
      ops.push(`1 0 0 1 50 ${y} Tm (${escapePdfText(line)}) Tj`);
      y -= 14;
    }
    ops.push('ET');

    const streamStr = ops.join('\n');
    const contentId = addObject(
      `<< /Length ${Buffer.byteLength(streamStr, 'ascii')} >>\nstream\n${streamStr}\nendstream`
    );
    const pageId = addObject(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageObjIds.push(pageId);
  });

  objects[1] = `<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>`;

  const chunks: string[] = ['%PDF-1.4\n'];
  const offsets: number[] = [0];
  let byteOffset = Buffer.byteLength(chunks[0], 'ascii');

  for (let i = 0; i < objects.length; i++) {
    const objStr = `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    offsets.push(byteOffset);
    chunks.push(objStr);
    byteOffset += Buffer.byteLength(objStr, 'ascii');
  }

  const xrefOffset = byteOffset;
  chunks.push(`xref\n0 ${objects.length + 1}\n`);
  chunks.push('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i++) {
    chunks.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  chunks.push(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  return Buffer.from(chunks.join(''), 'ascii');
}

export function buildContractPdfBytes(params: {
  contractReference: string;
  title: string;
  status: string;
  clientName: string;
  companyName: string;
  projectName: string;
  contractValuePaise: number;
  currency: string;
  effectiveDate: string | null;
  expiryDate: string | null;
  versionNumber: number;
  termsText: string;
}): Buffer {
  const isApproved = params.status === 'APPROVED' || params.status === 'ACTIVE';
  const watermarkBanner = isApproved
    ? `OFFICIAL WORKSPACE RECORD (${params.status}) — NOT DIGITALLY SIGNED UNLESS EXECUTED EXTERNALLY`
    : `DRAFT / NON-EXECUTED DOCUMENT (${params.status}) — NOT APPROVED FOR EXTERNAL RELIANCE`;

  const valueDisplay = formatCurrencyPaise(params.contractValuePaise, params.currency, 'en-IN');

  const bodyLines = [
    `Document Version: v${params.versionNumber}   |   Status: ${params.status}`,
    `Legal Entity: ${params.companyName}`,
    `Client: ${params.clientName}`,
    `Project: ${params.projectName || 'Workspace Client Engagement'}`,
    `Authorized Value: ${valueDisplay} (${params.currency})`,
    `Effective Date: ${params.effectiveDate || 'Not specified'}   |   Expiry Date: ${params.expiryDate || 'Not specified'}`,
    '',
    '--------------------------------------------------------------------------------------',
    'CONTRACT TERMS & SCHEDULED ENGAGEMENT SCOPE',
    '--------------------------------------------------------------------------------------',
    '',
    ...params.termsText.split(/\r?\n/),
  ];

  return buildMinimalPdfBuffer({
    title: `${params.title} (${params.contractReference})`,
    subtitle: `${params.companyName} / ${params.clientName}`,
    watermarkBanner,
    bodyLines,
  });
}

export async function persistContractPdfToPrivateDrive(params: {
  workspaceId: string;
  clientId: string;
  contractReference: string;
  title: string;
  versionNumber: number;
  pdfBytes: Buffer;
  existingDriveDocumentId: string | null;
  actorId: string;
  actorName: string;
  env?: Record<string, string | undefined>;
}): Promise<{
  persistedToDrive: boolean;
  storageProvider: 'LOCAL_PRIVATE' | 'NOT_CONFIGURED';
  storageKey: string;
  checksumSha256: string;
  sizeBytes: number;
  driveDocumentId: string | null;
  driveDocumentVersionId: string | null;
  notice: string;
}> {
  const storageStatus = getDriveStorageStatus(params.env);
  const checksumSha256 = createHash('sha256').update(params.pdfBytes).digest('hex');

  if (!storageStatus.configured || storageStatus.provider !== 'LOCAL_PRIVATE') {
    return {
      persistedToDrive: false,
      storageProvider: 'NOT_CONFIGURED',
      storageKey: '',
      checksumSha256,
      sizeBytes: params.pdfBytes.length,
      driveDocumentId: params.existingDriveDocumentId,
      driveDocumentVersionId: null,
      notice: storageStatus.notice,
    };
  }

  const storedObj = await writePrivateDriveObject({
    workspaceId: params.workspaceId,
    clientId: params.clientId,
    buffer: new Uint8Array(params.pdfBytes),
    env: params.env,
  });

  const safeRef = params.contractReference.replace(/[^a-zA-Z0-9_-]/g, '-');
  const fileName = `${safeRef}-v${params.versionNumber}.pdf`;

  const result = await prisma.$transaction(async (tx) => {
    let contractsFolder = await tx.driveFolder.findFirst({
      where: {
        workspaceId: params.workspaceId,
        clientId: params.clientId,
        path: '/Contracts',
        isArchived: false,
      },
    });

    if (!contractsFolder) {
      contractsFolder = await tx.driveFolder.create({
        data: {
          workspaceId: params.workspaceId,
          clientId: params.clientId,
          name: 'Contracts',
          serviceName: 'Finance Contracts',
          path: '/Contracts',
          isSensitive: true,
          ownerId: params.actorId,
        },
      });
    }

    let driveDoc = params.existingDriveDocumentId
      ? await tx.driveDocument.findFirst({
          where: {
            id: params.existingDriveDocumentId,
            workspaceId: params.workspaceId,
            clientId: params.clientId,
          },
        })
      : null;

    if (!driveDoc) {
      driveDoc = await tx.driveDocument.create({
        data: {
          workspaceId: params.workspaceId,
          clientId: params.clientId,
          folderId: contractsFolder.id,
          name: `${safeRef}.pdf`,
          mimeType: 'application/pdf',
          sizeBytes: params.pdfBytes.length,
          storageKey: storedObj.storageKey,
          storageProvider: 'LOCAL_PRIVATE',
          checksumSha256: storedObj.checksumSha256,
          ownerId: params.actorId,
          uploaderId: params.actorId,
          currentVersion: params.versionNumber,
          description: `Contract document for ${params.title} (${params.contractReference})`,
        },
      });
    } else {
      driveDoc = await tx.driveDocument.update({
        where: { id: driveDoc.id },
        data: {
          name: fileName,
          mimeType: 'application/pdf',
          sizeBytes: params.pdfBytes.length,
          storageKey: storedObj.storageKey,
          storageProvider: 'LOCAL_PRIVATE',
          checksumSha256: storedObj.checksumSha256,
          uploaderId: params.actorId,
          currentVersion: params.versionNumber,
        },
      });
    }

    const existingDocVer = await tx.driveDocumentVersion.findUnique({
      where: {
        documentId_versionNumber: {
          documentId: driveDoc.id,
          versionNumber: params.versionNumber,
        },
      },
    });

    const docVer = existingDocVer
      ? await tx.driveDocumentVersion.update({
          where: { id: existingDocVer.id },
          data: {
            storageKey: storedObj.storageKey,
            sizeBytes: params.pdfBytes.length,
            mimeType: 'application/pdf',
            checksumSha256: storedObj.checksumSha256,
            modifiedById: params.actorId,
            modifiedByName: params.actorName,
          },
        })
      : await tx.driveDocumentVersion.create({
          data: {
            workspaceId: params.workspaceId,
            documentId: driveDoc.id,
            versionNumber: params.versionNumber,
            storageKey: storedObj.storageKey,
            sizeBytes: params.pdfBytes.length,
            mimeType: 'application/pdf',
            checksumSha256: storedObj.checksumSha256,
            modifiedById: params.actorId,
            modifiedByName: params.actorName,
          },
        });

    await tx.driveActivityLog.create({
      data: {
        workspaceId: params.workspaceId,
        actorId: params.actorId,
        action: params.versionNumber > 1 ? 'DOCUMENT_VERSIONED' : 'DOCUMENT_UPLOADED',
        clientId: params.clientId,
        folderId: contractsFolder.id,
        documentId: driveDoc.id,
        targetLabel: fileName,
        metadata: JSON.stringify({
          contractReference: params.contractReference,
          versionNumber: params.versionNumber,
          source: 'FINANCE_CONTRACTS',
        }),
      },
    });

    return {
      driveDocumentId: driveDoc.id,
      driveDocumentVersionId: docVer.id,
    };
  });

  return {
    persistedToDrive: true,
    storageProvider: 'LOCAL_PRIVATE',
    storageKey: storedObj.storageKey,
    checksumSha256: storedObj.checksumSha256,
    sizeBytes: params.pdfBytes.length,
    driveDocumentId: result.driveDocumentId,
    driveDocumentVersionId: result.driveDocumentVersionId,
    notice: 'Contract PDF archived cleanly to encrypted-access Private Drive Storage.',
  };
}

export async function loadContractPdfDownloadBytes(params: {
  contract: {
    contractReference: string;
    title: string;
    status: string;
    contractValue: { toString(): string };
    currency: string;
    effectiveDate: string | null;
    expiryDate: string | null;
    termsText: string;
    currentVersionNumber: number;
    client: { name: string };
    project: { name: string } | null;
  };
  version?: {
    versionNumber: number;
    titleSnapshot: string;
    contractValueSnapshot: { toString(): string };
    currency: string;
    termsSnapshot: string;
    isApprovedSnapshot: boolean;
    storageProvider: string;
    storageKey: string;
  } | null;
  companyName: string;
}): Promise<Buffer> {
  if (
    params.version &&
    params.version.storageProvider === 'LOCAL_PRIVATE' &&
    params.version.storageKey
  ) {
    try {
      return await readPrivateDriveObject(params.version.storageKey);
    } catch {
      // Fallback to deterministic regeneration if binary object was relocated
    }
  }

  const ver = params.version;
  return buildContractPdfBytes({
    contractReference: params.contract.contractReference,
    title: ver?.titleSnapshot ?? params.contract.title,
    status: ver
      ? ver.isApprovedSnapshot
        ? 'APPROVED'
        : params.contract.status
      : params.contract.status,
    clientName: params.contract.client.name,
    companyName: params.companyName,
    projectName: params.contract.project?.name ?? '',
    contractValuePaise: parseDecimalToPaise(
      (ver?.contractValueSnapshot ?? params.contract.contractValue).toString()
    ),
    currency: ver?.currency ?? params.contract.currency,
    effectiveDate: params.contract.effectiveDate,
    expiryDate: params.contract.expiryDate,
    versionNumber: ver?.versionNumber ?? params.contract.currentVersionNumber,
    termsText: ver?.termsSnapshot ?? params.contract.termsText,
  });
}
