import type { DecryptedVaultPayload } from '../types';

/**
 * Extracts a safe primary subtitle (username, host, network, cardholder, service) for card/list preview.
 */
export function getItemPrimarySubtitle(payload: DecryptedVaultPayload): string {
  switch (payload.type) {
    case 'login':
      return payload.username || payload.email || payload.url || 'Login credential';
    case 'note':
      return payload.tags?.length ? payload.tags.join(', ') : 'Encrypted secure note';
    case 'card': {
      const digits = (payload.cardNumber ?? '').replace(/\D/g, '');
      const last4 = digits.length >= 4 ? `•••• ${digits.slice(-4)}` : '';
      return [payload.cardholderName, last4].filter(Boolean).join(' · ') || 'Payment card';
    }
    case 'identity':
      return payload.email || payload.fullName || payload.phone || 'Identity profile';
    case 'api_key':
      return (
        [payload.serviceProvider, payload.environment].filter(Boolean).join(' · ') ||
        'Developer secret'
      );
    case 'ssh_key':
      return payload.fingerprint || 'SSH key pair';
    case 'database':
      return (
        [payload.databaseType, payload.host, payload.databaseName]
          .filter(Boolean)
          .join(' · ') || 'Database connection'
      );
    case 'wifi':
      return (
        [payload.networkName, payload.securityType].filter(Boolean).join(' · ') ||
        'Wi-Fi network'
      );
    case 'custom':
      return `${payload.customFields?.length ?? 0} custom field(s)`;
    default:
      return payload.category || 'Encrypted item';
  }
}

/**
 * Collects all searchable plaintext text from a decrypted item payload for local client-side search.
 */
export function getItemSearchableText(payload: DecryptedVaultPayload): string {
  const parts: string[] = [
    payload.title,
    payload.category,
    payload.type,
    payload.notes ?? '',
    payload.username ?? '',
    payload.url ?? '',
    payload.email ?? '',
    payload.content ?? '',
    ...(payload.tags ?? []),
    payload.cardholderName ?? '',
    payload.fullName ?? '',
    payload.phone ?? '',
    payload.address ?? '',
    payload.serviceProvider ?? '',
    payload.environment ?? '',
    payload.fingerprint ?? '',
    payload.databaseName ?? '',
    payload.host ?? '',
    payload.databaseType ?? '',
    payload.networkName ?? '',
    payload.securityType ?? '',
  ];

  for (const field of payload.customFields ?? []) {
    parts.push(field.label);
    if (field.type !== 'password') {
      parts.push(field.value);
    }
  }

  return parts.join(' ').toLowerCase();
}
