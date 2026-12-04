'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Mail,
  MessageSquare,
  Save,
  ShieldAlert,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { cn } from '@/lib/utils';
import {
  loadReminderSettingsAction,
  updateClientCommunicationPrefAction,
  updateReminderSettingsAction,
} from '../../actions/reminder-settings.actions';
import type {
  ClientCommunicationPreferenceDTO,
  CollectionChannelType,
  ContactValidationStatus,
  ReminderChannelPreference,
  ReminderSettingsPageResponseDTO,
  WhatsAppApprovalStatus,
} from '../../types';
import { CollectionsSubnav } from './CollectionsSubnav';

export function ReminderSettingsClient({
  initialData,
}: {
  initialData: ReminderSettingsPageResponseDTO;
}) {
  const [data, setData] = useState<ReminderSettingsPageResponseDTO>(initialData);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const [isEnabled, setIsEnabled] = useState(initialData.settings.isEnabled);
  const [timezone, setTimezone] = useState(initialData.settings.timezone);
  const [quietHoursEnabled, setQuietHoursEnabled] = useState(
    initialData.settings.quietHoursEnabled
  );
  const [quietHoursStart, setQuietHoursStart] = useState(
    initialData.settings.quietHoursStart
  );
  const [quietHoursEnd, setQuietHoursEnd] = useState(
    initialData.settings.quietHoursEnd
  );
  const [defaultChannels, setDefaultChannels] = useState<CollectionChannelType[]>(
    initialData.settings.defaultChannels
  );
  const [maxAttemptsPerJob, setMaxAttemptsPerJob] = useState(
    initialData.settings.maxAttemptsPerJob
  );
  const [retryIntervalMinutes, setRetryIntervalMinutes] = useState(
    initialData.settings.retryIntervalMinutes
  );
  const [attachPaymentLink, setAttachPaymentLink] = useState(
    initialData.settings.attachPaymentLink
  );
  const [waTemplateName, setWaTemplateName] = useState(
    initialData.settings.defaultWhatsappTemplateName
  );
  const [waApprovalStatus, setWaApprovalStatus] = useState<WhatsAppApprovalStatus>(
    initialData.settings.whatsappTemplateApprovalStatus
  );
  const [supportEmail, setSupportEmail] = useState(
    initialData.settings.financeSupportEmail
  );
  const [supportPhone, setSupportPhone] = useState(
    initialData.settings.financeSupportPhone
  );
  const [schedulerBatchSize, setSchedulerBatchSize] = useState(
    initialData.settings.schedulerBatchSize
  );

  const canConfigure = data.context.canConfigureReminders;
  const canManageClients = data.context.canManageCollections;

  const reload = async () => {
    const res = await loadReminderSettingsAction(data.context.workspaceId);
    if (res.ok) {
      setData(res.data);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setFeedback(null);
    const res = await updateReminderSettingsAction({
      workspaceId: data.context.workspaceId,
      isEnabled,
      timezone,
      quietHoursEnabled,
      quietHoursStart,
      quietHoursEnd,
      defaultChannels,
      maxAttemptsPerJob,
      retryIntervalMinutes,
      attachPaymentLink,
      defaultWhatsappTemplateName: waTemplateName,
      defaultWhatsappTemplateLanguage:
        data.settings.defaultWhatsappTemplateLanguage || 'en',
      whatsappTemplateApprovalStatus: waApprovalStatus,
      financeSupportEmail: supportEmail,
      financeSupportPhone: supportPhone,
      schedulerBatchSize,
    });
    setSavingSettings(false);
    if (res.ok) {
      setFeedback({
        type: 'success',
        text: 'Workspace reminder settings saved.',
      });
      await reload();
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const handleUpdateClientPref = async (
    client: ClientCommunicationPreferenceDTO,
    patch: Partial<{
      whatsappEnabled: boolean;
      emailEnabled: boolean;
      preferredChannel: ReminderChannelPreference;
      contactValidationStatus: ContactValidationStatus;
      optedOut: boolean;
      optOutReason: string;
    }>
  ) => {
    setFeedback(null);
    const res = await updateClientCommunicationPrefAction({
      workspaceId: data.context.workspaceId,
      clientId: client.clientId,
      whatsappEnabled: patch.whatsappEnabled ?? client.whatsappEnabled,
      emailEnabled: patch.emailEnabled ?? client.emailEnabled,
      preferredChannel: patch.preferredChannel ?? client.preferredChannel,
      contactValidationStatus:
        patch.contactValidationStatus ?? client.contactValidationStatus,
      optedOut: patch.optedOut ?? client.optedOut,
      optOutReason: patch.optOutReason ?? client.optOutReason,
      communicationRestrictionReason: client.communicationRestrictionReason,
    });
    if (res.ok) {
      setFeedback({
        type: 'success',
        text: `Updated communication preferences for ${client.clientName}.`,
      });
      await reload();
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const toggleDefaultChannel = (ch: CollectionChannelType) => {
    setDefaultChannels((prev) =>
      prev.includes(ch) ? prev.filter((item) => item !== ch) : [...prev, ch]
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reminder Settings & Client Preferences"
        subtitle="Configure quiet hours, retries, Meta template approvals, and per-client opt-out / channel rules."
      />

      <CollectionsSubnav />

      {/* Server Provider Diagnostics */}
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
              <MessageSquare className="h-4 w-4 text-emerald-600" />
              WhatsApp Business Cloud API
            </span>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
              {data.whatsappStatus.status}
            </span>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            {data.whatsappStatus.message}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
              <Mail className="h-4 w-4 text-indigo-600" />
              Transactional Email Provider
            </span>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
              {data.emailStatus.status}
            </span>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            {data.emailStatus.message}
          </p>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-xs text-slate-700">
        <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[#5249C9]" />
        <span>{data.cronConfiguredHint}</span>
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

      {/* Workspace Settings Form */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-xl border border-slate-200 bg-white p-5 space-y-5"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Workspace Scheduling &amp; Retry Policy
          </h2>
          {!canConfigure && (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
              <ShieldAlert className="h-3.5 w-3.5" /> Read-only access
            </span>
          )}
        </div>

        <div className="grid gap-4 md:grid-cols-3 text-xs">
          <label className="flex items-center gap-2 font-medium text-slate-800">
            <input
              type="checkbox"
              disabled={!canConfigure}
              checked={isEnabled}
              onChange={(e) => setIsEnabled(e.target.checked)}
            />
            Enable automated background reminder scheduling
          </label>

          <label className="flex items-center gap-2 font-medium text-slate-800">
            <input
              type="checkbox"
              disabled={!canConfigure}
              checked={quietHoursEnabled}
              onChange={(e) => setQuietHoursEnabled(e.target.checked)}
            />
            Enforce workspace quiet hours
          </label>

          <label className="flex items-center gap-2 font-medium text-slate-800">
            <input
              type="checkbox"
              disabled={!canConfigure}
              checked={attachPaymentLink}
              onChange={(e) => setAttachPaymentLink(e.target.checked)}
            />
            Attach active Razorpay payment links
          </label>
        </div>

        <div className="grid gap-4 md:grid-cols-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Timezone
            </label>
            <input
              type="text"
              disabled={!canConfigure}
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Quiet Start (HH:MM)
            </label>
            <input
              type="text"
              disabled={!canConfigure}
              value={quietHoursStart}
              onChange={(e) => setQuietHoursStart(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Quiet End (HH:MM)
            </label>
            <input
              type="text"
              disabled={!canConfigure}
              value={quietHoursEnd}
              onChange={(e) => setQuietHoursEnd(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Batch Limit / Run
            </label>
            <input
              type="number"
              min={1}
              max={200}
              disabled={!canConfigure}
              value={schedulerBatchSize}
              onChange={(e) => setSchedulerBatchSize(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Max Attempts / Job
            </label>
            <input
              type="number"
              min={1}
              max={10}
              disabled={!canConfigure}
              value={maxAttemptsPerJob}
              onChange={(e) => setMaxAttemptsPerJob(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Retry Interval (mins)
            </label>
            <input
              type="number"
              min={5}
              max={1440}
              disabled={!canConfigure}
              value={retryIntervalMinutes}
              onChange={(e) => setRetryIntervalMinutes(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Default WhatsApp Template
            </label>
            <input
              type="text"
              disabled={!canConfigure}
              value={waTemplateName}
              onChange={(e) => setWaTemplateName(e.target.value)}
              placeholder="e.g., invoice_payment_reminder"
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Meta Approval State
            </label>
            <select
              disabled={!canConfigure}
              value={waApprovalStatus}
              onChange={(e) =>
                setWaApprovalStatus(e.target.value as WhatsAppApprovalStatus)
              }
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            >
              <option value="UNVERIFIED">UNVERIFIED (Blocked)</option>
              <option value="PENDING">PENDING REVIEW (Blocked)</option>
              <option value="REJECTED">REJECTED (Blocked)</option>
              <option value="APPROVED">APPROVED (Allow Sending)</option>
            </select>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1.5">
              Default Channels
            </label>
            <div className="flex gap-4">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  disabled={!canConfigure}
                  checked={defaultChannels.includes('EMAIL')}
                  onChange={() => toggleDefaultChannel('EMAIL')}
                />
                Email
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  disabled={!canConfigure}
                  checked={defaultChannels.includes('WHATSAPP')}
                  onChange={() => toggleDefaultChannel('WHATSAPP')}
                />
                WhatsApp
              </label>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Finance Support Email
            </label>
            <input
              type="email"
              disabled={!canConfigure}
              value={supportEmail}
              onChange={(e) => setSupportEmail(e.target.value)}
              placeholder="billing@company.com"
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Finance Support Phone
            </label>
            <input
              type="text"
              disabled={!canConfigure}
              value={supportPhone}
              onChange={(e) => setSupportPhone(e.target.value)}
              placeholder="+91..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>
        </div>

        {canConfigure && (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingSettings || defaultChannels.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#635BDB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {savingSettings ? 'Saving...' : 'Save Reminder Settings'}
            </button>
          </div>
        )}
      </form>

      {/* Client Communication Preferences */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Client Communication Controls &amp; Opt-Out Registry ({data.clientPreferences.length})
          </h2>
          <p className="text-[11px] text-slate-500">
            Opt-outs and communication restrictions cancel scheduled dispatches and cannot be bypassed automatically.
          </p>
        </div>

        {data.clientPreferences.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-slate-500">
            No active clients in workspace yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Client Contact</th>
                  <th className="px-4 py-3">Channels</th>
                  <th className="px-4 py-3">Preferred &amp; Validation</th>
                  <th className="px-4 py-3">Opt-Out / Last Sent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {data.clientPreferences.map((pref) => (
                  <tr key={pref.clientId}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">
                        {pref.clientName}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {pref.contactEmail || 'No email'} • {pref.phone || 'No phone'}
                      </p>
                    </td>
                    <td className="px-4 py-3 space-x-3">
                      <label className="inline-flex items-center gap-1">
                        <input
                          type="checkbox"
                          disabled={!canManageClients}
                          checked={pref.emailEnabled}
                          onChange={() =>
                            handleUpdateClientPref(pref, {
                              emailEnabled: !pref.emailEnabled,
                            })
                          }
                        />
                        Email
                      </label>
                      <label className="inline-flex items-center gap-1">
                        <input
                          type="checkbox"
                          disabled={!canManageClients}
                          checked={pref.whatsappEnabled}
                          onChange={() =>
                            handleUpdateClientPref(pref, {
                              whatsappEnabled: !pref.whatsappEnabled,
                            })
                          }
                        />
                        WhatsApp
                      </label>
                    </td>
                    <td className="px-4 py-3 space-x-2">
                      <select
                        disabled={!canManageClients}
                        value={pref.preferredChannel}
                        onChange={(e) =>
                          handleUpdateClientPref(pref, {
                            preferredChannel: e.target
                              .value as ReminderChannelPreference,
                          })
                        }
                        className="rounded border border-slate-200 px-2 py-1 text-[11px]"
                      >
                        <option value="EMAIL">EMAIL</option>
                        <option value="WHATSAPP">WHATSAPP</option>
                        <option value="BOTH">BOTH</option>
                      </select>
                      <select
                        disabled={!canManageClients}
                        value={pref.contactValidationStatus}
                        onChange={(e) =>
                          handleUpdateClientPref(pref, {
                            contactValidationStatus: e.target
                              .value as ContactValidationStatus,
                          })
                        }
                        className="rounded border border-slate-200 px-2 py-1 text-[11px]"
                      >
                        <option value="UNVERIFIED">Unverified</option>
                        <option value="VALID">Verified Valid</option>
                        <option value="INVALID_PHONE">Invalid Phone</option>
                        <option value="INVALID_EMAIL">Invalid Email</option>
                        <option value="INVALID_BOTH">Both Invalid</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <label className="inline-flex items-center gap-1.5 font-medium text-rose-700">
                        <input
                          type="checkbox"
                          disabled={!canManageClients}
                          checked={pref.optedOut}
                          onChange={() =>
                            handleUpdateClientPref(pref, {
                              optedOut: !pref.optedOut,
                              optOutReason: !pref.optedOut
                                ? 'Marked opted-out by Finance Admin'
                                : '',
                            })
                          }
                        />
                        Opted Out
                      </label>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        Last sent:{' '}
                        {pref.lastReminderSentAt
                          ? pref.lastReminderSentAt.slice(0, 10)
                          : 'Never'}
                      </p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
