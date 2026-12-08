'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Bell,
  Info,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { cn } from '@/lib/utils';
import {
  getMyNotificationPreferencesAction,
  resetMyNotificationPreferencesAction,
  upsertMyNotificationPreferenceAction,
} from '../actions';
import {
  NOTIFICATION_CATEGORY_META,
  NOTIFICATION_EVENT_CATALOG,
} from '../constants';
import type {
  NotificationCategory,
  NotificationPreferenceScope,
  UserNotificationPreferenceDTO,
} from '../types';
import { NotificationCategoryIcon } from './NotificationCategoryVisuals';

interface ChannelValues {
  enabled: boolean;
  inAppEnabled: boolean;
  emailEnabled: boolean;
  whatsAppEnabled: boolean;
}

const SYSTEM_DEFAULT_CHANNELS: ChannelValues = {
  enabled: true,
  inAppEnabled: true,
  emailEnabled: true,
  whatsAppEnabled: false,
};

function mergeRule(
  rule?: UserNotificationPreferenceDTO,
  fallback: ChannelValues = SYSTEM_DEFAULT_CHANNELS
): ChannelValues {
  if (!rule) return { ...fallback };
  return {
    enabled: rule.enabled,
    inAppEnabled: rule.inAppEnabled,
    emailEnabled: rule.emailEnabled,
    whatsAppEnabled: rule.whatsAppEnabled,
  };
}

function ChannelToggle({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-[#635BDB]/30',
        checked ? 'bg-[#635BDB]' : 'bg-slate-200',
        disabled && 'cursor-not-allowed opacity-55'
      )}
    >
      <span
        className={cn(
          'inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform',
          checked ? 'translate-x-4.5' : 'translate-x-1'
        )}
      />
    </button>
  );
}

