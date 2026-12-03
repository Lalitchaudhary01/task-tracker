'use client';

import React, { useState } from 'react';
import { Eye, EyeOff, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { createVaultItemAction, updateVaultItemAction } from '../actions/items.actions';
import { encryptVaultItemPayload } from '../lib/crypto';
import {
  ITEM_CATEGORIES,
  ITEM_TYPE_META,
  ITEM_TYPE_ORDER,
} from '../lib/item-meta';
import { parseTotpInput } from '../lib/totp';
import type {
  DecryptedVaultItem,
  DecryptedVaultPayload,
  VaultCustomField,
  VaultCustomFieldType,
  VaultItemDTO,
  VaultItemType,
  VaultSummaryDTO,
} from '../types';
import { ItemTypeIcon } from './VaultIcon';
import { PasswordGeneratorPanel } from './PasswordGeneratorPanel';

interface VaultItemFormModalProps {
  open: boolean;
  vaults: VaultSummaryDTO[];
  defaultVaultId: string;
  initialItemType?: VaultItemType;
  editingItem: DecryptedVaultItem | null;
  getVaultKey: (vaultId: string) => CryptoKey | null;
  onClose: () => void;
  onSaved: (
    item: DecryptedVaultItem,
    rawDto: VaultItemDTO,
    expiresAt: number,
    isEdit: boolean
  ) => void;
  onVaultLocked: () => void;
}

function SecretInput({
  label,
  value,
  onChange,
  placeholder,
  required,
  multiline,
  showGeneratorButton,
  onOpenGenerator,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  required?: boolean;
  multiline?: boolean;
  showGeneratorButton?: boolean;
  onOpenGenerator?: () => void;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label className="block text-xs font-medium text-slate-700">
          {label} {required && <span className="text-rose-500">*</span>}
        </label>
        {showGeneratorButton && onOpenGenerator && (
          <button
            type="button"
            onClick={onOpenGenerator}
            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-[#635BDB] hover:bg-indigo-50"
          >
            <RefreshCw className="h-3 w-3" />
            Generator
          </button>
        )}
      </div>

      {multiline ? (
        <div className="relative">
          <textarea
            rows={3}
            value={visible ? value : value ? '•'.repeat(Math.min(48, value.length)) : ''}
            onChange={(e) => {
              if (!visible) setVisible(true);
              onChange(e.target.value);
            }}
            placeholder={placeholder}
            className="w-full min-w-0 rounded-[10px] border border-slate-200 px-3 py-2 pr-10 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? `Hide ${label}` : `Show ${label}`}
            className="absolute right-2 top-2 inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            {visible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          </button>
        </div>
      ) : (
        <div className="relative">
          <input
            type={visible ? 'text' : 'password'}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            autoComplete="new-password"
            className="h-9 w-full min-w-0 rounded-[10px] border border-slate-200 pl-3 pr-10 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
          />
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? `Hide ${label}` : `Show ${label}`}
            className="absolute right-2 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            {visible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          </button>
        </div>
      )}
    </div>
  );
}

function TextInput({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  required,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  type?: string;
  required?: boolean;
}) {
  return (
    <div className="min-w-0">
      <label className="mb-1.5 block text-xs font-medium text-slate-700">
        {label} {required && <span className="text-rose-500">*</span>}
      </label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-9 w-full min-w-0 rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
      />
    </div>
  );
}

function VaultItemFormBody({
  vaults,
  defaultVaultId,
  initialItemType = 'login',
  editingItem,
  getVaultKey,
  onClose,
  onSaved,
  onVaultLocked,
}: Omit<VaultItemFormModalProps, 'open'>) {
  const p = editingItem?.payload;
  const writableVaults = vaults.filter((v) => v.role !== 'VIEWER');
  const [vaultId, setVaultId] = useState(
    editingItem?.vaultId ??
      (writableVaults.some((v) => v.id === defaultVaultId)
        ? defaultVaultId
        : writableVaults[0]?.id ?? vaults[0]?.id ?? '')
  );
  const [itemType, setItemType] = useState<VaultItemType>(p?.type ?? initialItemType);
  const [title, setTitle] = useState(p?.title ?? '');
  const [category, setCategory] = useState(p?.category ?? 'Work');
  const [favorite, setFavorite] = useState(editingItem?.favorite ?? false);
  const [notes, setNotes] = useState(p?.notes ?? '');
  const [customFields, setCustomFields] = useState<VaultCustomField[]>(
    p?.customFields ?? []
  );

  // Type-specific fields
  const [username, setUsername] = useState(p?.username ?? '');
  const [password, setPassword] = useState(p?.password ?? '');
  const [url, setUrl] = useState(p?.url ?? '');
  const [email, setEmail] = useState(p?.email ?? '');
  const [totpSecret, setTotpSecret] = useState(p?.totpSecret ?? '');
  const [totpIssuer, setTotpIssuer] = useState(p?.totpIssuer ?? '');
  const [totpAccount, setTotpAccount] = useState(p?.totpAccount ?? '');
  const [totpAlgorithm, setTotpAlgorithm] = useState<'SHA1' | 'SHA256' | 'SHA512'>(
    p?.totpAlgorithm ?? 'SHA1'
  );
  const [totpDigits, setTotpDigits] = useState<6 | 8>(p?.totpDigits ?? 6);
  const [totpPeriod, setTotpPeriod] = useState<number>(p?.totpPeriod ?? 30);
  const [content, setContent] = useState(p?.content ?? '');
  const [tagsRaw, setTagsRaw] = useState((p?.tags ?? []).join(', '));
  const [cardholderName, setCardholderName] = useState(p?.cardholderName ?? '');
  const [cardNumber, setCardNumber] = useState(p?.cardNumber ?? '');
  const [expiryDate, setExpiryDate] = useState(p?.expiryDate ?? '');
  const [cvv, setCvv] = useState(p?.cvv ?? '');
  const [billingAddress, setBillingAddress] = useState(p?.billingAddress ?? '');
  const [fullName, setFullName] = useState(p?.fullName ?? '');
  const [phone, setPhone] = useState(p?.phone ?? '');
  const [address, setAddress] = useState(p?.address ?? '');
  const [dateOfBirth, setDateOfBirth] = useState(p?.dateOfBirth ?? '');
  const [apiKey, setApiKey] = useState(p?.apiKey ?? '');
  const [apiSecret, setApiSecret] = useState(p?.apiSecret ?? '');
  const [environment, setEnvironment] = useState(p?.environment ?? 'production');
  const [serviceProvider, setServiceProvider] = useState(p?.serviceProvider ?? '');
  const [expirationDate, setExpirationDate] = useState(p?.expirationDate ?? '');
  const [publicKey, setPublicKey] = useState(p?.publicKey ?? '');
  const [privateKey, setPrivateKey] = useState(p?.privateKey ?? '');
  const [passphrase, setPassphrase] = useState(p?.passphrase ?? '');
  const [fingerprint, setFingerprint] = useState(p?.fingerprint ?? '');
  const [databaseName, setDatabaseName] = useState(p?.databaseName ?? '');
  const [host, setHost] = useState(p?.host ?? '');
  const [port, setPort] = useState(p?.port ?? '');
  const [databaseType, setDatabaseType] = useState(p?.databaseType ?? 'PostgreSQL');
  const [connectionInfo, setConnectionInfo] = useState(p?.connectionInfo ?? '');
  const [networkName, setNetworkName] = useState(p?.networkName ?? '');
  const [securityType, setSecurityType] = useState(p?.securityType ?? 'WPA3');

  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const addCustomField = () => {
    setCustomFields((prev) => [
      ...prev,
      {
        id: `cf-${Date.now()}-${prev.length}`,
        label: '',
        type: 'text',
        value: '',
      },
    ]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!vaultId) {
      setError('Select a destination vault.');
      return;
    }
    if (!title.trim()) {
      setError('Title is required.');
      return;
    }

    const vaultKey = getVaultKey(vaultId);
    if (!vaultKey) {
      onClose();
      onVaultLocked();
      return;
    }

    const cleanCustomFields = customFields
      .filter((f) => f.label.trim().length > 0)
      .map((f) => ({ ...f, label: f.label.trim() }));

    let parsedTotp: ReturnType<typeof parseTotpInput> | null = null;
    if (itemType === 'login' && totpSecret.trim()) {
      try {
        parsedTotp = parseTotpInput(totpSecret);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Invalid TOTP secret.');
        return;
      }
    }

    const payload: DecryptedVaultPayload = {
      version: 1,
      type: itemType,
      title: title.trim(),
      category,
      notes: notes.trim(),
      customFields: cleanCustomFields,
      ...(itemType === 'login' && {
        username: username.trim(),
        password,
        url: url.trim(),
        email: email.trim(),
        ...(parsedTotp && {
          totpSecret: parsedTotp.secret,
          totpIssuer: totpIssuer.trim() || parsedTotp.issuer || title.trim(),
          totpAccount: totpAccount.trim() || parsedTotp.account || username.trim() || email.trim(),
          totpAlgorithm: parsedTotp.issuer ? parsedTotp.algorithm : totpAlgorithm,
          totpDigits: parsedTotp.issuer ? parsedTotp.digits : totpDigits,
          totpPeriod: parsedTotp.issuer ? parsedTotp.period : totpPeriod,
        }),
      }),
      ...(itemType === 'note' && {
        content,
        tags: tagsRaw
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      }),
      ...(itemType === 'card' && {
        cardholderName: cardholderName.trim(),
        cardNumber: cardNumber.trim(),
        expiryDate: expiryDate.trim(),
        cvv: cvv.trim(),
        billingAddress: billingAddress.trim(),
      }),
      ...(itemType === 'identity' && {
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        address: address.trim(),
        dateOfBirth: dateOfBirth.trim(),
      }),
      ...(itemType === 'api_key' && {
        apiKey: apiKey.trim(),
        apiSecret: apiSecret.trim(),
        environment: environment.trim(),
        serviceProvider: serviceProvider.trim(),
        expirationDate: expirationDate.trim(),
      }),
      ...(itemType === 'ssh_key' && {
        publicKey: publicKey.trim(),
        privateKey: privateKey.trim(),
        passphrase,
        fingerprint: fingerprint.trim(),
      }),
      ...(itemType === 'database' && {
        databaseName: databaseName.trim(),
        host: host.trim(),
        port: port.trim(),
        username: username.trim(),
        password,
        databaseType: databaseType.trim(),
        connectionInfo: connectionInfo.trim(),
      }),
      ...(itemType === 'wifi' && {
        networkName: networkName.trim() || title.trim(),
        securityType: securityType.trim(),
        password,
      }),
    };

    setSaving(true);
    try {
      const envelope = await encryptVaultItemPayload(payload, vaultKey, vaultId, {
        favorite,
      });

      const res = editingItem
        ? await updateVaultItemAction({ ...envelope, itemId: editingItem.id })
        : await createVaultItemAction(envelope);

      if (!res.ok) {
        if (res.error.toLowerCase().includes('locked')) {
          onClose();
          onVaultLocked();
        } else {
          setError(res.error);
        }
        return;
      }

      onSaved(
        {
          id: res.data.item.id,
          vaultId: res.data.item.vaultId,
          favorite: res.data.item.favorite,
          createdAt: res.data.item.createdAt,
          updatedAt: res.data.item.updatedAt,
          payload,
        },
        res.data.item,
        res.data.expiresAt,
        Boolean(editingItem)
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to encrypt item.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form id="zk-vault-item-form" onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
        >
          {error}
        </div>
      )}

      {/* Item Type Picker */}
      {!editingItem && (
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            Item Type
          </label>
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
            {ITEM_TYPE_ORDER.map((typeKey) => {
              const meta = ITEM_TYPE_META[typeKey];
              const active = itemType === typeKey;
              return (
                <button
                  key={typeKey}
                  type="button"
                  onClick={() => setItemType(typeKey)}
                  className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-medium transition-colors ${
                    active
                      ? 'border-[#635BDB] bg-indigo-50 text-[#5249C9]'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <ItemTypeIcon type={typeKey} className="h-3.5 w-3.5" />
                  <span className="truncate w-full text-center">{meta.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Vault, Title, Category */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextInput
          label={itemType === 'api_key' ? 'Secret Name' : itemType === 'ssh_key' ? 'Key Name' : 'Title'}
          value={title}
          onChange={setTitle}
          placeholder={`e.g., ${ITEM_TYPE_META[itemType].label} name`}
          required
        />
        <div className="grid grid-cols-2 gap-2.5">
          <div className="min-w-0">
            <label className="mb-1.5 block text-xs font-medium text-slate-700">Vault</label>
            <select
              disabled={Boolean(editingItem)}
              value={vaultId}
              onChange={(e) => setVaultId(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs text-slate-900 disabled:bg-slate-100"
            >
              {writableVaults.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label className="mb-1.5 block text-xs font-medium text-slate-700">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-xs text-slate-900"
            >
              {ITEM_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Type-specific sections */}
      {itemType === 'login' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextInput label="Username" value={username} onChange={setUsername} placeholder="username or handle" />
            <TextInput label="Email" type="email" value={email} onChange={setEmail} placeholder="name@company.com" />
          </div>
          <TextInput label="Website URL" value={url} onChange={setUrl} placeholder="https://app.example.com" />
          <SecretInput
            label="Password"
            value={password}
            onChange={setPassword}
            placeholder="Encrypted locally"
            showGeneratorButton
            onOpenGenerator={() => setGeneratorOpen((v) => !v)}
          />
          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <div className="text-xs font-semibold text-slate-700">
              Authenticator (TOTP 2FA — Optional)
            </div>
            <SecretInput
              label="TOTP Secret or otpauth:// URI"
              value={totpSecret}
              onChange={(val) => {
                setTotpSecret(val);
                if (val.trim().toLowerCase().startsWith('otpauth://')) {
                  try {
                    const parsed = parseTotpInput(val);
                    setTotpSecret(parsed.secret);
                    if (parsed.issuer) setTotpIssuer(parsed.issuer);
                    if (parsed.account) setTotpAccount(parsed.account);
                    if (parsed.algorithm) setTotpAlgorithm(parsed.algorithm);
                    if (parsed.digits) setTotpDigits(parsed.digits);
                    if (parsed.period) setTotpPeriod(parsed.period);
                  } catch {
                    // User may still be typing URI
                  }
                }
              }}
              placeholder="Base32 secret (e.g. JBSWY3DPEHPK3PXP) or otpauth://totp/..."
            />
            {totpSecret.trim() && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <TextInput
                  label="Issuer"
                  value={totpIssuer}
                  onChange={setTotpIssuer}
                  placeholder="GitHub"
                />
                <TextInput
                  label="Account"
                  value={totpAccount}
                  onChange={setTotpAccount}
                  placeholder="user@company.com"
                />
                <div className="min-w-0">
                  <label className="mb-1.5 block text-xs font-medium text-slate-700">
                    Algorithm
                  </label>
                  <select
                    value={totpAlgorithm}
                    onChange={(e) =>
                      setTotpAlgorithm(e.target.value as 'SHA1' | 'SHA256' | 'SHA512')
                    }
                    className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2 text-xs text-slate-900"
                  >
                    <option value="SHA1">SHA-1</option>
                    <option value="SHA256">SHA-256</option>
                    <option value="SHA512">SHA-512</option>
                  </select>
                </div>
                <div className="min-w-0">
                  <label className="mb-1.5 block text-xs font-medium text-slate-700">
                    Digits
                  </label>
                  <select
                    value={totpDigits}
                    onChange={(e) => setTotpDigits(Number(e.target.value) === 8 ? 8 : 6)}
                    className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2 text-xs text-slate-900"
                  >
                    <option value={6}>6 digits</option>
                    <option value={8}>8 digits</option>
                  </select>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {itemType === 'note' && (
        <div className="space-y-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Secure Note Content
            </label>
            <textarea
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write sensitive recovery instructions, codes, or private notes..."
              className="w-full rounded-[10px] border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
            />
          </div>
          <TextInput
            label="Tags (comma-separated)"
            value={tagsRaw}
            onChange={setTagsRaw}
            placeholder="recovery, production, internal"
          />
        </div>
      )}

      {itemType === 'card' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextInput label="Cardholder Name" value={cardholderName} onChange={setCardholderName} placeholder="ArthoVista Corp" />
            <SecretInput label="Card Number" value={cardNumber} onChange={setCardNumber} placeholder="4532 •••• •••• ••••" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <TextInput label="Expiration (MM/YY)" value={expiryDate} onChange={setExpiryDate} placeholder="08/29" />
            <SecretInput label="CVV" value={cvv} onChange={setCvv} placeholder="123" />
          </div>
          <TextInput label="Billing Address" value={billingAddress} onChange={setBillingAddress} placeholder="Street, City, ZIP, Country" />
        </div>
      )}

      {itemType === 'identity' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextInput label="Full Name" value={fullName} onChange={setFullName} placeholder="Lalit Chaudhary" />
            <TextInput label="Email" type="email" value={email} onChange={setEmail} placeholder="name@company.com" />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextInput label="Phone" value={phone} onChange={setPhone} placeholder="+91 98XXXXXXXX" />
            <TextInput label="Date of Birth" type="date" value={dateOfBirth} onChange={setDateOfBirth} />
          </div>
          <TextInput label="Address" value={address} onChange={setAddress} placeholder="Full street address" />
        </div>
      )}

      {itemType === 'api_key' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <TextInput label="Service / Provider" value={serviceProvider} onChange={setServiceProvider} placeholder="AWS, Stripe, OpenAI" />
            <TextInput label="Environment" value={environment} onChange={setEnvironment} placeholder="production / staging" />
            <TextInput label="Expiration Date" type="date" value={expirationDate} onChange={setExpirationDate} />
          </div>
          <SecretInput label="API Key" value={apiKey} onChange={setApiKey} placeholder="pk_live_..." />
          <SecretInput
            label="API Secret / Token"
            value={apiSecret}
            onChange={setApiSecret}
            placeholder="sk_live_..."
            showGeneratorButton
            onOpenGenerator={() => setGeneratorOpen((v) => !v)}
          />
        </div>
      )}

      {itemType === 'ssh_key' && (
        <div className="space-y-3">
          <TextInput label="Fingerprint" value={fingerprint} onChange={setFingerprint} placeholder="SHA256:..." />
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">Public Key</label>
            <textarea
              rows={2}
              value={publicKey}
              onChange={(e) => setPublicKey(e.target.value)}
              placeholder="ssh-ed25519 AAAA..."
              className="w-full rounded-[10px] border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
            />
          </div>
          <SecretInput label="Private Key" value={privateKey} onChange={setPrivateKey} placeholder="-----BEGIN OPENSSH PRIVATE KEY-----" multiline />
          <SecretInput label="Passphrase" value={passphrase} onChange={setPassphrase} placeholder="Optional key passphrase" />
        </div>
      )}

      {itemType === 'database' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <TextInput label="Database Type" value={databaseType} onChange={setDatabaseType} placeholder="PostgreSQL, MySQL, Redis" />
            <TextInput label="Host" value={host} onChange={setHost} placeholder="db.internal.company.com" />
            <TextInput label="Port" value={port} onChange={setPort} placeholder="5432" />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextInput label="Database Name" value={databaseName} onChange={setDatabaseName} placeholder="arthovista_prod" />
            <TextInput label="Username" value={username} onChange={setUsername} placeholder="db_admin" />
          </div>
          <SecretInput
            label="Password"
            value={password}
            onChange={setPassword}
            placeholder="Database password"
            showGeneratorButton
            onOpenGenerator={() => setGeneratorOpen((v) => !v)}
          />
          <SecretInput label="Connection String / URI" value={connectionInfo} onChange={setConnectionInfo} placeholder="postgresql://user:pass@host:5432/db" />
        </div>
      )}

      {itemType === 'wifi' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextInput label="Network Name (SSID)" value={networkName} onChange={setNetworkName} placeholder="ArthoVista-HQ-5G" />
            <div className="min-w-0">
              <label className="mb-1.5 block text-xs font-medium text-slate-700">Security Type</label>
              <select
                value={securityType}
                onChange={(e) => setSecurityType(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 text-sm text-slate-900"
              >
                <option value="WPA3">WPA3</option>
                <option value="WPA2">WPA2</option>
                <option value="WPA">WPA</option>
                <option value="WEP">WEP</option>
                <option value="Open">Open</option>
              </select>
            </div>
          </div>
          <SecretInput
            label="Wi-Fi Password"
            value={password}
            onChange={setPassword}
            placeholder="Network passphrase"
            showGeneratorButton
            onOpenGenerator={() => setGeneratorOpen((v) => !v)}
          />
        </div>
      )}

      {generatorOpen && (
        <PasswordGeneratorPanel
          compact
          onUsePassword={(val) => {
            if (itemType === 'api_key') setApiSecret(val);
            else setPassword(val);
            setGeneratorOpen(false);
          }}
        />
      )}

      {/* Custom Fields */}
      <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/50 p-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700">Custom Fields</span>
          <button
            type="button"
            onClick={addCustomField}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3 w-3" />
            Add Field
          </button>
        </div>

        {customFields.length === 0 ? (
          <p className="text-[11px] text-slate-400">
            Add encrypted custom fields (text, password, URL, email, date, or boolean).
          </p>
        ) : (
          <div className="space-y-2">
            {customFields.map((field, idx) => (
              <div key={field.id} className="grid grid-cols-1 gap-2 sm:grid-cols-12 items-center">
                <input
                  type="text"
                  value={field.label}
                  onChange={(e) =>
                    setCustomFields((prev) =>
                      prev.map((f, i) => (i === idx ? { ...f, label: e.target.value } : f))
                    )
                  }
                  placeholder="Field label"
                  className="sm:col-span-4 h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                />
                <select
                  value={field.type}
                  onChange={(e) =>
                    setCustomFields((prev) =>
                      prev.map((f, i) =>
                        i === idx
                          ? { ...f, type: e.target.value as VaultCustomFieldType }
                          : f
                      )
                    )
                  }
                  className="sm:col-span-3 h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                >
                  <option value="text">Text</option>
                  <option value="password">Password</option>
                  <option value="url">URL</option>
                  <option value="email">Email</option>
                  <option value="date">Date</option>
                  <option value="boolean">Boolean</option>
                </select>
                {field.type === 'boolean' ? (
                  <select
                    value={field.value || 'false'}
                    onChange={(e) =>
                      setCustomFields((prev) =>
                        prev.map((f, i) => (i === idx ? { ...f, value: e.target.value } : f))
                      )
                    }
                    className="sm:col-span-4 h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                  >
                    <option value="true">True</option>
                    <option value="false">False</option>
                  </select>
                ) : (
                  <input
                    type={field.type === 'password' ? 'password' : field.type === 'date' ? 'date' : 'text'}
                    value={field.value}
                    onChange={(e) =>
                      setCustomFields((prev) =>
                        prev.map((f, i) => (i === idx ? { ...f, value: e.target.value } : f))
                      )
                    }
                    placeholder="Value"
                    className="sm:col-span-4 h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                  />
                )}
                <button
                  type="button"
                  onClick={() =>
                    setCustomFields((prev) => prev.filter((_, i) => i !== idx))
                  }
                  aria-label="Remove custom field"
                  className="sm:col-span-1 inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Notes + Favorite */}
      <div>
        <label className="mb-1.5 block text-xs font-medium text-slate-700">Notes</label>
        <textarea
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Encrypted end-to-end along with all metadata..."
          className="w-full rounded-[10px] border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#635BDB] focus:outline-none"
        />
      </div>

      <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
        <input
          type="checkbox"
          checked={favorite}
          onChange={(e) => setFavorite(e.target.checked)}
          className="h-3.5 w-3.5 rounded border-slate-300 text-[#635BDB] focus:ring-[#635BDB]"
        />
        Pin to Favorites
      </label>

      <input type="hidden" value={saving ? '1' : '0'} />
    </form>
  );
}

export function VaultItemFormModal(props: VaultItemFormModalProps) {
  const { open, editingItem, onClose } = props;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingItem ? `Edit ${editingItem.payload.title}` : 'Add Encrypted Item'}
      subtitle="All fields and metadata are encrypted client-side with AES-256-GCM envelope keys."
      maxWidth="640px"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="zk-vault-item-form"
            className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9]"
          >
            {editingItem ? 'Save Encrypted Changes' : 'Encrypt & Save'}
          </button>
        </>
      }
    >
      {open && (
        <VaultItemFormBody
          key={editingItem?.id ?? `new-${props.initialItemType ?? 'login'}`}
          vaults={props.vaults}
          defaultVaultId={props.defaultVaultId}
          initialItemType={props.initialItemType}
          editingItem={editingItem}
          getVaultKey={props.getVaultKey}
          onClose={onClose}
          onSaved={props.onSaved}
          onVaultLocked={props.onVaultLocked}
        />
      )}
    </Modal>
  );
}
