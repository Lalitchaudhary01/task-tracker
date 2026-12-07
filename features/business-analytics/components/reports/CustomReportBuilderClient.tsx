'use client';

import React, { useMemo, useState, useTransition } from 'react';
import {
  Bookmark,
  Download,
  Lock,
  Play,
  Plus,
  Printer,
  Save,
  Trash2,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { triggerBrowserCsvDownload } from '@/lib/utils';
import {
  deleteSavedCustomReportAction,
  exportCustomReportCsvAction,
  previewCustomReportAction,
  saveCustomReportAction,
} from '../../actions';
import type {
  AnalyticsPortalAccessContextDTO,
  CustomAggregationOp,
  CustomFilterOperator,
  CustomReportAggregationInput,
  CustomReportDataSourceKey,
  CustomReportDataSourceSpecDTO,
  CustomReportDefinitionDTO,
  CustomReportFilterInput,
  CustomReportPreviewResultDTO,
  SavedCustomReportDTO,
} from '../../types';
import { ExecutiveDashboardSkeleton } from '../executive/ExecutiveDashboardSkeleton';

interface CustomReportBuilderClientProps {
  context: AnalyticsPortalAccessContextDTO;
  sources: CustomReportDataSourceSpecDTO[];
  initialSavedReports: SavedCustomReportDTO[];
  canExportReports: boolean;
}

const PAGE_SIZE = 20;

export function CustomReportBuilderClient({
  context,
  sources,
  initialSavedReports,
  canExportReports,
}: CustomReportBuilderClientProps) {
  const availableSources = useMemo(
    () => sources.filter((s) => s.available && s.authorized),
    [sources]
  );

  const firstSource = availableSources[0] ?? sources[0];

  const [savedReports, setSavedReports] =
    useState<SavedCustomReportDTO[]>(initialSavedReports);
  const [editingReportId, setEditingReportId] = useState<string | undefined>(
    undefined
  );
  const [reportName, setReportName] = useState('');
  const [reportDescription, setReportDescription] = useState('');

  const [dataSource, setDataSource] = useState<CustomReportDataSourceKey>(
    firstSource.key
  );
  const [selectedColumns, setSelectedColumns] = useState<string[]>(
    firstSource.fields.slice(0, 4).map((f) => f.key)
  );
  const [filters, setFilters] = useState<CustomReportFilterInput[]>([]);
  const [groupBy, setGroupBy] = useState<string[]>([]);
  const [aggregations, setAggregations] = useState<
    CustomReportAggregationInput[]
  >([]);
  const [sortBy, setSortBy] = useState<string>('');
  const [sortOrder, setSortOrder] = useState<'ASC' | 'DESC'>('DESC');

  const [preview, setPreview] = useState<CustomReportPreviewResultDTO | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [isPending, startTransition] = useTransition();

  const activeSourceSpec = useMemo(
    () => sources.find((s) => s.key === dataSource) ?? firstSource,
    [sources, dataSource, firstSource]
  );

  const handleSelectSource = (nextKey: CustomReportDataSourceKey) => {
    const spec = sources.find((s) => s.key === nextKey);
    if (!spec || !spec.available || !spec.authorized) return;
    setDataSource(nextKey);
    setSelectedColumns(spec.fields.slice(0, 4).map((f) => f.key));
    setFilters([]);
    setGroupBy([]);
    setAggregations([]);
    setSortBy('');
    setPreview(null);
    setErrorMsg(null);
  };

  const buildDefinition = (): CustomReportDefinitionDTO => ({
    schemaVersion: 1,
    dataSource,
    columns:
      selectedColumns.length > 0
        ? selectedColumns
        : activeSourceSpec.fields.slice(0, 1).map((f) => f.key),
    filters,
    groupBy,
    aggregations,
    ...(sortBy ? { sortBy } : {}),
    sortOrder,
  });

  const runPreview = (nextPage = 1) => {
    setErrorMsg(null);
    setStatusMsg(null);
    const definition = buildDefinition();
    startTransition(async () => {
      const res = await previewCustomReportAction({
        workspaceId: context.workspaceId,
        definition,
        page: nextPage,
        pageSize: PAGE_SIZE,
      });
      if (res.success) {
        setPreview(res.data);
      } else {
        setErrorMsg(res.error);
      }
    });
  };

  const handleSave = () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!reportName.trim()) {
      setErrorMsg('Enter a report name before saving.');
      return;
    }
    const definition = buildDefinition();
    startTransition(async () => {
      const res = await saveCustomReportAction({
        workspaceId: context.workspaceId,
        id: editingReportId,
        name: reportName.trim(),
        description: reportDescription.trim(),
        definition,
      });
      if (res.success) {
        setSavedReports((prev) => {
          const exists = prev.some((r) => r.id === res.data.id);
          return exists
            ? prev.map((r) => (r.id === res.data.id ? res.data : r))
            : [res.data, ...prev];
        });
        setEditingReportId(res.data.id);
        setStatusMsg(
          `Saved "${res.data.name}" (v${res.data.schemaVersion}) to workspace library.`
        );
      } else {
        setErrorMsg(res.error);
      }
    });
  };

  const handleLoadSaved = (saved: SavedCustomReportDTO) => {
    const spec = sources.find((s) => s.key === saved.dataSource);
    if (!spec || !spec.available || !spec.authorized) {
      setErrorMsg(
        `Saved report uses source "${saved.dataSource}", which you are not authorized to access.`
      );
      return;
    }
    setEditingReportId(saved.id);
    setReportName(saved.name);
    setReportDescription(saved.description);
    setDataSource(saved.definition.dataSource);
    setSelectedColumns(saved.definition.columns);
    setFilters(saved.definition.filters);
    setGroupBy(saved.definition.groupBy);
    setAggregations(saved.definition.aggregations);
    setSortBy(saved.definition.sortBy ?? '');
    setSortOrder(saved.definition.sortOrder);
    setStatusMsg(`Loaded "${saved.name}". Click Preview Results to run.`);
    setErrorMsg(null);
  };

  const handleDeleteSaved = (id: string) => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await deleteSavedCustomReportAction({
        workspaceId: context.workspaceId,
        id,
      });
      if (res.success) {
        setSavedReports((prev) => prev.filter((r) => r.id !== id));
        if (editingReportId === id) setEditingReportId(undefined);
        setStatusMsg('Deleted saved report.');
      } else {
        setErrorMsg(res.error);
      }
    });
  };

  const handleExportCsv = async () => {
    setErrorMsg(null);
    setExporting(true);
    try {
      const res = await exportCustomReportCsvAction({
        workspaceId: context.workspaceId,
        definition: buildDefinition(),
      });
      if (res.success) {
        triggerBrowserCsvDownload(res.data.csvContent, res.data.fileName);
      } else {
        setErrorMsg(res.error);
      }
    } finally {
      setExporting(false);
    }
  };

  const toggleColumn = (key: string) => {
    setSelectedColumns((prev) =>
      prev.includes(key)
        ? prev.length > 1
          ? prev.filter((k) => k !== key)
          : prev
        : [...prev, key]
    );
  };

  const addFilterRow = () => {
    const f = activeSourceSpec.fields[0];
    if (!f) return;
    setFilters((prev) => [
      ...prev,
      { field: f.key, operator: f.supportedOperators[0], value: '' },
    ]);
  };

  const addAggregationRow = () => {
    const numField =
      activeSourceSpec.fields.find((f) => f.aggregatable) ??
      activeSourceSpec.fields[0];
    if (!numField) return;
    setAggregations((prev) => [
      ...prev,
      {
        field: numField.key,
        op: numField.aggregatable ? 'SUM' : 'COUNT',
      },
    ]);
  };

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <PageHeader
          title="Custom Reports Builder"
          subtitle={`${context.workspaceName} · Allowlisted, field-level permission-guarded ad-hoc report designer`}
        />
      </div>

      {/* Saved Reports Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm print:hidden">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
            <Bookmark className="h-3.5 w-3.5 text-indigo-600" />
            Workspace Saved Reports ({savedReports.length})
          </h3>
          {editingReportId && (
            <button
              type="button"
              onClick={() => {
                setEditingReportId(undefined);
                setReportName('');
                setReportDescription('');
              }}
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              + New Draft
            </button>
          )}
        </div>
        {savedReports.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            No saved custom reports yet. Configure Steps 1–6 below to save your
            first reusable report definition.
          </p>
        ) : (
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {savedReports.map((sr) => (
              <div
                key={sr.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs"
              >
                <div className="min-w-0 pr-2">
                  <div className="truncate font-semibold text-slate-900">
                    {sr.name}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {sr.dataSource} · v{sr.schemaVersion} · by{' '}
                    {sr.createdByName}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleLoadSaved(sr)}
                    className="rounded border border-indigo-200 bg-white px-2 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-50"
                  >
                    Load
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${sr.name}`}
                    onClick={() => handleDeleteSaved(sr.id)}
                    className="rounded border border-rose-200 bg-white p-1 text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {statusMsg}
        </div>
      )}

      {/* Steps 1–4 + Step 6 Configurator */}
      <div className="grid gap-6 lg:grid-cols-12 print:hidden">
        <div className="space-y-4 lg:col-span-5">
          {/* Step 1 — Data Source */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
              Step 1 · Select Data Source
            </h3>
            <div className="mt-3 space-y-2">
              {sources.map((src) => {
                const selectable = src.available && src.authorized;
                const active = src.key === dataSource;
                return (
                  <button
                    key={src.key}
                    type="button"
                    disabled={!selectable}
                    onClick={() => handleSelectSource(src.key)}
                    className={`w-full rounded-lg border p-2.5 text-left text-xs transition ${
                      active
                        ? 'border-indigo-500 bg-indigo-50/50'
                        : selectable
                          ? 'border-slate-200 hover:bg-slate-50'
                          : 'cursor-not-allowed border-slate-100 bg-slate-50 opacity-60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {src.label}
                      </span>
                      {!src.available ? (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                          Unavailable
                        </span>
                      ) : !src.authorized ? (
                        <span className="inline-flex items-center gap-0.5 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] text-slate-600">
                          <Lock className="h-2.5 w-2.5" />
                          Restricted
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-500">
                          {src.sourceModel}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-600">
                      {src.unavailableReason ?? src.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="space-y-4 lg:col-span-7">
          {/* Step 2 — Select Fields */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
              Step 2 · Select Allowed Fields ({activeSourceSpec.label})
            </h3>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {activeSourceSpec.fields.map((f) => {
                const checked = selectedColumns.includes(f.key);
                return (
                  <label
                    key={f.key}
                    className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-xs ${
                      checked
                        ? 'border-indigo-400 bg-indigo-50/40'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleColumn(f.key)}
                      className="mt-0.5 rounded border-slate-300 text-indigo-600"
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900">
                        {f.label}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {f.dataType} · {f.confidentiality} ·{' '}
                        {f.requiredPermission}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Step 3 — Filters */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
                Step 3 · Filters
              </h3>
              <button
                type="button"
                onClick={addFilterRow}
                className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100"
              >
                <Plus className="h-3 w-3" />
                Add Filter
              </button>
            </div>
            {filters.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                No filters applied (returns all authorized workspace rows).
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {filters.map((flt, idx) => {
                  const spec =
                    activeSourceSpec.fields.find((f) => f.key === flt.field) ??
                    activeSourceSpec.fields[0];
                  return (
                    <div
                      key={idx}
                      className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2 text-xs"
                    >
                      <select
                        value={flt.field}
                        onChange={(e) => {
                          const nextField =
                            activeSourceSpec.fields.find(
                              (f) => f.key === e.target.value
                            ) ?? activeSourceSpec.fields[0];
                          setFilters((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? {
                                    field: nextField.key,
                                    operator: nextField.supportedOperators[0],
                                    value: '',
                                  }
                                : row
                            )
                          );
                        }}
                        className="rounded border border-slate-300 bg-white px-2 py-1"
                      >
                        {activeSourceSpec.fields.map((f) => (
                          <option key={f.key} value={f.key}>
                            {f.label}
                          </option>
                        ))}
                      </select>

                      <select
                        value={flt.operator}
                        onChange={(e) =>
                          setFilters((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    operator: e.target
                                      .value as CustomFilterOperator,
                                  }
                                : row
                            )
                          )
                        }
                        className="rounded border border-slate-300 bg-white px-2 py-1"
                      >
                        {spec.supportedOperators.map((op) => (
                          <option key={op} value={op}>
                            {op}
                          </option>
                        ))}
                      </select>

                      {flt.operator !== 'IS_EMPTY' &&
                        flt.operator !== 'IS_NOT_EMPTY' && (
                          <input
                            type={
                              flt.operator === 'DATE_RANGE' ? 'date' : 'text'
                            }
                            value={String(flt.value ?? '')}
                            onChange={(e) =>
                              setFilters((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? { ...row, value: e.target.value }
                                    : row
                                )
                              )
                            }
                            placeholder={
                              spec.enumValues
                                ? spec.enumValues.join(' / ')
                                : 'Value...'
                            }
                            className="flex-1 rounded border border-slate-300 bg-white px-2 py-1"
                          />
                        )}

                      {flt.operator === 'DATE_RANGE' && (
                        <input
                          type="date"
                          value={String(flt.valueTo ?? '')}
                          onChange={(e) =>
                            setFilters((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, valueTo: e.target.value }
                                  : row
                              )
                            )
                          }
                          className="rounded border border-slate-300 bg-white px-2 py-1"
                        />
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setFilters((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded border border-rose-200 bg-white p-1 text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Step 4 — Grouping & Sorting */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
                Step 4 · Grouping, Aggregations & Sorting
              </h3>
              <button
                type="button"
                onClick={addAggregationRow}
                className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100"
              >
                <Plus className="h-3 w-3" />
                Add Aggregation
              </button>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-3 text-xs">
              <div>
                <label className="mb-1 block font-medium text-slate-700">
                  Group By
                </label>
                <select
                  value={groupBy[0] ?? ''}
                  onChange={(e) =>
                    setGroupBy(e.target.value ? [e.target.value] : [])
                  }
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1.5"
                >
                  <option value="">No Grouping (Detail Rows)</option>
                  {activeSourceSpec.fields
                    .filter((f) => f.groupable)
                    .map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-medium text-slate-700">
                  Sort Field
                </label>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1.5"
                >
                  <option value="">Default</option>
                  {activeSourceSpec.fields
                    .filter((f) => selectedColumns.includes(f.key))
                    .map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-medium text-slate-700">
                  Direction
                </label>
                <select
                  value={sortOrder}
                  onChange={(e) =>
                    setSortOrder(e.target.value as 'ASC' | 'DESC')
                  }
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1.5"
                >
                  <option value="DESC">Descending</option>
                  <option value="ASC">Ascending</option>
                </select>
              </div>
            </div>

            {aggregations.length > 0 && (
              <div className="mt-3 space-y-1.5">
                {aggregations.map((agg, idx) => (
                  <div key={idx} className="flex items-center gap-2 text-xs">
                    <select
                      value={agg.op}
                      onChange={(e) =>
                        setAggregations((prev) =>
                          prev.map((a, i) =>
                            i === idx
                              ? { ...a, op: e.target.value as CustomAggregationOp }
                              : a
                          )
                        )
                      }
                      className="rounded border border-slate-300 bg-white px-2 py-1"
                    >
                      <option value="COUNT">COUNT</option>
                      <option value="SUM">SUM</option>
                      <option value="AVG">AVG</option>
                    </select>
                    <select
                      value={agg.field}
                      onChange={(e) =>
                        setAggregations((prev) =>
                          prev.map((a, i) =>
                            i === idx ? { ...a, field: e.target.value } : a
                          )
                        )
                      }
                      className="rounded border border-slate-300 bg-white px-2 py-1"
                    >
                      {activeSourceSpec.fields
                        .filter((f) => agg.op === 'COUNT' || f.aggregatable)
                        .map((f) => (
                          <option key={f.key} value={f.key}>
                            {f.label}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        setAggregations((prev) =>
                          prev.filter((_, i) => i !== idx)
                        )
                      }
                      className="rounded border border-rose-200 p-1 text-rose-600"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Step 6 — Save & Action Toolbar */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
              Step 5 & 6 · Run Preview, Export & Save Definition
            </h3>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 text-xs">
              <input
                type="text"
                value={reportName}
                onChange={(e) => setReportName(e.target.value)}
                placeholder="Saved report title..."
                className="rounded-lg border border-slate-300 px-3 py-1.5"
              />
              <input
                type="text"
                value={reportDescription}
                onChange={(e) => setReportDescription(e.target.value)}
                placeholder="Optional description..."
                className="rounded-lg border border-slate-300 px-3 py-1.5"
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isPending}
                onClick={() => runPreview(1)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                Preview Results
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {editingReportId ? 'Update Saved Report' : 'Save Report'}
              </button>
              {canExportReports && (
                <button
                  type="button"
                  disabled={exporting}
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </button>
              )}
              {preview && (
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print View
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Step 5 — Paginated Server Preview */}
      {isPending ? (
        <ExecutiveDashboardSkeleton />
      ) : !preview ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 shadow-sm print:hidden">
          <EmptyState
            title="Ready to preview custom query"
            description="Configure your data source, fields, filters, or grouping above and click Preview Results."
          />
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm print:border-0 print:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {reportName.trim() || `${activeSourceSpec.label} Preview`}
              </h3>
              <p className="text-xs text-slate-500">
                {preview.totalCount} total matching rows ·{' '}
                {preview.appliedFiltersCount} filters ·{' '}
                {preview.isGrouped ? 'Grouped' : 'Detail'} mode
              </p>
            </div>
            <span className="text-xs text-slate-500">
              Page {preview.page} of {preview.totalPages}
            </span>
          </div>

          {preview.rows.length === 0 ? (
            <div className="py-8">
              <EmptyState
                title="Zero matching records"
                description="No workspace records matched your selected filters."
              />
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    {preview.columns.map((c) => (
                      <th key={c.key} className="py-2 pr-3 font-medium">
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {preview.rows.map((r, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/70">
                      {preview.columns.map((c) => (
                        <td key={c.key} className="py-2 pr-3 text-slate-700">
                          {r[c.key] !== null && r[c.key] !== undefined
                            ? String(r[c.key])
                            : '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500 print:hidden">
                <span>Total rows: {preview.totalCount}</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={preview.page <= 1}
                    onClick={() => runPreview(preview.page - 1)}
                    className="rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={preview.page >= preview.totalPages}
                    onClick={() => runPreview(preview.page + 1)}
                    className="rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
