'use client';

import React, { useEffect, useState } from 'react';
import { CalendarDays, MapPin, Sparkles } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { listHolidaysAction } from '../../actions/holidays/holiday.actions';
import { listCompanyEventsAction } from '../../actions/events/event.actions';
import type { CompanyEventDTO, HolidayDTO } from '../../types';

export function MyHolidaysPage() {
  const [holidays, setHolidays] = useState<HolidayDTO[]>([]);
  const [events, setEvents] = useState<CompanyEventDTO[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void Promise.all([listHolidaysAction(), listCompanyEventsAction()]).then(
      ([holRes, evtRes]) => {
        if (!active) return;
        setLoading(false);
        if (holRes.ok) setHolidays(holRes.data);
        if (evtRes.ok) setEvents(evtRes.data);
      }
    );
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="mx-auto max-w-[1300px] space-y-5">
      <PageHeader
        title="Holidays & Company Events"
        subtitle="Workspace public holidays, optional holidays, workshops, and town halls."
      />

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Loading workspace calendar...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <CalendarDays className="h-4 w-4 text-[#635BDB]" />
                Holidays ({holidays.length})
              </h2>
            </div>
            {holidays.length === 0 ? (
              <EmptyState
                icon={<CalendarDays className="h-5 w-5" />}
                title="No holidays listed"
                description="Workspace holidays published by HR will appear here."
              />
            ) : (
              <div className="space-y-2">
                {holidays.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-start justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/50 p-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {h.name}
                        </span>
                        <span className="rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-medium text-violet-700">
                          {h.type}
                        </span>
                        {h.isOptional && (
                          <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] text-slate-600">
                            Optional
                          </span>
                        )}
                      </div>
                      {h.description && (
                        <p className="mt-1 text-xs text-slate-600">{h.description}</p>
                      )}
                    </div>
                    <span className="shrink-0 rounded-md bg-white px-2 py-1 text-xs font-medium text-slate-700 border border-slate-200 tabular-nums">
                      {h.dateKey}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Sparkles className="h-4 w-4 text-emerald-600" />
                Company Events ({events.length})
              </h2>
            </div>
            {events.length === 0 ? (
              <EmptyState
                icon={<Sparkles className="h-5 w-5" />}
                title="No upcoming company events"
                description="Town halls, workshops, and celebrations will appear here."
              />
            ) : (
              <div className="space-y-2">
                {events.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-lg border border-slate-100 bg-slate-50/50 p-3 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            {ev.title}
                          </span>
                          <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-[#5249C9]">
                            {ev.eventType.replace('_', ' ')}
                          </span>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-md bg-white px-2 py-1 text-xs font-medium text-slate-700 border border-slate-200 tabular-nums">
                        {ev.startDateKey}
                      </span>
                    </div>
                    {ev.description && (
                      <p className="text-xs text-slate-600">{ev.description}</p>
                    )}
                    {ev.location && (
                      <div className="flex items-center gap-1 text-[11px] text-slate-500">
                        <MapPin className="h-3 w-3" />
                        <span>{ev.location}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
