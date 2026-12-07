'use client';

import React, { useMemo, useState, useTransition } from 'react';
import { X } from 'lucide-react';
import { createGoalAction } from '../../actions';
import type {
  GoalCategoryKey,
  GoalDirectionType,
  GoalFrequencyType,
  GoalMetricSpecDTO,
  GoalsDashboardDTO,
  GoalVisibilityType,
} from '../../types';

interface GoalCreateDialogProps {
  workspaceId: string;
  todayIso: string;
  metricCatalog: GoalMetricSpecDTO[];
  filterOptions: GoalsDashboardDTO['filterOptions'];
  onClose: () => void;
  onCreated: () => void;
}

export function GoalCreateDialog({
  workspaceId,
  todayIso,
  metricCatalog,
  filterOptions,
  onClose,
  onCreated,
}: GoalCreateDialogProps) {
  const availableMetrics = useMemo(
    () => metricCatalog.filter((m) => m.available),
    [metricCatalog]
  );
  const firstMetric = availableMetrics[0] ?? metricCatalog[0];

  const [category, setCategory] = useState<GoalCategoryKey>(
    firstMetric?.category ?? 'OPERATIONS'
  );
  const [metricKey, setMetricKey] = useState(firstMetric?.metricKey ?? '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [targetValue, setTargetValue] = useState('');
  const [direction, setDirection] = useState<GoalDirectionType>(
    firstMetric?.defaultDirection ?? 'HIGHER_IS_BETTER'
  );
  const [frequency, setFrequency] = useState<GoalFrequencyType>('MONTHLY');
  const [startDate, setStartDate] = useState(`${todayIso.slice(0, 7)}-01`);
  const [endDate, setEndDate] = useState(todayIso);
  const [departmentId, setDepartmentId] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [clientId, setClientId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [visibility, setVisibility] = useState<GoalVisibilityType>('WORKSPACE');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const categoryMetrics = useMemo(
    () => metricCatalog.filter((m) => m.category === category),
    [metricCatalog, category]
  );
  const selectedSpec = useMemo(
    () =>
      metricCatalog.find((m) => m.metricKey === metricKey) ??
      categoryMetrics[0],
    [metricCatalog, metricKey, categoryMetrics]
  );

  const handleCategoryChange = (nextCat: GoalCategoryKey) => {
    setCategory(nextCat);
    const first =
      metricCatalog.find((m) => m.category === nextCat && m.available) ??
      metricCatalog.find((m) => m.category === nextCat);
    if (first) {
      setMetricKey(first.metricKey);
      setDirection(first.defaultDirection);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!selectedSpec || !selectedSpec.available) {
      setErrorMsg(
        selectedSpec?.unavailableReason ||
          'Selected metric source is not implemented.'
      );
      return;
    }
    const parsedTarget = Number(targetValue);
    if (!Number.isFinite(parsedTarget)) {
      setErrorMsg('Enter a valid numeric target value.');
      return;
    }

    startTransition(async () => {
      const res = await createGoalAction({
        workspaceId,
        title: title.trim(),
        description: description.trim(),
        category: selectedSpec.category,
        metricKey: selectedSpec.metricKey,
        targetValue: parsedTarget,
        unit: selectedSpec.unit,
        direction,
        frequency,
        startDate,
        endDate,
        departmentId:
          selectedSpec.supportsDepartmentScope && departmentId
            ? departmentId
            : null,
        ownerId: ownerId || null,
        clientId:
          selectedSpec.supportsClientScope && clientId ? clientId : null,
        projectId:
          selectedSpec.supportsProjectScope && projectId ? projectId : null,
        visibility,
      });

      if (res.success) {
        onCreated();
      } else {
        setErrorMsg(res.error);
      }
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create Business Goal & Target"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Create Business Goal & Target
            </h2>
            <p className="text-xs text-slate-500">
              Targets auto-track directly against live Analytics KPI engines
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close goal creation modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4 text-xs">
          {errorMsg && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
              {errorMsg}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Category
              </label>
              <select
                value={category}
                onChange={(e) =>
                  handleCategoryChange(e.target.value as GoalCategoryKey)
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              >
                <option value="REVENUE">Revenue Goals</option>
                <option value="SALES">Sales Goals</option>
                <option value="OPERATIONS">Operations Goals</option>
                <option value="EMPLOYEE">Employee Workload Goals</option>
                <option value="MARKETING">Marketing (Unavailable)</option>
                <option value="PARTNER">Partner (Unavailable)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                KPI Metric
              </label>
              <select
                value={metricKey}
                onChange={(e) => {
                  const nextKey = e.target.value;
                  setMetricKey(nextKey);
                  const found = metricCatalog.find(
                    (m) => m.metricKey === nextKey
                  );
                  if (found) setDirection(found.defaultDirection);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              >
                {categoryMetrics.map((m) => (
                  <option
                    key={m.metricKey}
                    value={m.metricKey}
                    disabled={!m.available}
                  >
                    {m.label} {!m.available ? '(Unavailable)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {selectedSpec && (
            <div
              className={`rounded-lg border p-3 ${
                selectedSpec.available
                  ? 'border-indigo-100 bg-indigo-50/50 text-indigo-900'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              <div className="font-semibold">
                {selectedSpec.available
                  ? `Linked Source: ${selectedSpec.sourceModel} (${selectedSpec.unit})`
                  : selectedSpec.unavailableReason}
              </div>
              <div className="mt-0.5 text-[11px]">
                {selectedSpec.description}
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Goal Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Q1 FY27 Revenue Collection Target"
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional scope notes or operational objective..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Target Value (
                {selectedSpec?.unit === 'CURRENCY_INR'
                  ? 'INR'
                  : selectedSpec?.unit === 'PERCENT'
                    ? '%'
                    : 'Count'}
                )
              </label>
              <input
                type="number"
                step="any"
                min="0"
                required
                value={targetValue}
                onChange={(e) => setTargetValue(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Direction
              </label>
              <select
                value={direction}
                onChange={(e) =>
                  setDirection(e.target.value as GoalDirectionType)
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              >
                <option value="HIGHER_IS_BETTER">Higher is Better</option>
                <option value="LOWER_IS_BETTER">Lower is Better (Ceiling)</option>
                <option value="EXACT_TARGET">Exact Target (+/-10%)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Frequency
              </label>
              <select
                value={frequency}
                onChange={(e) =>
                  setFrequency(e.target.value as GoalFrequencyType)
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              >
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="ANNUALLY">Annually</option>
                <option value="CUSTOM">Custom</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Start Date
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                End Date
              </label>
              <input
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Visibility
              </label>
              <select
                value={visibility}
                onChange={(e) =>
                  setVisibility(e.target.value as GoalVisibilityType)
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              >
                <option value="WORKSPACE">Workspace-Wide</option>
                <option value="DEPARTMENT">Department Scoped</option>
                <option value="OWNER_ONLY">Owner & Admin Only</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Assigned Owner
              </label>
              <select
                value={ownerId}
                onChange={(e) => setOwnerId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              >
                <option value="">Unassigned</option>
                {filterOptions.owners.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>

            {selectedSpec?.supportsDepartmentScope && (
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Department Scope
                </label>
                <select
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  <option value="">All Departments</option>
                  {filterOptions.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {selectedSpec?.supportsClientScope && (
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Client Scope (Optional)
                </label>
                <select
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  <option value="">All Clients</option>
                  {filterOptions.clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {selectedSpec?.supportsProjectScope && (
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Project Scope (Optional)
                </label>
                <select
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  <option value="">All Projects</option>
                  {filterOptions.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} · {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending || !selectedSpec?.available}
              className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {isPending ? 'Saving...' : 'Create Goal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
