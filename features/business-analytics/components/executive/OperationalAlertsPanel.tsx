'use client';

import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  Info,
} from 'lucide-react';
import type { OperationalAlertsDTO } from '../../types';

interface OperationalAlertsPanelProps {
  alertsData: OperationalAlertsDTO;
}

export function OperationalAlertsPanel({
  alertsData,
}: OperationalAlertsPanelProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-[#5249C9]" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Operational Alerts & Action Queue
            </h2>
            <p className="text-xs text-slate-500">
              Real-time workspace exceptions derived from authorized domain
              records.
            </p>
          </div>
        </div>
        <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 tabular-nums">
          {alertsData.alerts.length} alert
          {alertsData.alerts.length === 1 ? '' : 's'}
        </span>
      </div>

      {alertsData.alerts.length === 0 ? (
        <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50 px-4 py-4 text-xs text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>
            No overdue tasks, pending payment verifications, delayed milestones,
            or active operational exceptions detected for your permitted domains.
          </span>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {alertsData.alerts.map((alert) => {
            const tone =
              alert.severity === 'HIGH'
                ? 'border-rose-200 bg-rose-50/40'
                : alert.severity === 'MEDIUM'
                  ? 'border-amber-200 bg-amber-50/40'
                  : 'border-slate-200 bg-slate-50/60';
            const badgeTone =
              alert.severity === 'HIGH'
                ? 'bg-rose-100 text-rose-800'
                : alert.severity === 'MEDIUM'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-slate-200 text-slate-700';

            return (
              <div
                key={alert.id}
                className={`flex flex-col justify-between rounded-xl border p-4 ${tone}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {alert.severity === 'INFO' ? (
                        <Info className="h-4 w-4 shrink-0 text-slate-600" />
                      ) : (
                        <AlertTriangle
                          className={`h-4 w-4 shrink-0 ${
                            alert.severity === 'HIGH'
                              ? 'text-rose-600'
                              : 'text-amber-600'
                          }`}
                        />
                      )}
                      <h3 className="text-xs font-semibold text-slate-900">
                        {alert.title}
                      </h3>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${badgeTone}`}
                    >
                      {alert.severity}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                    {alert.description}
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5 text-xs">
                  <span className="font-medium text-slate-700 tabular-nums">
                    {alert.amountDisplay
                      ? `Amount: ${alert.amountDisplay}`
                      : `Count: ${alert.count}`}
                  </span>
                  {alert.href && alert.actionLabel ? (
                    <Link
                      href={alert.href}
                      className="inline-flex items-center gap-1 font-medium text-[#5249C9] hover:underline"
                    >
                      {alert.actionLabel}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
