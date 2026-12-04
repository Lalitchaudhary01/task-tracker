'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
} from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { cn } from '@/lib/utils';
import { PAYMENT_SCHEDULE_TEMPLATES_META } from '../../constants/navigation';
import { createPaymentScheduleAction } from '../../actions/schedules.actions';
import {
  formatCurrencyPaise,
  getTodayIsoDateInTimezone,
  paiseToDecimalString,
  validateAndComputeInstallmentPlan,
} from '../../services/payment-calculation.service';
import type {
  FinanceClientOptionDTO,
  FinanceCurrencyFormat,
  FinanceEmployeeOptionDTO,
  FinanceProjectOptionDTO,
  PaymentScheduleDetailDTO,
  PaymentTemplateType,
} from '../../types';

interface DraftInstallmentRow {
  sequenceNumber: number;
  name: string;
  description: string;
  percentage: string;
  amount: string;
  dueDate: string;
  milestoneReference: string;
}

interface CreatePaymentScheduleModalProps {
  open: boolean;
  workspaceId: string;
  defaultCurrency: string;
  currencyFormat: FinanceCurrencyFormat;
  timezone: string;
  clients: FinanceClientOptionDTO[];
  projects: FinanceProjectOptionDTO[];
  employees: FinanceEmployeeOptionDTO[];
  onClose: () => void;
  onCreated: (detail: PaymentScheduleDetailDTO) => void;
}

function addDaysIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function CreatePaymentScheduleModal({
  open,
  workspaceId,
  defaultCurrency,
  currencyFormat,
  timezone,
  clients,
  projects,
  employees,
  onClose,
  onCreated,
}: CreatePaymentScheduleModalProps) {
  const todayIso = useMemo(() => getTodayIsoDateInTimezone(timezone), [timezone]);

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [clientSearch, setClientSearch] = useState('');
  const [clientId, setClientId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [dealReference, setDealReference] = useState('');
  const [serviceName, setServiceName] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [currency, setCurrency] = useState(defaultCurrency || 'INR');
  const [assignedEmployeeId, setAssignedEmployeeId] = useState('');
  const [notes, setNotes] = useState('');

  const [templateType, setTemplateType] =
    useState<PaymentTemplateType>('TWO_INSTALLMENTS');
  const [entryMode, setEntryMode] = useState<'PERCENTAGE' | 'AMOUNT'>(
    'PERCENTAGE'
  );
  const [rows, setRows] = useState<DraftInstallmentRow[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const buildRowsForTemplate = React.useCallback(
    (tpl: PaymentTemplateType) => {
      const meta =
        PAYMENT_SCHEDULE_TEMPLATES_META.find((t) => t.key === tpl) ??
        PAYMENT_SCHEDULE_TEMPLATES_META[1];

      const nextRows: DraftInstallmentRow[] = meta.defaultSplits.map(
        (split, idx) => ({
          sequenceNumber: idx + 1,
          name: split.name,
          description: '',
          percentage: split.percentage,
          amount: '',
          dueDate: addDaysIso(todayIso, idx * 15),
          milestoneReference: '',
        })
      );
      setRows(nextRows);
    },
    [todayIso]
  );

  React.useEffect(() => {
    if (!open) return;
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      setStep(1);
      setClientSearch('');
      setClientId(clients[0]?.id ?? '');
      setProjectId('');
      setDealReference('');
      setServiceName('');
      setTotalAmount('');
      setCurrency(defaultCurrency || 'INR');
      setAssignedEmployeeId('');
      setNotes('');
      setTemplateType('TWO_INSTALLMENTS');
      setEntryMode('PERCENTAGE');
      buildRowsForTemplate('TWO_INSTALLMENTS');
      setErrorMsg(null);
    });
    return () => {
      active = false;
    };
  }, [open, clients, defaultCurrency, buildRowsForTemplate]);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.industry.toLowerCase().includes(q)
    );
  }, [clients, clientSearch]);

  const selectedClient = clients.find((c) => c.id === clientId) ?? null;

  const livePlanPreview = useMemo(() => {
    try {
      const cleanDeal = totalAmount.trim();
      if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(cleanDeal)) {
        return { valid: false as const, error: 'Enter a valid deal value.', items: [] };
      }
      const dealPaise = Math.round(Number(cleanDeal) * 100);
      const items = validateAndComputeInstallmentPlan({
        totalDealPaise: dealPaise,
        entryMode,
        installments: rows.map((r) => ({
          sequenceNumber: r.sequenceNumber,
          name: r.name,
          description: r.description,
          percentage: r.percentage,
          amount: r.amount,
          dueDate: r.dueDate,
          milestoneReference: r.milestoneReference || null,
        })),
      });
      return { valid: true as const, dealPaise, items, error: null };
    } catch (err) {
      return {
        valid: false as const,
        error: err instanceof Error ? err.message : 'Invalid installment plan.',
        items: [],
      };
    }
  }, [totalAmount, entryMode, rows]);

  const selectTemplate = (tpl: PaymentTemplateType) => {
    setTemplateType(tpl);
    setEntryMode('PERCENTAGE');
    buildRowsForTemplate(tpl);
  };

  const handleEntryModeChange = (nextMode: 'PERCENTAGE' | 'AMOUNT') => {
    if (nextMode === entryMode) return;
    if (nextMode === 'AMOUNT' && livePlanPreview.valid) {
      setRows((prev) =>
        prev.map((row, idx) => ({
          ...row,
          amount: paiseToDecimalString(
            livePlanPreview.items[idx]?.amountPaise ?? 0
          ),
        }))
      );
    }
    setEntryMode(nextMode);
  };

  const addCustomRow = () => {
    setTemplateType('CUSTOM');
    const maxSeq = rows.reduce((m, r) => Math.max(m, r.sequenceNumber), 0);
    setRows((prev) => [
      ...prev,
      {
        sequenceNumber: maxSeq + 1,
        name: `Installment ${maxSeq + 1}`,
        description: '',
        percentage: '0.00',
        amount: '0.00',
        dueDate: addDaysIso(todayIso, prev.length * 15),
        milestoneReference: '',
      },
    ]);
  };

  const removeRow = (seq: number) => {
    if (rows.length <= 1) return;
    setTemplateType('CUSTOM');
    setRows((prev) =>
      prev
        .filter((r) => r.sequenceNumber !== seq)
        .map((r, idx) => ({ ...r, sequenceNumber: idx + 1 }))
    );
  };

  const handleSave = async (saveMode: 'DRAFT' | 'ACTIVE') => {
    setSubmitting(true);
    setErrorMsg(null);

    const res = await createPaymentScheduleAction({
      workspaceId,
      clientId,
      projectId: projectId || null,
      dealReference: dealReference || null,
      serviceName,
      totalAmount,
      currency,
      templateType,
      entryMode,
      saveMode,
      assignedEmployeeId: assignedEmployeeId || null,
      notes,
      installments: rows.map((r) => ({
        sequenceNumber: r.sequenceNumber,
        name: r.name,
        description: r.description,
        ...(entryMode === 'PERCENTAGE'
          ? { percentage: r.percentage }
          : { amount: r.amount }),
        dueDate: r.dueDate,
        milestoneReference: r.milestoneReference || null,
      })),
    });

    if (res.ok) {
      onCreated(res.data);
      onClose();
    } else {
      setErrorMsg(res.error);
    }
    setSubmitting(false);
  };

  const canMoveFromStep1 = Boolean(
    clientId && serviceName.trim().length >= 2 && Number(totalAmount) > 0
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create Payment Schedule"
      subtitle={`Step ${step} of 5 • Structured client billing plan`}
      maxWidth="max-w-3xl"
    >
      <div className="space-y-5">
        {/* Stepper Header */}
        <div className="grid grid-cols-5 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1.5 text-[11px] font-medium">
          {[
            { num: 1, label: '1. Client & Deal' },
            { num: 2, label: '2. Template' },
            { num: 3, label: '3. Installments' },
            { num: 4, label: '4. Review' },
            { num: 5, label: '5. Save' },
          ].map((item) => (
            <button
              key={item.num}
              type="button"
              onClick={() => {
                if (item.num < step || (item.num === 2 && canMoveFromStep1)) {
                  setStep(item.num as 1 | 2 | 3 | 4 | 5);
                }
              }}
              className={cn(
                'rounded-lg px-2 py-1.5 text-center transition-colors truncate',
                step === item.num
                  ? 'bg-white font-semibold text-[#5249C9] shadow-xs'
                  : item.num < step
                    ? 'text-emerald-700'
                    : 'text-slate-400'
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Step 1: Select Client & Deal */}
        {step === 1 && (
          <div className="space-y-4">
            {clients.length === 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                <p className="font-semibold">No active workspace clients found</p>
                <p className="mt-1">
                  Create an active client in Drive Management first so payment schedules
                  stay linked to verified workspace clients.
                </p>
                <Link
                  href="/admin/drive-management/clients"
                  className="mt-2 inline-block font-semibold text-[#5249C9] underline"
                >
                  Go to Clients Management →
                </Link>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Filter Authorized Clients
                    </label>
                    <input
                      type="search"
                      value={clientSearch}
                      onChange={(e) => setClientSearch(e.target.value)}
                      placeholder="Search name, code, or industry..."
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Client <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={clientId}
                      onChange={(e) => setClientId(e.target.value)}
                      required
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
                    >
                      <option value="">Select authorized client...</option>
                      {filteredClients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Service Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={serviceName}
                      onChange={(e) => setServiceName(e.target.value)}
                      required
                      placeholder="e.g., Enterprise SaaS Implementation"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      CRM Deal / Case Reference (Optional)
                    </label>
                    <input
                      type="text"
                      value={dealReference}
                      onChange={(e) => setDealReference(e.target.value)}
                      placeholder="e.g., DEAL-2026-042"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Total Agreed Deal Value <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={totalAmount}
                      onChange={(e) => setTotalAmount(e.target.value)}
                      required
                      placeholder="e.g., 150000.00"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Currency
                    </label>
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
                    >
                      <option value="INR">INR (₹)</option>
                      <option value="USD">USD ($)</option>
                      <option value="EUR">EUR (€)</option>
                      <option value="GBP">GBP (£)</option>
                      <option value="AED">AED</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Linked Project (Optional)
                    </label>
                    <select
                      value={projectId}
                      onChange={(e) => setProjectId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
                    >
                      <option value="">No linked project</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.code} — {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Assigned Finance / Account Owner (Optional)
                    </label>
                    <select
                      value={assignedEmployeeId}
                      onChange={(e) => setAssignedEmployeeId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
                    >
                      <option value="">Unassigned</option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.name} ({emp.departmentName})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700">
                      Internal Notes (Optional)
                    </label>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Commercial terms, billing contact instructions..."
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#635BDB] focus:outline-none"
                    />
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* Step 2: Payment Template */}
        {step === 2 && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {PAYMENT_SCHEDULE_TEMPLATES_META.map((tpl) => {
              const selected = templateType === tpl.key;
              return (
                <button
                  key={tpl.key}
                  type="button"
                  onClick={() => selectTemplate(tpl.key)}
                  className={cn(
                    'rounded-xl border p-4 text-left transition-all',
                    selected
                      ? 'border-[#635BDB] bg-indigo-50/60 ring-1 ring-[#635BDB]'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">
                      {tpl.label}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      {tpl.defaultSplits.length} stage
                      {tpl.defaultSplits.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-500">
                    {tpl.description}
                  </p>
                </button>
              );
            })}
          </div>
        )}

        {/* Step 3: Configure Installments */}
        {step === 3 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-medium text-slate-600">Entry Mode:</span>
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() => handleEntryModeChange('PERCENTAGE')}
                    className={cn(
                      'rounded-md px-2.5 py-1 text-[11px] font-semibold',
                      entryMode === 'PERCENTAGE'
                        ? 'bg-[#635BDB] text-white'
                        : 'text-slate-600'
                    )}
                  >
                    Percentage (%)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEntryModeChange('AMOUNT')}
                    className={cn(
                      'rounded-md px-2.5 py-1 text-[11px] font-semibold',
                      entryMode === 'AMOUNT'
                        ? 'bg-[#635BDB] text-white'
                        : 'text-slate-600'
                    )}
                  >
                    Fixed Amount
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={addCustomRow}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#5249C9] hover:bg-indigo-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Installment
              </button>
            </div>

            <div className="max-h-[300px] space-y-2.5 overflow-y-auto pr-1">
              {rows.map((row, idx) => (
                <div
                  key={row.sequenceNumber}
                  className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[#5249C9]">
                      Installment #{row.sequenceNumber}
                    </span>
                    {rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeRow(row.sequenceNumber)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 hover:underline"
                      >
                        <Trash2 className="h-3 w-3" />
                        Remove
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                    <div className="sm:col-span-5">
                      <label className="block text-[10.5px] font-medium text-slate-600">
                        Installment Name
                      </label>
                      <input
                        type="text"
                        value={row.name}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, name: e.target.value } : r
                            )
                          )
                        }
                        className="mt-0.5 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-[#635BDB] focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-[10.5px] font-medium text-slate-600">
                        {entryMode === 'PERCENTAGE'
                          ? 'Percentage (%)'
                          : `Amount (${currency})`}
                      </label>
                      {entryMode === 'PERCENTAGE' ? (
                        <input
                          type="text"
                          inputMode="decimal"
                          value={row.percentage}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? { ...r, percentage: e.target.value }
                                  : r
                              )
                            )
                          }
                          className="mt-0.5 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-[#635BDB] focus:outline-none"
                        />
                      ) : (
                        <input
                          type="text"
                          inputMode="decimal"
                          value={row.amount}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, amount: e.target.value } : r
                              )
                            )
                          }
                          className="mt-0.5 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-[#635BDB] focus:outline-none"
                        />
                      )}
                    </div>

                    <div className="sm:col-span-4">
                      <label className="block text-[10.5px] font-medium text-slate-600">
                        Due Date
                      </label>
                      <input
                        type="date"
                        value={row.dueDate}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, dueDate: e.target.value } : r
                            )
                          )
                        }
                        className="mt-0.5 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-[#635BDB] focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-5">
                      <label className="block text-[10.5px] font-medium text-slate-600">
                        Related Work Milestone (Optional)
                      </label>
                      <input
                        type="text"
                        value={row.milestoneReference}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((r, i) =>
                              i === idx
                                ? { ...r, milestoneReference: e.target.value }
                                : r
                            )
                          )
                        }
                        placeholder="e.g., Phase 1 UAT Sign-off"
                        className="mt-0.5 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-[#635BDB] focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-7">
                      <label className="block text-[10.5px] font-medium text-slate-600">
                        Internal Description (Optional)
                      </label>
                      <input
                        type="text"
                        value={row.description}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((r, i) =>
                              i === idx
                                ? { ...r, description: e.target.value }
                                : r
                            )
                          )
                        }
                        placeholder="Billing note or deliverable condition"
                        className="mt-0.5 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-[#635BDB] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Live Calculation Validation Banner */}
            <div
              className={cn(
                'flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs',
                livePlanPreview.valid
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-rose-200 bg-rose-50 text-rose-700'
              )}
            >
              <span className="flex items-center gap-1.5 font-medium">
                {livePlanPreview.valid ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    Exact match: Scheduled total equals agreed deal value (
                    {formatCurrencyPaise(
                      livePlanPreview.dealPaise,
                      currency,
                      currencyFormat
                    )}
                    )
                  </>
                ) : (
                  <>
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    {livePlanPreview.error}
                  </>
                )}
              </span>
            </div>
          </div>
        )}

        {/* Step 4: Review */}
        {step === 4 && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-4">
              <div>
                <p className="text-[10.5px] text-slate-400">Client</p>
                <p className="font-semibold text-slate-900">
                  {selectedClient?.name || '—'}
                </p>
              </div>
              <div>
                <p className="text-[10.5px] text-slate-400">Service</p>
                <p className="font-semibold text-slate-900">{serviceName}</p>
              </div>
              <div>
                <p className="text-[10.5px] text-slate-400">Agreed Deal Value</p>
                <p className="font-bold text-[#5249C9]">
                  {livePlanPreview.valid
                    ? formatCurrencyPaise(
                        livePlanPreview.dealPaise,
                        currency,
                        currencyFormat
                      )
                    : totalAmount}
                </p>
              </div>
              <div>
                <p className="text-[10.5px] text-slate-400">First Payment Due</p>
                <p className="font-semibold text-slate-900">
                  {livePlanPreview.valid
                    ? [...livePlanPreview.items]
                        .map((i) => i.dueDate)
                        .sort()[0] ?? '—'
                    : '—'}
                </p>
              </div>
            </div>

            {livePlanPreview.valid && (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[10.5px] font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">Installment</th>
                      <th className="px-3 py-2">Due Date</th>
                      <th className="px-3 py-2 text-right">Share</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {livePlanPreview.items.map((item) => (
                      <tr key={item.sequenceNumber}>
                        <td className="px-3 py-2 font-mono text-slate-500">
                          {item.sequenceNumber}
                        </td>
                        <td className="px-3 py-2">
                          <p className="font-semibold text-slate-900">
                            {item.name}
                          </p>
                          {item.milestoneReference && (
                            <p className="text-[10.5px] text-slate-500">
                              Milestone: {item.milestoneReference}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-700">
                          {item.dueDate}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-600">
                          {(item.percentageBps / 100).toFixed(2)}%
                        </td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900">
                          {formatCurrencyPaise(
                            item.amountPaise,
                            currency,
                            currencyFormat
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Step 5: Save */}
        {step === 5 && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 space-y-2">
              <p className="font-semibold text-slate-900">
                Ready to save schedule for {selectedClient?.name}
              </p>
              <p>
                • <strong>Save as Draft</strong> stores all installments in PostgreSQL
                for internal review before payments can be recorded.
              </p>
              <p>
                • <strong>Save &amp; Activate</strong> activates the schedule immediately so
                manual receipts can be logged against due installments. Razorpay links are
                not generated in Phase 2.
              </p>
            </div>
          </div>
        )}

        {/* Modal Footer */}
        <div className="flex items-center justify-between border-t border-slate-100 pt-3">
          <div>
            {step > 1 && (
              <button
                type="button"
                onClick={() => setStep((s) => (s - 1) as 1 | 2 | 3 | 4 | 5)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Back
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>

            {step < 5 ? (
              <button
                type="button"
                disabled={
                  (step === 1 && !canMoveFromStep1) ||
                  (step === 3 && !livePlanPreview.valid) ||
                  (step === 4 && !livePlanPreview.valid)
                }
                onClick={() => setStep((s) => (s + 1) as 1 | 2 | 3 | 4 | 5)}
                className="inline-flex items-center gap-1 rounded-lg bg-[#635BDB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-50"
              >
                Continue
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={submitting || !livePlanPreview.valid}
                  onClick={() => handleSave('DRAFT')}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Save as Draft
                </button>
                <button
                  type="button"
                  disabled={submitting || !livePlanPreview.valid}
                  onClick={() => handleSave('ACTIVE')}
                  className="rounded-lg bg-[#635BDB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : 'Save & Activate Schedule'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
