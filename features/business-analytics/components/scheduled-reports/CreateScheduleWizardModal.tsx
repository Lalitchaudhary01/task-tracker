'use client';

import React, { useMemo, useState, useTransition } from 'react';
import {
  AlertTriangle,
  Bell,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Mail,
  MessageSquareOff,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  createScheduledReportAction,
  updateScheduledReportAction,
} from '../../actions';
import type {
  AnalyticsDateRangePreset,
  AnalyticsScheduledReportDTO,
  ScheduledReportDeliveryChannel,
  ScheduledReportFormat,
  ScheduledReportFrequency,
  ScheduledReportQuarterTiming,
  ScheduledReportSourceOptionDTO,
  ScheduledReportUserOptionDTO,
  ScheduledReportsIntegrationStatusDTO,
} from '../../types';

interface CreateScheduleWizardModalProps {
  workspaceId: string;
  defaultTimezone: string;
  integrations: ScheduledReportsIntegrationStatusDTO;
  availableSources: ScheduledReportSourceOptionDTO[];
  workspaceUsers: ScheduledReportUserOptionDTO[];
  initialSchedule?: AnalyticsScheduledReportDTO | null;
  onClose: () => void;
  onSaved: () => void;
}

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const TIMEZONE_OPTIONS = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'Europe/London',
  'Asia/Dubai',
  'Asia/Singapore',
];

const DATE_PRESET_OPTIONS: Array<{
  value: Extract<
    AnalyticsDateRangePreset,
    | 'LAST_7_DAYS'
    | 'LAST_30_DAYS'
    | 'THIS_MONTH'
    | 'LAST_MONTH'
    | 'THIS_QUARTER'
    | 'THIS_FY'
  >;
  label: string;
}> = [
  { value: 'LAST_7_DAYS', label: 'Last 7 Days' },
  { value: 'LAST_30_DAYS', label: 'Last 30 Days' },
  { value: 'THIS_MONTH', label: 'This Month' },
  { value: 'LAST_MONTH', label: 'Last Month' },
  { value: 'THIS_QUARTER', label: 'This Quarter' },
  { value: 'THIS_FY', label: 'This Financial Year' },
];

const STEPS = [
  { num: 1, label: 'Select Report' },
  { num: 2, label: 'Schedule' },
  { num: 3, label: 'Delivery' },
  { num: 4, label: 'Recipients' },
  { num: 5, label: 'Format' },
  { num: 6, label: 'Review' },
] as const;