export function NotificationPreferencesClient() {
  const { settings, pushToast } = useWorkspace();

  const [preferences, setPreferences] = useState<UserNotificationPreferenceDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedEventCategory, setSelectedEventCategory] = useState<
    'ALL' | NotificationCategory
  >('ALL');

  const fetchPreferences = useCallback(async () => {
    setError(null);
    const res = await getMyNotificationPreferencesAction();
    if (!res.ok) {
      setError(res.error);
      setLoading(false);
      return;
    }
    setPreferences(res.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    void getMyNotificationPreferencesAction().then((res) => {
      if (!active) return;
      if (!res.ok) {
        setError(res.error);
        setLoading(false);
        return;
      }
      setPreferences(res.data);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const globalRule = useMemo(
    () => preferences.find((p) => p.preferenceScope === 'GLOBAL'),
    [preferences]
  );

  const globalEffective = useMemo(
    () => mergeRule(globalRule, SYSTEM_DEFAULT_CHANNELS),
    [globalRule]
  );

  const getCategoryRule = useCallback(
    (category: NotificationCategory) =>
      preferences.find(
        (p) => p.preferenceScope === 'CATEGORY' && p.category === category
      ),
    [preferences]
  );

  const getEventRule = useCallback(
    (category: NotificationCategory, eventType: string) =>
      preferences.find(
        (p) =>
          p.preferenceScope === 'EVENT' &&
          p.category === category &&
          p.eventType === eventType
      ),
    [preferences]
  );

  const savePreference = async (params: {
    keyId: string;
    preferenceScope: NotificationPreferenceScope;
    category: NotificationCategory;
    eventType: string;
    nextValues: ChannelValues;
  }) => {
    setSavingKey(params.keyId);
    setError(null);

    const res = await upsertMyNotificationPreferenceAction({
      preferenceScope: params.preferenceScope,
      category: params.category,
      eventType: params.eventType,
      enabled: params.nextValues.enabled,
      inAppEnabled: params.nextValues.inAppEnabled,
      emailEnabled: params.nextValues.emailEnabled,
      whatsAppEnabled: params.nextValues.whatsAppEnabled,
    });

    setSavingKey(null);
    if (!res.ok) {
      setError(res.error);
      pushToast({
        title: 'Preference update blocked',
        description: res.error,
        variant: 'danger',
      });
      return;
    }

    setPreferences((prev) => {
      const idx = prev.findIndex(
        (p) =>
          p.preferenceScope === res.data.preferenceScope &&
          p.category === res.data.category &&
          p.eventType === res.data.eventType
      );
      if (idx === -1) return [...prev, res.data];
      return prev.map((p, i) => (i === idx ? res.data : p));
    });

    pushToast({
      title: 'Notification preference saved',
      variant: 'success',
    });
  };

  const handleResetDefaults = async () => {
    setResetting(true);
    setError(null);
    const res = await resetMyNotificationPreferencesAction();
    setResetting(false);
    setResetConfirmOpen(false);

    if (!res.ok) {
      setError(res.error);
      pushToast({
        title: 'Failed to reset preferences',
        description: res.error,
        variant: 'danger',
      });
      return;
    }

    setPreferences([]);
    pushToast({
      title: 'Preferences restored to defaults',
      description: 'All category and event overrides now inherit default rules.',
      variant: 'success',
    });
  };

  const visibleEvents = useMemo(() => {
    if (selectedEventCategory === 'ALL') return NOTIFICATION_EVENT_CATALOG;
    return NOTIFICATION_EVENT_CATALOG.filter(
      (evt) => evt.category === selectedEventCategory
    );
  }, [selectedEventCategory]);

  const eventCategoryFilterOptions = useMemo(() => {
    const present = new Set(NOTIFICATION_EVENT_CATALOG.map((e) => e.category));
    return NOTIFICATION_CATEGORY_META.filter((m) => present.has(m.category));
  }, []);

  return (
    <div className="mx-auto max-w-[1040px] space-y-6">
      <PageHeader
        title="Notification Preferences"
        subtitle="Manage your personal In-App, Email, and WhatsApp notification channels across modules and events."
        badge={
          <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-[#5249C9]">
            <ShieldCheck className="h-3 w-3" />
            Precedence: Event &gt; Category &gt; Global
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/dashboard/notifications"
              prefetch={false}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Notifications
            </Link>
            <button
              type="button"
              disabled={preferences.length === 0 || resetting}
              onClick={() => setResetConfirmOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5 text-slate-500" />
              Reset to Defaults
            </button>
          </div>
        }
      />

      {error && (
        <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void fetchPreferences();
            }}
            className="rounded-md border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
          >
            Retry
          </button>
        </div>
      )}

      {/* Workspace policy note */}
      {(!settings.emailNotifications ||
        !settings.commentMentions ||
        !settings.deadlineReminders) && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div className="space-y-0.5">
            <p className="font-semibold">Workspace Policy Overrides Active</p>
            <p className="text-[11px] text-amber-800">
              Your workspace administrator currently has disabled:{' '}
              {[
                !settings.emailNotifications && 'Workspace Email Delivery',
                !settings.commentMentions && 'Comments & Note Mentions',
                !settings.deadlineReminders && 'Deadline & Expiry Reminders',
              ]
                .filter(Boolean)
                .join(', ')}
              . Those workspace policies take precedence over personal preferences.
            </p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((k) => (
            <div
              key={k}
              className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      ) : (
        <>
          {/* 1. Global Notification Preferences */}
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-5 py-3.5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Global Delivery Defaults
                </h2>
                <p className="text-xs text-slate-500">
                  Applies across all modules unless overridden at category or event level.
                </p>
              </div>
              <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                {globalRule ? 'Custom Global Rule' : 'System Defaults'}
              </span>
            </div>

            <div className="grid grid-cols-1 divide-y divide-slate-100 sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
              {(
                [
                  {
                    field: 'enabled' as const,
                    label: 'Allow Notifications',
                    desc: 'Master toggle for optional categories.',
                    icon: Bell,
                    extraBadge: null,
                  },
                  {
                    field: 'inAppEnabled' as const,
                    label: 'In-App Bell & Feed',
                    desc: 'Show notifications inside the workspace.',
                    icon: Bell,
                    extraBadge: null,
                  },
                  {
                    field: 'emailEnabled' as const,
                    label: 'Email Channel',
                    desc: 'Receive email notifications where supported.',
                    icon: Mail,
                    extraBadge: !settings.emailNotifications
                      ? 'Paused by Admin'
                      : null,
                  },
                  {
                    field: 'whatsAppEnabled' as const,
                    label: 'WhatsApp Channel',
                    desc: 'Explicit opt-in for future WhatsApp alerts.',
                    icon: MessageSquare,
                    extraBadge: null,
                  },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const keyId = `GLOBAL:${item.field}`;
                return (
                  <div
                    key={item.field}
                    className="flex items-start justify-between gap-3 p-4"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                        <Icon className="h-3.5 w-3.5 text-[#635BDB]" />
                        <span>{item.label}</span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">{item.desc}</p>
                      {item.extraBadge && (
                        <span className="mt-1 inline-block rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                          {item.extraBadge}
                        </span>
                      )}
                    </div>
                    <ChannelToggle
                      label={item.label}
                      checked={globalEffective[item.field]}
                      disabled={savingKey === keyId}
                      onChange={(val) =>
                        void savePreference({
                          keyId,
                          preferenceScope: 'GLOBAL',
                          category: 'GENERAL',
                          eventType: '*',
                          nextValues: {
                            ...globalEffective,
                            [item.field]: val,
                          },
                        })
                      }
                    />
                  </div>
                );
              })}
            </div>
          </section>

          {/* 2. Category / Module Preferences */}
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-100 bg-slate-50/70 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900">
                Module &amp; Category Preferences
              </h2>
              <p className="text-xs text-slate-500">
                Override your global channel defaults per functional area. Mandatory Security alerts remain active in-app.
              </p>
            </div>

            <div className="divide-y divide-slate-100">
              {NOTIFICATION_CATEGORY_META.map((meta) => {
                const explicit = getCategoryRule(meta.category);
                const effective = mergeRule(explicit, globalEffective);
                const keyPrefix = `CAT:${meta.category}`;
                const isSavingRow = savingKey?.startsWith(keyPrefix);

                return (
                  <div
                    key={meta.category}
                    className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50">
                        <NotificationCategoryIcon category={meta.category} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-slate-900">
                            {meta.label}
                          </span>
                          <span
                            className={cn(
                              'rounded-full border px-2 py-0.5 text-[10px] font-medium',
                              explicit
                                ? 'border-indigo-200 bg-indigo-50 text-[#5249C9]'
                                : 'border-slate-200 bg-slate-50 text-slate-500'
                            )}
                          >
                            {explicit ? 'Custom' : 'Inherited from Global'}
                          </span>
                          {meta.mandatoryInApp && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-medium text-rose-700">
                              <Lock className="h-2.5 w-2.5" />
                              Mandatory In-App
                            </span>
                          )}
                          {isSavingRow && (
                            <Loader2 className="h-3 w-3 animate-spin text-[#635BDB]" />
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {meta.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 shrink-0 pl-11 sm:pl-0">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                        <span>Enabled</span>
                        <ChannelToggle
                          label={`Enable ${meta.label} notifications`}
                          checked={meta.mandatoryInApp ? true : effective.enabled}
                          disabled={meta.mandatoryInApp || isSavingRow}
                          onChange={(val) =>
                            void savePreference({
                              keyId: `${keyPrefix}:enabled`,
                              preferenceScope: 'CATEGORY',
                              category: meta.category,
                              eventType: '*',
                              nextValues: { ...effective, enabled: val },
                            })
                          }
                        />
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                        <span>In-App</span>
                        <ChannelToggle
                          label={`${meta.label} in-app notifications`}
                          checked={
                            meta.mandatoryInApp ? true : effective.inAppEnabled
                          }
                          disabled={meta.mandatoryInApp || isSavingRow}
                          onChange={(val) =>
                            void savePreference({
                              keyId: `${keyPrefix}:inApp`,
                              preferenceScope: 'CATEGORY',
                              category: meta.category,
                              eventType: '*',
                              nextValues: { ...effective, inAppEnabled: val },
                            })
                          }
                        />
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                        <span>Email</span>
                        <ChannelToggle
                          label={`${meta.label} email notifications`}
                          checked={effective.emailEnabled}
                          disabled={isSavingRow}
                          onChange={(val) =>
                            void savePreference({
                              keyId: `${keyPrefix}:email`,
                              preferenceScope: 'CATEGORY',
                              category: meta.category,
                              eventType: '*',
                              nextValues: { ...effective, emailEnabled: val },
                            })
                          }
                        />
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                        <span>WhatsApp</span>
                        <ChannelToggle
                          label={`${meta.label} WhatsApp notifications`}
                          checked={effective.whatsAppEnabled}
                          disabled={isSavingRow}
                          onChange={(val) =>
                            void savePreference({
                              keyId: `${keyPrefix}:whatsapp`,
                              preferenceScope: 'CATEGORY',
                              category: meta.category,
                              eventType: '*',
                              nextValues: { ...effective, whatsAppEnabled: val },
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 3. Event-Level Preferences */}
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Event-Level Overrides
                </h2>
                <p className="text-xs text-slate-500">
                  Fine-tune individual notification event types across Tasks, Projects, HR, Drive, Analytics, and System.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedEventCategory('ALL')}
                  className={cn(
                    'rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors',
                    selectedEventCategory === 'ALL'
                      ? 'bg-[#635BDB] text-white'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                  )}
                >
                  All Events
                </button>
                {eventCategoryFilterOptions.map((opt) => (
                  <button
                    key={opt.category}
                    type="button"
                    onClick={() => setSelectedEventCategory(opt.category)}
                    className={cn(
                      'rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors',
                      selectedEventCategory === opt.category
                        ? 'bg-[#635BDB] text-white'
                        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {visibleEvents.map((evt) => {
                const catRule = getCategoryRule(evt.category);
                const inheritedBase = mergeRule(catRule, globalEffective);
                const explicitEvent = getEventRule(evt.category, evt.eventType);
                const effective = mergeRule(explicitEvent, inheritedBase);
                const keyPrefix = `EVT:${evt.eventType}`;
                const isSavingRow = savingKey?.startsWith(keyPrefix);

                const isCommentPolicyBlocked =
                  !settings.commentMentions &&
                  (evt.eventType === 'TASK_COMMENT_ADDED' ||
                    evt.eventType === 'TASK_COMMENT_REPLY' ||
                    evt.eventType === 'WORKSPACE_NOTE_MENTION');

                const isDeadlinePolicyBlocked =
                  !settings.deadlineReminders &&
                  (evt.eventType === 'HR_DOCUMENT_EXPIRY_REMINDER' ||
                    evt.eventType === 'HR_ONBOARDING_REMINDER' ||
                    evt.eventType === 'HR_TRAINING_REMINDER');

                return (
                  <div
                    key={evt.eventType}
                    className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          {evt.label}
                        </span>
                        <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                          {evt.category}
                        </span>
                        <span
                          className={cn(
                            'rounded-full border px-2 py-0.5 text-[10px] font-medium',
                            explicitEvent
                              ? 'border-indigo-200 bg-indigo-50 text-[#5249C9]'
                              : 'border-slate-200 bg-slate-50 text-slate-500'
                          )}
                        >
                          {explicitEvent
                            ? 'Custom Event Rule'
                            : catRule
                              ? 'Inherited from Category'
                              : 'Inherited from Global'}
                        </span>
                        {(isCommentPolicyBlocked || isDeadlinePolicyBlocked) && (
                          <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                            Paused by Workspace Policy
                          </span>
                        )}
                        {isSavingRow && (
                          <Loader2 className="h-3 w-3 animate-spin text-[#635BDB]" />
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {evt.description}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 shrink-0">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                        <span>Enabled</span>
                        <ChannelToggle
                          label={`Enable ${evt.label}`}
                          checked={effective.enabled}
                          disabled={isSavingRow}
                          onChange={(val) =>
                            void savePreference({
                              keyId: `${keyPrefix}:enabled`,
                              preferenceScope: 'EVENT',
                              category: evt.category,
                              eventType: evt.eventType,
                              nextValues: { ...effective, enabled: val },
                            })
                          }
                        />
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                        <span>In-App</span>
                        <ChannelToggle
                          label={`${evt.label} in-app`}
                          checked={effective.inAppEnabled}
                          disabled={isSavingRow}
                          onChange={(val) =>
                            void savePreference({
                              keyId: `${keyPrefix}:inApp`,
                              preferenceScope: 'EVENT',
                              category: evt.category,
                              eventType: evt.eventType,
                              nextValues: { ...effective, inAppEnabled: val },
                            })
                          }
                        />
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                        <span>Email</span>
                        <ChannelToggle
                          label={`${evt.label} email`}
                          checked={effective.emailEnabled}
                          disabled={isSavingRow}
                          onChange={(val) =>
                            void savePreference({
                              keyId: `${keyPrefix}:email`,
                              preferenceScope: 'EVENT',
                              category: evt.category,
                              eventType: evt.eventType,
                              nextValues: { ...effective, emailEnabled: val },
                            })
                          }
                        />
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                        <span>WhatsApp</span>
                        <ChannelToggle
                          label={`${evt.label} WhatsApp`}
                          checked={effective.whatsAppEnabled}
                          disabled={isSavingRow}
                          onChange={(val) =>
                            void savePreference({
                              keyId: `${keyPrefix}:whatsapp`,
                              preferenceScope: 'EVENT',
                              category: evt.category,
                              eventType: evt.eventType,
                              nextValues: {
                                ...effective,
                                whatsAppEnabled: val,
                              },
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}

      <ConfirmDialog
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        title="Reset notification preferences?"
        description="This removes your custom global, module, and event notification overrides and restores default delivery rules (In-App enabled, Email enabled, WhatsApp opt-in off)."
        confirmLabel={resetting ? 'Resetting...' : 'Reset to Defaults'}
        onConfirm={() => void handleResetDefaults()}
      />
    </div>
  );
}
