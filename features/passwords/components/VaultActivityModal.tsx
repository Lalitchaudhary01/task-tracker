'use client';

import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { formatTimestamp, triggerBrowserFileDownload } from '@/lib/utils';
import type { VaultAuditEventDTO, VaultSummaryDTO } from '../types';

interface VaultActivityModalProps {
  open: boolean;
  onClose: () => void;
  vaults: VaultSummaryDTO[];
  auditEvents: VaultAuditEventDTO[];
}

export function VaultActivityModal({
  open,
  onClose,
  vaults,
  auditEvents,
}: VaultActivityModalProps) {
  const [auditVaultFilter, setAuditVaultFilter] = useState('all');
  const [auditEventFilter, setAuditEventFilter] = useState('all');

  const filteredEvents = auditEvents.filter(
    (ev) =>
      (auditVaultFilter === 'all' || ev.vaultId === auditVaultFilter) &&
      (auditEventFilter === 'all' || ev.eventType === auditEventFilter)
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Vault Activity History"
      subtitle="Zero-secret security audit events for your personal and managed shared vaults."
      maxWidth="640px"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              triggerBrowserFileDownload(
                JSON.stringify(auditEvents, null, 2),
                `arthovista-vault-audit-${new Date().toISOString().slice(0, 10)}.json`,
                'application/json;charset=utf-8'
              );
            }}
            disabled={auditEvents.length === 0}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export Activity JSON
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-lg bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9]"
          >
            Close
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={auditVaultFilter}
            onChange={(e) => setAuditVaultFilter(e.target.value)}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
          >
            <option value="all">All Vaults</option>
            {vaults.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
          <select
            value={auditEventFilter}
            onChange={(e) => setAuditEventFilter(e.target.value)}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
          >
            <option value="all">All Event Types</option>
            {Array.from(new Set(auditEvents.map((e) => e.eventType))).map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </div>

        <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
          {filteredEvents.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              No matching vault activity events recorded yet.
            </p>
          ) : (
            filteredEvents.map((ev) => (
              <div
                key={ev.id}
                className="space-y-1 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#5249C9]">
                      {ev.eventType}
                    </span>
                    {ev.vaultName && (
                      <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                        {ev.vaultName}
                      </span>
                    )}
                    {ev.actorName && (
                      <span className="text-[11px] text-slate-500">by {ev.actorName}</span>
                    )}
                  </div>
                  <span className="shrink-0 text-[10px] text-slate-400">
                    {formatTimestamp(ev.createdAt)}
                  </span>
                </div>
                {Object.keys(ev.metadata).length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {Object.entries(ev.metadata).map(([mk, mv]) => (
                      <span
                        key={mk}
                        className="rounded border border-slate-100 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500"
                      >
                        {mk}: {String(mv)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
}
