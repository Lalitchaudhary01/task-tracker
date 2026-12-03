import { z } from 'zod';

export const base64String = (minLen: number, maxLen: number) =>
  z
    .string()
    .min(minLen)
    .max(maxLen)
    .regex(/^[A-Za-z0-9+/=_-]+$/, 'Invalid Base64 encoding.');

export const vaultItemTypeSchema = z.enum([
  'login',
  'note',
  'card',
  'identity',
  'api_key',
  'ssh_key',
  'database',
  'wifi',
  'custom',
]);

export const vaultIconSchema = z.enum([
  'shield',
  'briefcase',
  'code',
  'landmark',
  'folder',
  'globe',
  'server',
  'lock',
]);
