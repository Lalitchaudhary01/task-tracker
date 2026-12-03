import { formatTimestamp } from '@/lib/utils';

export function formatVaultTimestamp(iso: string | Date): string {
  return formatTimestamp(typeof iso === 'string' ? iso : iso.toISOString());
}
