'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  FilePlus2,
  FileText,
  FolderLock,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { cn } from '@/lib/utils';
import {
  createContractDraftAction,
  getContractDetailAction,
  listContractsAction,
  updateContractDraftAction,
} from '../../actions/contracts.actions';
import {
  resolveContractMismatchAction,
  runContractWorkflowAction,
} from '../../actions/contract-approval.actions';
import {
  generateContractPdfVersionAction,
  saveContractTemplateAction,
} from '../../actions/contract-template.actions';
import { STARTER_CONTRACT_TEMPLATE_TEXT } from '../../constants/navigation';
import type {
  ContractStatus,
  ContractType,
  ContractsListResponseDTO,
  FinanceContractDetailDTO,
} from '../../types';

function statusBadgeClass(status: ContractStatus) {
  switch (status) {
    case 'ACTIVE':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    case 'APPROVED':
      return 'border-sky-200 bg-sky-50 text-sky-700';
    case 'PENDING_REVIEW':
      return 'border-amber-200 bg-amber-50 text-amber-800';
    case 'TERMINATED':
      return 'border-rose-200 bg-rose-50 text-rose-700';
    case 'EXPIRED':
    case 'ARCHIVED':
      return 'border-slate-200 bg-slate-100 text-slate-600';
    case 'DRAFT':
    default:
      return 'border-indigo-200 bg-indigo-50 text-[#5249C9]';
  }
}