export function CreateScheduleWizardModal({
  workspaceId,
  defaultTimezone,
  integrations,
  availableSources,
  workspaceUsers,
  initialSchedule = null,
  onClose,
  onSaved,
}: CreateScheduleWizardModalProps) {
  const isEdit = Boolean(initialSchedule);
  const selectableSources = useMemo(
    () => availableSources.filter((s) => s.availability !== 'UNAVAILABLE'),
    [availableSources]
  );

  const initialSourceKey = initialSchedule
    ? initialSchedule.reportType === 'STANDARD_MIS'
      ? `MIS:${initialSchedule.reportKey}`
      : `CUSTOM:${initialSchedule.savedReportId}`
    : selectableSources[0]
      ? selectableSources[0].sourceType === 'STANDARD_MIS'
        ? `MIS:${selectableSources[0].reportKey}`
        : `CUSTOM:${selectableSources[0].savedReportId}`
      : '';

  const [step, setStep] = useState<number>(1);
  const [selectedSourceComposite, setSelectedSourceComposite] =
    useState(initialSourceKey);
  const [name, setName] = useState(initialSchedule?.name ?? '');
  const [description, setDescription] = useState(
    initialSchedule?.description ?? ''
  );
  const [dateRangePreset, setDateRangePreset] = useState<
    (typeof DATE_PRESET_OPTIONS)[number]['value']
  >(
    (initialSchedule?.dateRangePreset as (typeof DATE_PRESET_OPTIONS)[number]['value']) ??
      'LAST_30_DAYS'
  );

  const [frequency, setFrequency] = useState<ScheduledReportFrequency>(
    initialSchedule?.frequency ?? 'WEEKLY'
  );
  const [timezone, setTimezone] = useState(
    initialSchedule?.timezone || defaultTimezone || 'Asia/Kolkata'
  );
  const [runTime, setRunTime] = useState(initialSchedule?.runTime ?? '09:00');
  const [dayOfWeek, setDayOfWeek] = useState<number>(
    initialSchedule?.dayOfWeek ?? 1
  );
  const [dayOfMonth, setDayOfMonth] = useState<number>(
    initialSchedule?.dayOfMonth ?? 1
  );
  const [quarterTiming, setQuarterTiming] =
    useState<ScheduledReportQuarterTiming>(
      initialSchedule?.quarterTiming ?? 'QUARTER_START'
    );
  const [startDate, setStartDate] = useState(
    initialSchedule?.startDate ?? new Date().toISOString().slice(0, 10)
  );
  const [endDate, setEndDate] = useState(initialSchedule?.endDate ?? '');

  const [deliveryChannel, setDeliveryChannel] =
    useState<ScheduledReportDeliveryChannel>(
      initialSchedule?.deliveryChannel ?? 'IN_APP'
    );
  const [exportFormat, setExportFormat] = useState<ScheduledReportFormat>(
    initialSchedule?.exportFormat ?? 'CSV'
  );

  const [selectedUserIds, setSelectedUserIds] = useState<string[]>(() =>
    initialSchedule
      ? initialSchedule.recipients
          .filter((r) => r.recipientType === 'WORKSPACE_USER' && r.userId)
          .map((r) => r.userId!)
      : []
  );
  const [externalEmails, setExternalEmails] = useState<string[]>(() =>
    initialSchedule
      ? initialSchedule.recipients
          .filter((r) => r.recipientType === 'EXTERNAL_EMAIL' && r.email)
          .map((r) => r.email!)
      : []
  );
  const [externalEmailDraft, setExternalEmailDraft] = useState('');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const selectedSource = useMemo(
    () =>
      selectableSources.find((s) =>
        s.sourceType === 'STANDARD_MIS'
          ? `MIS:${s.reportKey}` === selectedSourceComposite
          : `CUSTOM:${s.savedReportId}` === selectedSourceComposite
      ) ?? null,
    [selectableSources, selectedSourceComposite]
  );

  const toggleUser = (uid: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const addExternalEmail = () => {
    const trimmed = externalEmailDraft.trim().toLowerCase();
    if (!trimmed) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setErrorMsg('Enter a valid external email address.');
      return;
    }
    if (!externalEmails.includes(trimmed)) {
      setExternalEmails((prev) => [...prev, trimmed]);
    }
    setExternalEmailDraft('');
    setErrorMsg(null);
  };

  const validateStep = (targetStep: number): boolean => {
    setErrorMsg(null);
    if (targetStep > 1) {
      if (!selectedSource && !isEdit) {
        setErrorMsg('Select an authorized report to schedule.');
        return false;
      }
      if (name.trim().length < 3) {
        setErrorMsg('Schedule name must be at least 3 characters.');
        return false;
      }
    }
    if (targetStep > 2) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
        setErrorMsg('Select a valid start date.');
        return false;
      }
      if (endDate && endDate < startDate) {
        setErrorMsg('End date cannot be earlier than start date.');
        return false;
      }
    }
    if (targetStep > 3) {
      if (deliveryChannel === 'WHATSAPP') {
        setErrorMsg(
          'WhatsApp delivery is unavailable for analytics reports until templates are configured.'
        );
        return false;
      }
    }
    if (targetStep > 4) {
      const totalRecipients =
        selectedUserIds.length +
        (deliveryChannel === 'EMAIL' ? externalEmails.length : 0);
      if (totalRecipients === 0) {
        setErrorMsg('Select at least one authorized recipient.');
        return false;
      }
    }
    return true;
  };

  const handleNext = () => {
    const next = Math.min(6, step + 1);
    if (validateStep(next)) {
      setStep(next);
    }
  };

  const handleSubmit = () => {
    if (!validateStep(6)) return;

    const recipients = [
      ...selectedUserIds.map((userId) => ({
        recipientType: 'WORKSPACE_USER' as const,
        userId,
      })),
      ...(deliveryChannel === 'EMAIL'
        ? externalEmails.map((email) => ({
            recipientType: 'EXTERNAL_EMAIL' as const,
            email,
          }))
        : []),
    ];

    startTransition(async () => {
      if (isEdit && initialSchedule) {
        const res = await updateScheduledReportAction({
          workspaceId,
          scheduleId: initialSchedule.id,
          name: name.trim(),
          description: description.trim(),
          frequency,
          timezone,
          runTime,
          dayOfWeek: frequency === 'WEEKLY' ? dayOfWeek : null,
          dayOfMonth: frequency === 'MONTHLY' ? dayOfMonth : null,
          quarterTiming,
          dateRangePreset,
          startDate,
          endDate: endDate.trim() ? endDate.trim() : null,
          deliveryChannel,
          exportFormat,
          recipients,
        });
        if (!res.success) {
          setErrorMsg(res.error);
          return;
        }
        onSaved();
        return;
      }

      if (!selectedSource) {
        setErrorMsg('No valid report source selected.');
        return;
      }

      const res = await createScheduledReportAction({
        workspaceId,
        name: name.trim(),
        description: description.trim(),
        reportType: selectedSource.sourceType,
        reportKey:
          selectedSource.sourceType === 'STANDARD_MIS'
            ? selectedSource.reportKey
            : null,
        savedReportId:
          selectedSource.sourceType === 'CUSTOM_REPORT'
            ? selectedSource.savedReportId
            : null,
        frequency,
        timezone,
        runTime,
        dayOfWeek: frequency === 'WEEKLY' ? dayOfWeek : null,
        dayOfMonth: frequency === 'MONTHLY' ? dayOfMonth : null,
        quarterTiming,
        dateRangePreset,
        startDate,
        endDate: endDate.trim() ? endDate.trim() : null,
        deliveryChannel,
        exportFormat,
        recipients,
      });

      if (!res.success) {
        setErrorMsg(res.error);
        return;
      }
      onSaved();
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEdit ? 'Edit Scheduled Report' : 'Create Scheduled Report'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {isEdit ? 'Edit Scheduled Report' : 'Create Scheduled Report'}
            </h2>
            <p className="text-xs text-slate-500">
              Step {step} of 6 · {STEPS[step - 1]?.label}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Stepper */}
        <div className="grid grid-cols-6 gap-1 border-b border-slate-100 bg-slate-50 px-6 py-3">
          {STEPS.map((s) => {
            const active = s.num === step;
            const done = s.num < step;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => {
                  if (s.num <= step || validateStep(s.num)) setStep(s.num);
                }}
                className={`flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-xs font-medium transition-colors ${
                  active
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : done
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'text-slate-500 hover:bg-slate-200/60'
                }`}
              >
                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-black/10 text-[10px]">
                  {done ? <Check className="h-2.5 w-2.5" /> : s.num}
                </span>
                <span className="truncate">{s.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Authorized Report Source
                </label>
                {isEdit && initialSchedule ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700">
                    <div className="font-medium">{initialSchedule.reportLabel}</div>
                    <div className="text-xs text-slate-500">
                      {initialSchedule.reportCategoryLabel} (report source cannot change after creation)
                    </div>
                  </div>
                ) : (
                  <select
                    value={selectedSourceComposite}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedSourceComposite(val);
                      const found = selectableSources.find((s) =>
                        s.sourceType === 'STANDARD_MIS'
                          ? `MIS:${s.reportKey}` === val
                          : `CUSTOM:${s.savedReportId}` === val
                      );
                      if (found && !name.trim()) {
                        setName(`${found.label} Digest`);
                      }
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-hidden"
                  >
                    {selectableSources.length === 0 && (
                      <option value="">No authorized reports available</option>
                    )}
                    {selectableSources.map((src) => {
                      const key =
                        src.sourceType === 'STANDARD_MIS'
                          ? `MIS:${src.reportKey}`
                          : `CUSTOM:${src.savedReportId}`;
                      return (
                        <option key={key} value={key}>
                          [{src.categoryLabel}] {src.label}
                          {src.availability === 'PARTIAL' ? ' (Partial)' : ''}
                        </option>
                      );
                    })}
                  </select>
                )}
                {selectedSource && (
                  <p className="mt-1.5 text-xs text-slate-500">
                    {selectedSource.description}
                    {selectedSource.unavailableReason
                      ? ` Note: ${selectedSource.unavailableReason}`
                      : ''}
                  </p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Schedule Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Weekly Executive Revenue Digest"
                    maxLength={140}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Report Window Preset
                  </label>
                  <select
                    value={dateRangePreset}
                    onChange={(e) =>
                      setDateRangePreset(
                        e.target.value as (typeof DATE_PRESET_OPTIONS)[number]['value']
                      )
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-hidden"
                  >
                    {DATE_PRESET_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Description (optional)
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={500}
                  placeholder="Context for recipients or governance reviewers..."
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-hidden"
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Frequency
                  </label>
                  <select
                    value={frequency}
                    onChange={(e) =>
                      setFrequency(e.target.value as ScheduledReportFrequency)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-hidden"
                  >
                    <option value="DAILY">Daily</option>
                    <option value="WEEKLY">Weekly</option>
                    <option value="MONTHLY">Monthly</option>
                    <option value="QUARTERLY">Quarterly</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Execution Time (24h)
                  </label>
                  <input
                    type="time"
                    value={runTime}
                    onChange={(e) => setRunTime(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Timezone (IANA)
                  </label>
                  <select
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-hidden"
                  >
                    {Array.from(new Set([defaultTimezone, ...TIMEZONE_OPTIONS])).map(
                      (tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              {frequency === 'WEEKLY' && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Day of Week
                  </label>
                  <select
                    value={dayOfWeek}
                    onChange={(e) => setDayOfWeek(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900"
                  >
                    {WEEKDAY_NAMES.map((label, idx) => (
                      <option key={label} value={idx}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {frequency === 'MONTHLY' && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Day of Month (1–31)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={dayOfMonth}
                    onChange={(e) =>
                      setDayOfMonth(
                        Math.min(31, Math.max(1, Number(e.target.value) || 1))
                      )
                    }
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900"
                  />
                  <p className="mt-1 text-xs text-slate-500">
                    Days 29–31 automatically clamp to the last calendar day in shorter months.
                  </p>
                </div>
              )}

              {frequency === 'QUARTERLY' && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Quarterly Schedule Anchor
                  </label>
                  <select
                    value={quarterTiming}
                    onChange={(e) =>
                      setQuarterTiming(
                        e.target.value as ScheduledReportQuarterTiming
                      )
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900"
                  >
                    <option value="QUARTER_START">
                      Quarter Start (1st of Jan, Apr, Jul, Oct)
                    </option>
                    <option value="QUARTER_END">
                      Quarter End (Last day of Mar, Jun, Sep, Dec)
                    </option>
                  </select>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Optional End Date
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <p className="text-xs text-slate-600">
                Choose how scheduled digests are delivered. Unsupported channels remain visibly disabled.
              </p>

              {/* IN_APP */}
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
                  deliveryChannel === 'IN_APP'
                    ? 'border-indigo-600 bg-indigo-50/40'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="deliveryChannel"
                  checked={deliveryChannel === 'IN_APP'}
                  onChange={() => setDeliveryChannel('IN_APP')}
                  className="mt-1"
                />
                <Bell className="mt-0.5 h-5 w-5 text-indigo-600" />
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      In-App Notification Center
                    </span>
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                      Ready
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Sends native workspace notifications with direct report links to authorized internal recipients.
                  </p>
                </div>
              </label>

              {/* EMAIL */}
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
                  deliveryChannel === 'EMAIL'
                    ? 'border-indigo-600 bg-indigo-50/40'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="deliveryChannel"
                  checked={deliveryChannel === 'EMAIL'}
                  onChange={() => setDeliveryChannel('EMAIL')}
                  className="mt-1"
                />
                <Mail className="mt-0.5 h-5 w-5 text-slate-700" />
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      Email Digest Attachment
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        integrations.emailConfigured
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {integrations.emailConfigured
                        ? `Ready (${integrations.emailProvider})`
                        : 'Email Provider Unconfigured'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {integrations.emailMessage}
                  </p>
                </div>
              </label>

              {/* WHATSAPP (Blocked) */}
              <div className="flex cursor-not-allowed items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 opacity-75">
                <input
                  type="radio"
                  name="deliveryChannel"
                  disabled
                  checked={false}
                  className="mt-1"
                />
                <MessageSquareOff className="mt-0.5 h-5 w-5 text-slate-400" />
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-600">
                      WhatsApp Digest
                    </span>
                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                      Blocked / Unavailable
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {integrations.whatsAppMessage}
                  </p>
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <Users className="h-4 w-4 text-indigo-600" />
                    Authorized Workspace Users ({selectedUserIds.length} selected)
                  </label>
                </div>
                <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                  {workspaceUsers.length === 0 ? (
                    <div className="p-4 text-xs text-slate-500">
                      No active users with analytics.portal.view found in this workspace.
                    </div>
                  ) : (
                    workspaceUsers.map((u) => {
                      const checked = selectedUserIds.includes(u.id);
                      return (
                        <label
                          key={u.id}
                          className="flex cursor-pointer items-center justify-between px-3.5 py-2.5 hover:bg-slate-50"
                        >
                          <div className="flex items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleUser(u.id)}
                            />
                            <div>
                              <div className="text-xs font-medium text-slate-900">
                                {u.name}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {u.email} · {u.departmentName}
                              </div>
                            </div>
                          </div>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                            {u.roleName}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Recipient permissions are revalidated on every execution; deactivated or unauthorized users are automatically skipped.
                </p>
              </div>

              {deliveryChannel === 'EMAIL' && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    External Email Recipients (optional)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="email"
                      value={externalEmailDraft}
                      onChange={(e) => setExternalEmailDraft(e.target.value)}
                      placeholder="board-member@company.com"
                      className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={addExternalEmail}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                  {externalEmails.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {externalEmails.map((em) => (
                        <span
                          key={em}
                          className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs text-indigo-700"
                        >
                          {em}
                          <button
                            type="button"
                            onClick={() =>
                              setExternalEmails((prev) =>
                                prev.filter((item) => item !== em)
                              )
                            }
                            aria-label={`Remove ${em}`}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {step === 5 && (
            <div className="space-y-3">
              <p className="text-xs text-slate-600">
                Select export format generated on each scheduled run.
              </p>
              {(
                [
                  {
                    value: 'CSV',
                    title: 'CSV (RFC-4180 + Formula-Safe)',
                    desc: 'Spreadsheet-compatible export with CSV formula injection neutralization.',
                  },
                  {
                    value: 'HTML',
                    title: 'HTML Digest / Print-Ready View',
                    desc: 'Structured executive table digest formatted cleanly for email & browser print.',
                  },
                  {
                    value: 'PDF',
                    title: 'PDF Summary Attachment',
                    desc: 'Watermarked PDF 1.4 statement built via ArthoVista deterministic PDF builder.',
                  },
                ] as const
              ).map((fmt) => (
                <label
                  key={fmt.value}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${
                    exportFormat === fmt.value
                      ? 'border-indigo-600 bg-indigo-50/40'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="exportFormat"
                    checked={exportFormat === fmt.value}
                    onChange={() => setExportFormat(fmt.value)}
                    className="mt-1"
                  />
                  <FileSpreadsheet className="mt-0.5 h-5 w-5 text-indigo-600" />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {fmt.title}
                    </div>
                    <p className="text-xs text-slate-600">{fmt.desc}</p>
                  </div>
                </label>
              ))}
            </div>
          )}

          {step === 6 && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
                <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <Calendar className="h-4 w-4 text-indigo-600" />
                  Schedule Review Summary
                </h3>
                <dl className="grid gap-2.5 sm:grid-cols-2">
                  <div>
                    <dt className="text-slate-500">Schedule Name</dt>
                    <dd className="font-medium text-slate-900">{name}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Report Source</dt>
                    <dd className="font-medium text-slate-900">
                      {initialSchedule?.reportLabel ?? selectedSource?.label}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Cadence</dt>
                    <dd className="font-medium text-slate-900">
                      {frequency} @ {runTime} ({timezone})
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Window</dt>
                    <dd className="font-medium text-slate-900">
                      {dateRangePreset} · Start {startDate}
                      {endDate ? ` · End ${endDate}` : ''}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Delivery & Format</dt>
                    <dd className="font-medium text-slate-900">
                      {deliveryChannel} · {exportFormat}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Recipients</dt>
                    <dd className="font-medium text-slate-900">
                      {selectedUserIds.length} workspace user(s)
                      {deliveryChannel === 'EMAIL' && externalEmails.length > 0
                        ? ` + ${externalEmails.length} external email(s)`
                        : ''}
                    </dd>
                  </div>
                </dl>
              </div>

              {deliveryChannel === 'EMAIL' && !integrations.emailConfigured && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Email provider is not currently configured on this server. You can save the schedule now, but runs will fail until `FINANCE_EMAIL_PROVIDER`, `EMAIL_API_KEY`, and `EMAIL_FROM_ADDRESS` are configured.
                  </span>
                </div>
              )}

              {!integrations.cronSecretConfigured && (
                <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <span>
                    Automatic background cron requires configuring `CRON_SECRET` and hitting `GET /api/cron/analytics-reports`. Manual &ldquo;Run Now&rdquo; remains available anytime.
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <button
            type="button"
            onClick={() => {
              if (step > 1) setStep(step - 1);
              else onClose();
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            {step > 1 ? 'Previous' : 'Cancel'}
          </button>

          {step < 6 ? (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Next Step
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              disabled={isPending}
              onClick={handleSubmit}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              <Check className="h-3.5 w-3.5" />
              {isPending
                ? 'Saving...'
                : isEdit
                  ? 'Save Schedule Changes'
                  : 'Create Scheduled Report'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
