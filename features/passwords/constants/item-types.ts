import type { VaultItemType } from '../types';

export interface ItemTypeMeta {
  type: VaultItemType;
  label: string;
  pluralLabel: string;
  description: string;
  badgeClass: string;
}

export const ITEM_TYPE_META: Record<VaultItemType, ItemTypeMeta> = {
  login: {
    type: 'login',
    label: 'Login',
    pluralLabel: 'Logins',
    description: 'Website or application username & password',
    badgeClass: 'border-indigo-200 bg-indigo-50 text-[#5249C9]',
  },
  note: {
    type: 'note',
    label: 'Secure Note',
    pluralLabel: 'Secure Notes',
    description: 'Encrypted private notes, recovery codes, or instructions',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-700',
  },
  card: {
    type: 'card',
    label: 'Credit Card',
    pluralLabel: 'Credit Cards',
    description: 'Payment cardholder, number, expiration & CVV',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  identity: {
    type: 'identity',
    label: 'Identity',
    pluralLabel: 'Identities',
    description: 'Personal or corporate identity & contact details',
    badgeClass: 'border-sky-200 bg-sky-50 text-sky-700',
  },
  api_key: {
    type: 'api_key',
    label: 'API Key',
    pluralLabel: 'API Keys',
    description: 'API tokens, client secrets, and environment credentials',
    badgeClass: 'border-violet-200 bg-violet-50 text-violet-700',
  },
  ssh_key: {
    type: 'ssh_key',
    label: 'SSH Key',
    pluralLabel: 'SSH Keys',
    description: 'Public/private SSH keys, passphrases & fingerprints',
    badgeClass: 'border-slate-300 bg-slate-100 text-slate-700',
  },
  database: {
    type: 'database',
    label: 'Database',
    pluralLabel: 'Database Credentials',
    description: 'Host, port, database name, credentials & connection info',
    badgeClass: 'border-cyan-200 bg-cyan-50 text-cyan-700',
  },
  wifi: {
    type: 'wifi',
    label: 'Wi-Fi',
    pluralLabel: 'Wi-Fi',
    description: 'Network SSID, security protocol & password',
    badgeClass: 'border-teal-200 bg-teal-50 text-teal-700',
  },
  custom: {
    type: 'custom',
    label: 'Custom Item',
    pluralLabel: 'Custom Items',
    description: 'Flexible encrypted secret with custom fields',
    badgeClass: 'border-purple-200 bg-purple-50 text-purple-700',
  },
};

export const ITEM_TYPE_ORDER: VaultItemType[] = [
  'login',
  'note',
  'card',
  'identity',
  'api_key',
  'ssh_key',
  'database',
  'wifi',
  'custom',
];
