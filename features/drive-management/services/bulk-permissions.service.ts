import type {
  BulkOperationMode,
  BulkPermissionPreviewDTO,
  BulkPreviewPairDTO,
  DrivePermissionCapabilities,
} from '../types';

const CAPABILITY_KEYS: Array<keyof DrivePermissionCapabilities> = [
  'canView',
  'canUpload',
  'canEdit',
  'canDownload',
  'canDelete',
  'canShare',
];

const EMPTY_CAPS: DrivePermissionCapabilities = {
  canView: false,
  canUpload: false,
  canEdit: false,
  canDownload: false,
  canDelete: false,
  canShare: false,
};

function countCapabilities(caps: DrivePermissionCapabilities | null): number {
  if (!caps) return 0;
  return CAPABILITY_KEYS.reduce((acc, k) => acc + (caps[k] ? 1 : 0), 0);
}

function capabilitiesEqual(
  a: DrivePermissionCapabilities | null,
  b: DrivePermissionCapabilities | null
): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return CAPABILITY_KEYS.every((k) => a[k] === b[k]);
}

export function computeNextCapabilitiesForMode(input: {
  mode: BulkOperationMode;
  current: DrivePermissionCapabilities | null;
  requested?: DrivePermissionCapabilities;
}): { next: DrivePermissionCapabilities | null; skipReason: string | null } {
  const { mode, current, requested } = input;
  const reqCaps = requested ?? EMPTY_CAPS;

  if (mode === 'REVOKE') {
    if (!current) return { next: null, skipReason: 'No active grant to revoke' };
    return { next: null, skipReason: null };
  }

  if (mode === 'SET_EXPIRY') {
    if (!current) return { next: null, skipReason: 'No active grant to extend/expire' };
    return { next: { ...current }, skipReason: null };
  }

  if (mode === 'SET') {
    const anyEnabled = CAPABILITY_KEYS.some((k) => reqCaps[k]);
    if (!anyEnabled) {
      return { next: null, skipReason: 'Select at least one capability' };
    }
    return {
      next: {
        ...reqCaps,
        canView: true,
      },
      skipReason: null,
    };
  }

  if (mode === 'GRANT') {
    const base = current ?? EMPTY_CAPS;
    const merged: DrivePermissionCapabilities = {
      canView: base.canView || reqCaps.canView,
      canUpload: base.canUpload || reqCaps.canUpload,
      canEdit: base.canEdit || reqCaps.canEdit,
      canDownload: base.canDownload || reqCaps.canDownload,
      canDelete: base.canDelete || reqCaps.canDelete,
      canShare: base.canShare || reqCaps.canShare,
    };
    const anyEnabled = CAPABILITY_KEYS.some((k) => merged[k]);
    if (anyEnabled) merged.canView = true;
    return { next: merged, skipReason: null };
  }

  // REMOVE mode
  if (!current) {
    return { next: null, skipReason: 'No active grant to update' };
  }
  const reduced: DrivePermissionCapabilities = {
    canView: current.canView && !reqCaps.canView,
    canUpload: current.canUpload && !reqCaps.canUpload,
    canEdit: current.canEdit && !reqCaps.canEdit,
    canDownload: current.canDownload && !reqCaps.canDownload,
    canDelete: current.canDelete && !reqCaps.canDelete,
    canShare: current.canShare && !reqCaps.canShare,
  };
  return { next: reduced, skipReason: null };
}

export function buildBulkPreviewSummary(input: {
  mode: BulkOperationMode;
  users: Array<{ id: string; name: string }>;
  folders: Array<{ id: string; clientId: string; path: string }>;
  activeGrantMap: Map<
    string,
    {
      capabilities: DrivePermissionCapabilities;
      expiresAt: Date | null;
    }
  >;
  requestedCapabilities?: DrivePermissionCapabilities;
  requestedExpiresAt: string | null;
}): BulkPermissionPreviewDTO {
  const pairs: BulkPreviewPairDTO[] = [];
  let expandCount = 0;
  let reduceCount = 0;
  let unchangedCount = 0;

  for (const user of input.users) {
    for (const folder of input.folders) {
      const key = `${user.id}::${folder.id}`;
      const existing = input.activeGrantMap.get(key) ?? null;
      const currentCapabilities = existing ? existing.capabilities : null;
      const currentExpiry = existing?.expiresAt ? existing.expiresAt.toISOString() : null;

      const { next, skipReason } = computeNextCapabilitiesForMode({
        mode: input.mode,
        current: currentCapabilities,
        requested: input.requestedCapabilities,
      });

      const newExpiry =
        input.mode === 'REVOKE'
          ? null
          : input.mode === 'SET_EXPIRY' || input.mode === 'SET'
            ? input.requestedExpiresAt
            : currentExpiry;

      let changeSummary: BulkPreviewPairDTO['changeSummary'] = 'UNCHANGED';
      if (skipReason) {
        changeSummary = 'UNCHANGED';
        unchangedCount += 1;
      } else if (input.mode === 'REVOKE') {
        changeSummary = 'REVOKED';
        reduceCount += 1;
      } else {
        const beforeCount = countCapabilities(currentCapabilities);
        const afterCount = countCapabilities(next);
        const capsSame = capabilitiesEqual(currentCapabilities, next);
        const expirySame = currentExpiry === newExpiry;

        if (capsSame && expirySame) {
          changeSummary = 'UNCHANGED';
          unchangedCount += 1;
        } else if (afterCount > beforeCount) {
          changeSummary = 'EXPANDED';
          expandCount += 1;
        } else if (afterCount < beforeCount) {
          changeSummary = 'REDUCED';
          reduceCount += 1;
        } else {
          changeSummary = 'MODIFIED';
          expandCount += 1;
        }
      }

      pairs.push({
        userId: user.id,
        userName: user.name,
        folderId: folder.id,
        clientId: folder.clientId,
        folderPath: folder.path,
        currentCapabilities,
        newCapabilities: next,
        currentExpiry,
        newExpiry,
        changeSummary,
      });
    }
  }

  return {
    mode: input.mode,
    affectedEmployeesCount: input.users.length,
    affectedFoldersCount: input.folders.length,
    totalPairs: pairs.length,
    expandCount,
    reduceCount,
    unchangedCount,
    pairs,
  };
}
