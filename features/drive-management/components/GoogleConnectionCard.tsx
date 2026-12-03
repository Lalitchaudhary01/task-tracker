'use client';

import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  ExternalLink,
  KeyRound,
  RefreshCw,
  Settings2,
  Unplug,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { cn, formatTimestamp } from '@/lib/utils';
import type { GoogleConnectionDetailsDTO, GoogleConnectionStatus } from '../types';

interface GoogleConnectionCardProps {
  connection: GoogleConnectionDetailsDTO;
  busy: boolean;
  onStartOAuth: () => Promise<void>;
  onCheckHealth: () => Promise<void>;
  onDisconnect: () => Promise<void>;
}

const STATUS_BADGE: Record<
  GoogleConnectionStatus,
  { label: string; cls: string }
> = {
  CONNECTED: {
    label: 'Connected',
    cls: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  SYNCING: {
    label: 'Syncing...',
    cls: 'border-indigo-200 bg-indigo-50 text-[#5249C9]',
  },
  SYNC_FAILED: {
    label: 'Sync Failed',
    cls: 'border-rose-200 bg-rose-50 text-rose-700',
  },
  TOKEN_EXPIRED: {
    label: 'Token Expired',
    cls: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  NOT_CONNECTED: {
    label: 'Not Connected',
    cls: 'border-slate-200 bg-slate-100 text-slate-600',
  },
  CONFIGURATION_REQUIRED: {
    label: 'Configuration Required',
    cls: 'border-amber-200 bg-amber-50 text-amber-800',
  },
};

export function GoogleConnectionCard({
  connection,
  busy,
  onStartOAuth,
  onCheckHealth,
  onDisconnect,
}: GoogleConnectionCardProps) {
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const badge = STATUS_BADGE[connection.status];

  return (
    <>
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={cn(
                'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border',
                connection.connected
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-amber-200 bg-amber-50 text-amber-700'
              )}
            >
              {connection.connected ? (
                <Cloud className="h-5 w-5" />
              ) : (
                <CloudOff className="h-5 w-5" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  Google Workspace Drive Integration
                </h2>
                <span
                  className={cn(
                    'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                    badge.cls
                  )}
                >
                  {badge.label}
                </span>
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                  Method:{' '}
                  {connection.authMethod === 'OAUTH'
                    ? 'OAuth 2.0'
                    : connection.authMethod === 'SERVICE_ACCOUNT'
                      ? 'Service Account'
                      : 'None'}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Tokens remain encrypted on the server using AES-256-GCM and are never exposed to the browser.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void onCheckHealth()}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <Activity className="h-3.5 w-3.5" />
              Health Check
            </button>

            {connection.connected || connection.status === 'TOKEN_EXPIRED' ? (
              <>
                <button
                  type="button"
                  disabled={busy || !connection.oauthConfigured}
                  onClick={() => void onStartOAuth()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-[#5249C9] hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Reconnect OAuth
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDisconnect(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                >
                  <Unplug className="h-3.5 w-3.5" />
                  Disconnect
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={busy || !connection.oauthConfigured}
                onClick={() => void onStartOAuth()}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Connect Google Drive
              </button>
            )}
          </div>
        </div>

        {/* Metadata row */}
        <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-xs md:grid-cols-5">
          <div>
            <p className="text-[11px] text-slate-400">Workspace Account</p>
            <p className="mt-0.5 truncate font-medium text-slate-800">
              {connection.connectedEmail || 'Not linked'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">Connected Since</p>
            <p className="mt-0.5 font-medium text-slate-800">
              {connection.connectedAt ? formatTimestamp(connection.connectedAt) : '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">Last Sync</p>
            <p className="mt-0.5 font-medium text-slate-800">
              {connection.lastSyncedAt ? formatTimestamp(connection.lastSyncedAt) : 'Never'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">Last Health Check</p>
            <p className="mt-0.5 font-medium text-slate-800">
              {connection.lastHealthCheckAt
                ? formatTimestamp(connection.lastHealthCheckAt)
                : 'Not checked'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">Shared Drives</p>
            <p className="mt-0.5 font-semibold text-slate-900">
              {connection.connectedSharedDrivesCount}
            </p>
          </div>
        </div>

        {/* Error banner */}
        {connection.lastError && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{connection.lastError}</span>
          </div>
        )}

        {/* Configuration Guide when env variables are incomplete */}
        {(!connection.configured || connection.setupInstructions.length > 0) && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900">
            <div className="flex items-center gap-1.5 font-semibold">
              <Settings2 className="h-4 w-4 text-amber-700" />
              {connection.configured
                ? 'Optional Secondary Auth Configuration'
                : 'Server Configuration Required to Enable Google Drive API'}
            </div>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[11px] text-amber-800">
              {connection.setupInstructions.map((line) => (
                <li key={line}>{line}</li>
              ))}
              {connection.oauthConfigured && (
                <li className="flex items-center gap-1 text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  OAuth 2.0 server credentials detected — click Connect Google Drive to authorize.
                </li>
              )}
              {!connection.configured && (
                <li className="flex items-center gap-1 font-medium">
                  <KeyRound className="h-3 w-3 shrink-0" />
                  Existing local ArthoVista client folders, uploads, and access controls continue operating normally without Google credentials.
                </li>
              )}
            </ul>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmDisconnect}
        onClose={() => setConfirmDisconnect(false)}
        variant="danger"
        title="Disconnect Google Workspace Integration"
        description="Revoke the workspace OAuth token and clear encrypted Google credentials? Local ArthoVista folders, documents, and employee permissions will be preserved."
        confirmLabel="Disconnect Google Drive"
        onConfirm={() => void onDisconnect()}
      />
    </>
  );
}