export function ContractsClient({
  initialData,
}: {
  initialData: ContractsListResponseDTO;
}) {
  const [data, setData] = useState<ContractsListResponseDTO>(initialData);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [clientFilter, setClientFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  // Create Contract Modal State
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [contractType, setContractType] =
    useState<ContractType>('SERVICE_AGREEMENT');
  const [clientId, setClientId] = useState(initialData.clients[0]?.id ?? '');
  const [projectId, setProjectId] = useState('');
  const [paymentScheduleId, setPaymentScheduleId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [contractValue, setContractValue] = useState('100000.00');
  const [currency, setCurrency] = useState<'INR' | 'USD' | 'EUR' | 'GBP' | 'AED'>(
    'INR'
  );
  const [effectiveDate, setEffectiveDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [description, setDescription] = useState('');
  const [termsText, setTermsText] = useState('');
  const [saving, setSaving] = useState(false);

  // Template Modal State
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplType, setTplType] = useState<ContractType>('SERVICE_AGREEMENT');
  const [tplDescription, setTplDescription] = useState('');
  const [tplBody, setTplBody] = useState(STARTER_CONTRACT_TEMPLATE_TEXT);

  // Contract Detail Modal State
  const [detail, setDetail] = useState<FinanceContractDetailDTO | null>(null);
  const [workflowReason, setWorkflowReason] = useState('');
  const [mismatchNotes, setMismatchNotes] = useState('');
  const [editTermsMode, setEditTermsMode] = useState(false);
  const [editTermsDraft, setEditTermsDraft] = useState('');
  const [editValueDraft, setEditValueDraft] = useState('');
  const [editScheduleDraft, setEditScheduleDraft] = useState('');

  const reload = async (nextPage = page) => {
    setLoading(true);
    const res = await listContractsAction({
      workspaceId: data.context.workspaceId,
      search,
      status: statusFilter,
      clientId: clientFilter,
      page: nextPage,
      pageSize: 12,
    });
    if (res.ok) {
      setData(res.data);
      setPage(res.data.page);
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
    setLoading(false);
  };

  const openContractDetail = async (contractId: string) => {
    setFeedback(null);
    const res = await getContractDetailAction({
      workspaceId: data.context.workspaceId,
      contractId,
    });
    if (res.ok) {
      setDetail(res.data);
      setEditTermsDraft(res.data.termsText);
      setEditValueDraft(res.data.contractValue);
      setEditScheduleDraft(res.data.paymentScheduleId ?? '');
      setEditTermsMode(false);
      setWorkflowReason('');
      setMismatchNotes('');
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const handleCreateContract = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await createContractDraftAction({
      workspaceId: data.context.workspaceId,
      title,
      contractType,
      clientId,
      projectId: projectId || null,
      paymentScheduleId: paymentScheduleId || null,
      templateId: templateId || null,
      contractValue,
      currency,
      effectiveDate: effectiveDate || null,
      expiryDate: expiryDate || null,
      description,
      termsText,
    });
    setSaving(false);
    if (res.ok) {
      setCreateOpen(false);
      setTitle('');
      setDescription('');
      setTermsText('');
      setFeedback({
        type: 'success',
        text: `Contract draft ${res.data.contractReference} created cleanly.`,
      });
      await reload(1);
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await saveContractTemplateAction({
      workspaceId: data.context.workspaceId,
      name: tplName,
      contractType: tplType,
      description: tplDescription,
      bodyTemplate: tplBody,
      isActive: true,
    });
    setSaving(false);
    if (res.ok) {
      setTemplateModalOpen(false);
      setTplName('');
      setTplDescription('');
      setFeedback({
        type: 'success',
        text: `Saved contract template "${res.data.name}".`,
      });
      await reload();
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const handleWorkflow = async (
    action: 'SUBMIT' | 'APPROVE' | 'REJECT' | 'ACTIVATE' | 'TERMINATE' | 'ARCHIVE'
  ) => {
    if (!detail) return;
    setSaving(true);
    setFeedback(null);
    const res = await runContractWorkflowAction({
      workspaceId: data.context.workspaceId,
      contractId: detail.id,
      action,
      reason: workflowReason,
    });
    setSaving(false);
    if (res.ok) {
      setFeedback({
        type: 'success',
        text: `Contract transitioned from ${res.data.previousStatus} to ${res.data.newStatus}.`,
      });
      await Promise.all([openContractDetail(detail.id), reload()]);
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const handleGeneratePdfVersion = async () => {
    if (!detail) return;
    setSaving(true);
    setFeedback(null);
    const res = await generateContractPdfVersionAction({
      workspaceId: data.context.workspaceId,
      contractId: detail.id,
      changeSummary: `Generated snapshot (${detail.status})`,
    });
    setSaving(false);
    if (res.ok) {
      setFeedback({
        type: 'success',
        text: `Version v${res.data.versionNumber} generated. ${res.data.notice}`,
      });
      await Promise.all([openContractDetail(detail.id), reload()]);
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const handleSaveContractUpdates = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSaving(true);
    setFeedback(null);
    const res = await updateContractDraftAction({
      workspaceId: data.context.workspaceId,
      contractId: detail.id,
      title: detail.title,
      contractType: detail.contractType,
      projectId: detail.projectId,
      paymentScheduleId: editScheduleDraft || null,
      contractValue: editValueDraft,
      currency: detail.currency as 'INR' | 'USD' | 'EUR' | 'GBP' | 'AED',
      effectiveDate: detail.effectiveDate,
      expiryDate: detail.expiryDate,
      description: detail.description,
      termsText: editTermsDraft,
      changeSummary: 'Edited commercial value, linked schedule, or draft clauses',
    });
    setSaving(false);
    if (res.ok) {
      setFeedback({ type: 'success', text: 'Contract updated with new version snapshot.' });
      await Promise.all([openContractDetail(detail.id), reload()]);
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const handleResolveMismatch = async () => {
    if (!detail) return;
    setSaving(true);
    setFeedback(null);
    const res = await resolveContractMismatchAction({
      workspaceId: data.context.workspaceId,
      contractId: detail.id,
      resolutionNotes: mismatchNotes,
    });
    setSaving(false);
    if (res.ok) {
      setFeedback({ type: 'success', text: res.data.message });
      await Promise.all([openContractDetail(detail.id), reload()]);
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const totalPages = Math.max(1, Math.ceil(data.totalCount / data.pageSize));
  const filteredSchedulesForClient = data.schedules.filter(
    (s) => !clientId || s.clientId === clientId
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Contract Management & Document Vault"
        subtitle="Manage client agreements, editable templates, approval separation of duties, private Drive PDF archiving, and payment schedule consistency."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => reload()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
              Refresh
            </button>
            {data.context.canCreateContracts && (
              <>
                <button
                  type="button"
                  onClick={() => setTemplateModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <FilePlus2 className="h-3.5 w-3.5 text-[#635BDB]" />
                  New Template ({data.templates.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5249C9]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Contract Draft
                </button>
              </>
            )}
          </div>
        }
      />

      {/* Private Drive Storage Banner */}
      <div
        className={cn(
          'flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs',
          data.storageStatus.configured
            ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
            : 'border-amber-200 bg-amber-50/70 text-amber-900'
        )}
      >
        <FolderLock className="h-4 w-4 shrink-0 mt-0.5" />
        <div>
          <strong>Private Document Storage ({data.storageStatus.label}):</strong>{' '}
          {data.storageStatus.notice}{' '}
          {!data.storageStatus.configured &&
            'On-demand PDF download still works for Finance review without storing copies outside private storage.'}
        </div>
      </div>

      {feedback && (
        <div
          className={cn(
            'rounded-xl border px-4 py-3 text-xs font-medium',
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          )}
        >
          {feedback.text}
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Drafts
          </p>
          <p className="mt-1 text-xl font-bold text-[#5249C9] tabular-nums">
            {data.summary.draftCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Pending Review
          </p>
          <p className="mt-1 text-xl font-bold text-amber-700 tabular-nums">
            {data.summary.pendingReviewCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Active Contracts
          </p>
          <p className="mt-1 text-xl font-bold text-emerald-700 tabular-nums">
            {data.summary.activeCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Active Contract Value
          </p>
          <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
            {data.summary.activeValueDisplay}
          </p>
        </div>
        <div className="rounded-xl border border-rose-200/80 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-600">
            Schedule Mismatches
          </p>
          <p className="mt-1 text-xl font-bold text-rose-700 tabular-nums">
            {data.summary.mismatchCount}
          </p>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-4 text-xs">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search contract ref, title, client, project, schedule..."
            className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-200 px-2.5 py-2"
        >
          <option value="ALL">All Statuses</option>
          <option value="DRAFT">Draft</option>
          <option value="PENDING_REVIEW">Pending Review</option>
          <option value="APPROVED">Approved</option>
          <option value="ACTIVE">Active</option>
          <option value="EXPIRED">Expired</option>
          <option value="TERMINATED">Terminated</option>
          <option value="ARCHIVED">Archived</option>
        </select>
        <select
          value={clientFilter}
          onChange={(e) => setClientFilter(e.target.value)}
          className="rounded-lg border border-slate-200 px-2.5 py-2"
        >
          <option value="ALL">All Clients</option>
          {data.clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => reload(1)}
          className="rounded-lg bg-slate-900 px-3.5 py-2 font-semibold text-white"
        >
          Filter
        </button>
      </div>

      {/* Contracts Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {data.items.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <FileText className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-700">
              No contracts recorded yet
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Create a contract draft linked to a Drive client, project, and optional payment schedule.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Contract &amp; Client</th>
                  <th className="px-4 py-3">Value &amp; Consistency</th>
                  <th className="px-4 py-3">Effective Window</th>
                  <th className="px-4 py-3">Status &amp; Version</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {data.items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3.5 align-top">
                      <p className="font-mono text-[11px] font-semibold text-[#5249C9]">
                        {item.contractReference} • {item.contractType.replace(/_/g, ' ')}
                      </p>
                      <p className="mt-0.5 font-semibold text-slate-900">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {item.clientName}
                        {item.projectName ? ` • Project: ${item.projectName}` : ''}
                      </p>
                    </td>

                    <td className="px-4 py-3.5 align-top tabular-nums">
                      <p className="font-bold text-slate-900">
                        {item.contractValueDisplay}
                      </p>
                      {item.scheduleReference ? (
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          Schedule {item.scheduleReference}:{' '}
                          <strong>{item.scheduledDealValueDisplay}</strong>
                        </p>
                      ) : (
                        <p className="mt-0.5 text-[10px] text-slate-400">
                          No schedule linked
                        </p>
                      )}
                      {item.hasScheduleMismatch && !item.mismatchResolved && (
                        <span className="mt-1 inline-flex items-center gap-1 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                          <AlertTriangle className="h-3 w-3" />
                          Mismatch Warning
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3.5 align-top text-[11px] text-slate-600">
                      <p>From: {item.effectiveDate || 'Not set'}</p>
                      <p>To: {item.expiryDate || 'Not set'}</p>
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      <span
                        className={cn(
                          'inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-semibold',
                          statusBadgeClass(item.status)
                        )}
                      >
                        {item.status.replace(/_/g, ' ')}
                      </span>
                      <p className="mt-1 text-[10px] text-slate-500">
                        v{item.currentVersionNumber} • By {item.createdByName}
                      </p>
                    </td>

                    <td className="px-4 py-3.5 align-top text-right space-x-1.5">
                      <button
                        type="button"
                        onClick={() => openContractDetail(item.id)}
                        className="rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                      >
                        Inspect / Manage
                      </button>
                      {data.context.canDownloadContracts && (
                        <a
                          href={`/api/finance/contracts/${encodeURIComponent(item.id)}/document`}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Download className="h-3 w-3" /> PDF
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs">
            <span>
              Page {data.page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => reload(data.page - 1)}
                className="rounded border px-2.5 py-1 disabled:opacity-50"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={data.page >= totalPages}
                onClick={() => reload(data.page + 1)}
                className="rounded border px-2.5 py-1 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Create Contract Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/40 p-4 backdrop-blur-[1px]">
          <form
            onSubmit={handleCreateContract}
            className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Create Contract Draft
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Contract Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Master Service Agreement 2026"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Contract Type
                </label>
                <select
                  value={contractType}
                  onChange={(e) => setContractType(e.target.value as ContractType)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                >
                  <option value="SERVICE_AGREEMENT">Service Agreement</option>
                  <option value="RETAINER">Retainer</option>
                  <option value="FIXED_MILESTONE">Fixed Milestone</option>
                  <option value="MSA">Master Services Agreement</option>
                  <option value="SOW">Statement of Work</option>
                  <option value="NDA">NDA</option>
                  <option value="CUSTOM">Custom</option>
                </select>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Client
                </label>
                <select
                  required
                  value={clientId}
                  onChange={(e) => {
                    setClientId(e.target.value);
                    setPaymentScheduleId('');
                  }}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                >
                  {data.clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Project (optional)
                </label>
                <select
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                >
                  <option value="">None</option>
                  {data.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Payment Schedule (optional)
                </label>
                <select
                  value={paymentScheduleId}
                  onChange={(e) => setPaymentScheduleId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                >
                  <option value="">Unlinked</option>
                  {filteredSchedulesForClient.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.scheduleReference} ({s.totalAmountDisplay})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-4">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Contract Value
                </label>
                <input
                  type="text"
                  required
                  value={contractValue}
                  onChange={(e) => setContractValue(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Currency
                </label>
                <select
                  value={currency}
                  onChange={(e) =>
                    setCurrency(
                      e.target.value as 'INR' | 'USD' | 'EUR' | 'GBP' | 'AED'
                    )
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                >
                  <option value="INR">INR</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                  <option value="AED">AED</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Effective Date
                </label>
                <input
                  type="date"
                  value={effectiveDate}
                  onChange={(e) => setEffectiveDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Expiry Date
                </label>
                <input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Starter Template (optional — blank terms auto-populate with placeholders)
              </label>
              <select
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              >
                <option value="">Built-in Workspace Editable Draft Template</option>
                {data.templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Editable Draft Terms (leave blank to auto-render from template)
              </label>
              <textarea
                rows={5}
                value={termsText}
                onChange={(e) => setTermsText(e.target.value)}
                placeholder="Custom commercial clauses, scope, and deliverables..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-[11px]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[#635BDB] px-4 py-2 font-semibold text-white disabled:opacity-50"
              >
                {saving ? 'Creating...' : 'Create Draft'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Template Modal */}
      {templateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
          <form
            onSubmit={handleSaveTemplate}
            className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Save Reusable Contract Template
              </h3>
              <button
                type="button"
                onClick={() => setTemplateModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
                placeholder="Template name"
                className="rounded-lg border border-slate-200 px-3 py-2"
              />
              <select
                value={tplType}
                onChange={(e) => setTplType(e.target.value as ContractType)}
                className="rounded-lg border border-slate-200 px-3 py-2"
              >
                <option value="SERVICE_AGREEMENT">Service Agreement</option>
                <option value="RETAINER">Retainer</option>
                <option value="MSA">MSA</option>
                <option value="SOW">SOW</option>
              </select>
            </div>

            <input
              type="text"
              value={tplDescription}
              onChange={(e) => setTplDescription(e.target.value)}
              placeholder="Short internal description"
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Template Body (Placeholders: {`{{clientName}} {{companyName}} {{projectName}} {{contractValue}} {{effectiveDate}} {{expiryDate}} {{scheduleReference}} {{paymentTerms}}`})
              </label>
              <textarea
                required
                rows={8}
                value={tplBody}
                onChange={(e) => setTplBody(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-[11px]"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTemplateModalOpen(false)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[#635BDB] px-4 py-2 font-semibold text-white"
              >
                Save Template
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Contract Detail & Workflow Modal */}
      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/45 p-4 backdrop-blur-[1px]">
          <div className="my-8 w-full max-w-4xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-5 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-[#5249C9]">
                    {detail.contractReference}
                  </span>
                  <span
                    className={cn(
                      'rounded-full border px-2.5 py-0.5 text-[10px] font-semibold',
                      statusBadgeClass(detail.status)
                    )}
                  >
                    {detail.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <h3 className="mt-1 text-lg font-bold text-slate-900">
                  {detail.title}
                </h3>
                <p className="text-slate-500">
                  Client: <strong>{detail.clientName}</strong> • Value:{' '}
                  <strong>{detail.contractValueDisplay}</strong> • Created by{' '}
                  {detail.createdByName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Schedule Consistency & Milestones Section */}
            <div
              className={cn(
                'rounded-xl border p-4 space-y-2',
                detail.hasScheduleMismatch && !detail.mismatchResolved
                  ? 'border-rose-200 bg-rose-50/70'
                  : 'border-slate-200 bg-slate-50/70'
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-slate-900">
                  Schedule &amp; Milestone Consistency Check
                </p>
                {detail.scheduleReference && (
                  <Link
                    href={`/finance/schedules?scheduleId=${encodeURIComponent(detail.paymentScheduleId ?? '')}`}
                    className="font-semibold text-[#635BDB] hover:underline"
                  >
                    View {detail.scheduleReference}
                  </Link>
                )}
              </div>
              <p className="text-slate-700">
                Contract Value: <strong>{detail.contractValueDisplay}</strong> vs
                Linked Schedule:{' '}
                <strong>{detail.scheduledDealValueDisplay ?? 'None linked'}</strong>
              </p>
              {detail.hasScheduleMismatch && (
                <div className="space-y-2 pt-1">
                  <p className="font-semibold text-rose-700">
                    {detail.mismatchDetail}
                  </p>
                  {detail.mismatchResolved ? (
                    <p className="text-emerald-700 font-medium">
                      Resolved in audit trail: {detail.mismatchResolutionNotes}
                    </p>
                  ) : (
                    data.context.canUpdateContracts && (
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          value={mismatchNotes}
                          onChange={(e) => setMismatchNotes(e.target.value)}
                          placeholder="Reason / approval note reconciling contract vs schedule value..."
                          className="flex-1 rounded-lg border border-rose-200 bg-white px-3 py-1.5"
                        />
                        <button
                          type="button"
                          disabled={saving || mismatchNotes.trim().length < 5}
                          onClick={handleResolveMismatch}
                          className="rounded-lg bg-rose-700 px-3 py-1.5 font-semibold text-white disabled:opacity-50"
                        >
                          Resolve Mismatch
                        </button>
                      </div>
                    )
                  )}
                </div>
              )}

              {detail.linkedMilestones.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {detail.linkedMilestones.map((m) => (
                    <span
                      key={m.id}
                      className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10.5px] font-medium text-slate-700"
                    >
                      {m.milestoneReference}: {m.name} ({m.releaseState})
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Workflow Controls */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-slate-900">
                  Approval &amp; Document Controls
                </p>
                <div className="flex flex-wrap gap-2">
                  {data.context.canUpdateContracts &&
                    detail.status !== 'TERMINATED' &&
                    detail.status !== 'ARCHIVED' && (
                      <button
                        type="button"
                        onClick={handleGeneratePdfVersion}
                        disabled={saving}
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 font-semibold text-[#5249C9]"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        Snapshot PDF (v{detail.currentVersionNumber + 1})
                      </button>
                    )}
                  {data.context.canDownloadContracts && (
                    <a
                      href={`/api/finance/contracts/${encodeURIComponent(detail.id)}/document`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" /> Download Latest PDF
                    </a>
                  )}
                </div>
              </div>

              {detail.status === 'PENDING_REVIEW' &&
                detail.createdById === data.context.userId && (
                  <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    Separation of duties: Because you authored this contract, another authorized Finance Admin must approve or reject it.
                  </div>
                )}

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={workflowReason}
                  onChange={(e) => setWorkflowReason(e.target.value)}
                  placeholder="Optional approval note, or mandatory reason (>=5 chars) for Reject / Terminate..."
                  className="min-w-[240px] flex-1 rounded-lg border border-slate-200 px-3 py-1.5"
                />

                {detail.status === 'DRAFT' && data.context.canSubmitContracts && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleWorkflow('SUBMIT')}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#635BDB] px-3 py-1.5 font-semibold text-white"
                  >
                    <Send className="h-3.5 w-3.5" /> Submit for Review
                  </button>
                )}
                {detail.status === 'PENDING_REVIEW' &&
                  data.context.canApproveContracts && (
                    <button
                      type="button"
                      disabled={saving || !detail.canCurrentUserApprove}
                      onClick={() => handleWorkflow('APPROVE')}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white disabled:opacity-45"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                    </button>
                  )}
                {detail.status === 'PENDING_REVIEW' &&
                  data.context.canRejectContracts && (
                    <button
                      type="button"
                      disabled={saving || detail.createdById === data.context.userId}
                      onClick={() => handleWorkflow('REJECT')}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white disabled:opacity-45"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  )}
                {detail.status === 'APPROVED' &&
                  data.context.canActivateContracts && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleWorkflow('ACTIVATE')}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white"
                    >
                      Activate Contract
                    </button>
                  )}
                {(detail.status === 'ACTIVE' || detail.status === 'APPROVED') &&
                  data.context.canTerminateContracts && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleWorkflow('TERMINATE')}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 font-semibold text-rose-700"
                    >
                      Terminate
                    </button>
                  )}
                {detail.status !== 'ACTIVE' &&
                  detail.status !== 'ARCHIVED' &&
                  data.context.canArchiveContracts && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleWorkflow('ARCHIVE')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-600"
                    >
                      <Archive className="h-3.5 w-3.5" /> Archive
                    </button>
                  )}
              </div>
            </div>

            {/* Editable Draft Terms & Linked Schedule */}
            {data.context.canUpdateContracts &&
              detail.status !== 'TERMINATED' &&
              detail.status !== 'ARCHIVED' && (
                <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">
                      Terms &amp; Schedule Link Editor
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditTermsMode((v) => !v)}
                      className="font-semibold text-[#635BDB] hover:underline"
                    >
                      {editTermsMode ? 'Close Editor' : 'Edit Terms / Value / Schedule'}
                    </button>
                  </div>

                  {editTermsMode ? (
                    <form onSubmit={handleSaveContractUpdates} className="space-y-3">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">
                            Contract Value ({detail.currency})
                          </label>
                          <input
                            type="text"
                            value={editValueDraft}
                            onChange={(e) => setEditValueDraft(e.target.value)}
                            className="w-full rounded-lg border border-slate-200 px-3 py-1.5"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">
                            Linked Payment Schedule
                          </label>
                          <select
                            value={editScheduleDraft}
                            onChange={(e) => setEditScheduleDraft(e.target.value)}
                            className="w-full rounded-lg border border-slate-200 px-3 py-1.5"
                          >
                            <option value="">Unlinked</option>
                            {data.schedules
                              .filter((s) => s.clientId === detail.clientId)
                              .map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.scheduleReference} ({s.totalAmountDisplay})
                                </option>
                              ))}
                          </select>
                        </div>
                      </div>
                      <textarea
                        rows={6}
                        value={editTermsDraft}
                        onChange={(e) => setEditTermsDraft(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-[11px]"
                      />
                      <button
                        type="submit"
                        disabled={saving}
                        className="rounded-lg bg-[#635BDB] px-4 py-1.5 font-semibold text-white"
                      >
                        Save New Version Snapshot
                      </button>
                    </form>
                  ) : (
                    <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-mono text-[11px] text-slate-700">
                      {detail.termsText}
                    </pre>
                  )}
                </div>
              )}

            {/* Version History & Immutable Approval Log */}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-4">
                <h4 className="font-semibold text-slate-900 mb-2">
                  Document Version History ({detail.versions.length})
                </h4>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {detail.versions.map((v) => (
                    <div
                      key={v.id}
                      className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-[11px]"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">
                          v{v.versionNumber} • {v.contractValueDisplay}{' '}
                          {v.isApprovedSnapshot && '(Approved)'}
                        </p>
                        <p className="text-slate-500">
                          {v.changeSummary} • {v.storageProvider}
                        </p>
                      </div>
                      {data.context.canDownloadContracts && (
                        <a
                          href={`/api/finance/contracts/${encodeURIComponent(detail.id)}/document?version=${v.versionNumber}`}
                          className="font-semibold text-[#635BDB] hover:underline"
                        >
                          PDF
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-4">
                <h4 className="font-semibold text-slate-900 mb-2">
                  Immutable Status &amp; Approval Audit ({detail.history.length})
                </h4>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {detail.history.map((h) => (
                    <div
                      key={h.id}
                      className="rounded-lg bg-slate-50 px-3 py-2 text-[11px]"
                    >
                      <p className="font-semibold text-slate-900">
                        {h.actionType}: {h.previousStatus} → {h.newStatus}
                      </p>
                      {h.reason && <p className="text-slate-600">{h.reason}</p>}
                      <p className="text-[10px] text-slate-400">
                        {h.actorName} • {h.createdAt.slice(0, 16).replace('T', ' ')}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
