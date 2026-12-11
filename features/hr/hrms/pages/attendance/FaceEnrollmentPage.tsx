'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Clock,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { DataTable, type ColumnDef } from '@/components/common/DataTable';
import { PaginationBar } from '@/components/common/PaginationBar';
import type { HrAccessContextDTO } from '@/features/hr/types';
import { HrmsStatCard } from '../../components/shared/HrmsStatCard';
import { useFaceApiModels } from '../../hooks/useFaceApiModels';
import {
  enrollBiometricAction,
  listBiometricStatusesAction,
  resetBiometricAction,
  withdrawBiometricConsentAction,
} from '../../actions/attendance/biometric.actions';
import { HRMS_DEFAULT_PAGE_SIZE } from '../../config';
import type { BiometricStatusDTO } from '../../types';

export function FaceEnrollmentPage({
  employeeId = '',
}: {
  context: HrAccessContextDTO;
  employeeId?: string;
}) {
  const selectEmployeeId = useId();
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(employeeId);
  const [roster, setRoster] = useState<BiometricStatusDTO[]>([]);
  const [rosterTotal, setRosterTotal] = useState(0);
  const [summary, setSummary] = useState({
    totalCount: 0,
    completedCount: 0,
    pendingCount: 0,
  });
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'COMPLETED'>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(HRMS_DEFAULT_PAGE_SIZE);
  const [search, setSearch] = useState('');
  const [samples, setSamples] = useState<number[][]>([]);
  const [snapshotUrl, setSnapshotUrl] = useState<string>('');
  const [cameraActive, setCameraActive] = useState(false);
  const [autoScanning, setAutoScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const autoScanTimerRef = useRef<number | null>(null);
  const { ensureModelsLoaded, detectSingleFace, loadingModels, modelError } =
    useFaceApiModels();

  const loadRoster = useCallback(async () => {
    const res = await listBiometricStatusesAction({
      search: search || undefined,
      enrollmentStatus: statusFilter,
      page,
      pageSize,
    });
    if (res.ok) {
      setRoster(res.data.items);
      setRosterTotal(res.data.total);
      setSummary(res.data.summary);
      if (
        res.data.items.length > 0 &&
        !res.data.items.some((r) => r.userId === selectedEmployeeId)
      ) {
        setSelectedEmployeeId(res.data.items[0].userId);
      }
    } else {
      setBanner({ type: 'error', text: res.error });
    }
  }, [page, pageSize, search, selectedEmployeeId, statusFilter]);

  useEffect(() => {
    let active = true;
    void listBiometricStatusesAction({
      search: search || undefined,
      enrollmentStatus: statusFilter,
      page,
      pageSize,
    }).then((res) => {
      if (!active) return;
      if (res.ok) {
        setRoster(res.data.items);
        setRosterTotal(res.data.total);
        setSummary(res.data.summary);
        if (
          res.data.items.length > 0 &&
          !res.data.items.some((r) => r.userId === selectedEmployeeId)
        ) {
          setSelectedEmployeeId(res.data.items[0].userId);
        }
      } else {
        setBanner({ type: 'error', text: res.error });
      }
    });
    return () => {
      active = false;
    };
  }, [page, pageSize, search, selectedEmployeeId, statusFilter]);

  const stopCamera = () => {
    if (autoScanTimerRef.current) {
      window.clearInterval(autoScanTimerRef.current);
      autoScanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setAutoScanning(false);
    setCameraActive(false);
  };

  useEffect(() => stopCamera, []);

  const startCamera = async () => {
    setBanner(null);
    try {
      const [, stream] = await Promise.all([
        ensureModelsLoaded(),
        navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        }),
      ]);
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to start webcam.',
      });
    }
  };

  const captureSample = async () => {
    if (!videoRef.current || !cameraActive) return;
    setBanner(null);
    const detected = await detectSingleFace(videoRef.current);
    if (!detected) {
      setBanner({
        type: 'error',
        text: 'No single face detected cleanly. Face the camera with even lighting and retry.',
      });
      return;
    }

    setSamples((prev) => [...prev.slice(-4), detected.descriptor]);

    if (!snapshotUrl && videoRef.current.videoWidth > 0) {
      const canvas = document.createElement('canvas');
      canvas.width = 240;
      canvas.height = 180;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
        setSnapshotUrl(canvas.toDataURL('image/jpeg', 0.72));
      }
    }
  };

  const startAutoScan = () => {
    if (!videoRef.current || !cameraActive || autoScanning) return;
    setBanner(null);
    setSamples([]);
    setAutoScanning(true);
    const collected: number[][] = [];
    let snapCaptured = Boolean(snapshotUrl);

    if (autoScanTimerRef.current) {
      window.clearInterval(autoScanTimerRef.current);
    }

    autoScanTimerRef.current = window.setInterval(async () => {
      if (!videoRef.current) return;
      try {
        const detected = await detectSingleFace(videoRef.current);
        if (!detected) return;
        collected.push(detected.descriptor);
        setSamples([...collected]);

        if (!snapCaptured && videoRef.current.videoWidth > 0) {
          const canvas = document.createElement('canvas');
          canvas.width = 240;
          canvas.height = 180;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
            setSnapshotUrl(canvas.toDataURL('image/jpeg', 0.72));
            snapCaptured = true;
          }
        }

        if (collected.length >= 5) {
          if (autoScanTimerRef.current) {
            window.clearInterval(autoScanTimerRef.current);
            autoScanTimerRef.current = null;
          }
          setAutoScanning(false);
          setBanner({
            type: 'success',
            text: 'Captured 5 face samples cleanly. Click Save Enrollment to register.',
          });
        }
      } catch {
        // Ignore transient warm-up frame error
      }
    }, 180);
  };

  const handleSaveEnrollment = async () => {
    if (!selectedEmployeeId || samples.length === 0) return;
    setSaving(true);
    setBanner(null);
    const res = await enrollBiometricAction({
      targetUserId: selectedEmployeeId,
      descriptors: samples,
      ...(currentStatus?.snapshotStorageConfigured && snapshotUrl
        ? { referenceSnapshotDataUrl: snapshotUrl }
        : {}),
    });
    setSaving(false);
    if (!res.ok) {
      setBanner({ type: 'error', text: res.error });
      return;
    }
    setBanner({
      type: 'success',
      text: `Enrolled ${res.data.descriptorCount} biometric sample(s) for ${res.data.employeeName}.`,
    });
    setSamples([]);
    setSnapshotUrl('');
    stopCamera();
    await loadRoster();
  };

  const handleReset = async (userId: string) => {
    const res = await resetBiometricAction(userId);
    if (!res.ok) {
      setBanner({ type: 'error', text: res.error });
      return;
    }
    setBanner({
      type: 'success',
      text: `Cleared biometric enrollment for ${res.data.employeeName}.`,
    });
    await loadRoster();
  };

  const handleWithdrawConsent = async (userId: string) => {
    const res = await withdrawBiometricConsentAction(userId);
    if (!res.ok) {
      setBanner({ type: 'error', text: res.error });
      return;
    }
    setBanner({
      type: 'success',
      text: `Withdrew biometric consent and purged data for ${res.data.employeeName}.`,
    });
    await loadRoster();
  };

  const currentStatus = roster.find((r) => r.userId === selectedEmployeeId) ?? null;

  const rosterCols: ColumnDef<BiometricStatusDTO>[] = [
    {
      key: 'employee',
      header: 'User & Role',
      render: (r) => (
        <div>
          <div className="font-medium text-slate-900">{r.employeeName}</div>
          <div className="text-[11px] text-slate-500">
            <span className="font-semibold text-[#5249C9]">{r.roleName}</span> ·{' '}
            {r.employeeCode ?? '—'} · {r.departmentName ?? 'Unassigned'}
          </div>
        </div>
      ),
    },
    {
      key: 'consent',
      header: 'Consent',
      render: (r) =>
        r.consentAccepted ? (
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
            Accepted ({r.consentPolicyVersion ?? 'v1'})
          </span>
        ) : (
          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
            Consent Pending
          </span>
        ),
    },
    {
      key: 'status',
      header: 'Registration Status',
      render: (r) =>
        r.enrolled ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
            <ShieldCheck className="h-3 w-3" />
            Completed ({r.descriptorCount})
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
            <ShieldAlert className="h-3 w-3" />
            Pending
          </span>
        ),
    },
    {
      key: 'enrolledAt',
      header: 'Last Updated',
      render: (r) => (
        <span className="text-xs text-slate-600 tabular-nums">
          {r.enrolledAt ? r.enrolledAt.slice(0, 10) : '—'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setSelectedEmployeeId(r.userId);
              setSamples([]);
            }}
            className="rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
          >
            Select
          </button>
          {r.enrolled && (
            <button
              type="button"
              onClick={() => void handleReset(r.userId)}
              className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
            >
              <Trash2 className="h-3 w-3" />
              Reset
            </button>
          )}
          {(r.consentAccepted || r.enrolled) && (
            <button
              type="button"
              onClick={() => void handleWithdrawConsent(r.userId)}
              className="rounded-md border border-amber-200 px-2 py-1 text-[11px] font-medium text-amber-700 hover:bg-amber-50"
            >
              Withdraw
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-[1300px] space-y-5">
      <PageHeader
        title="Admin Face Registration & Biometric Roster"
        subtitle="Track completed vs pending face registrations across all roles and enroll new users from the Admin console."
        actions={
          <Link
            href="/hr/attendance"
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Attendance
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <HrmsStatCard
          label="Total Active Roles / Users"
          value={summary.totalCount}
          hint="All active workspace members"
          icon={<Users className="h-4 w-4 text-[#635BDB]" />}
        />
        <HrmsStatCard
          label="Completed Registrations"
          value={summary.completedCount}
          hint="Face biometrics saved & ready"
          icon={<CheckCircle2 className="h-4 w-4 text-emerald-600" />}
        />
        <HrmsStatCard
          label="Pending Registrations"
          value={summary.pendingCount}
          hint="Remaining users awaiting scan"
          icon={<Clock className="h-4 w-4 text-amber-600" />}
        />
      </div>

      {banner && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            banner.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
          }`}
        >
          {banner.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4 lg:col-span-5">
          <div>
            <label
              htmlFor={selectEmployeeId}
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Target Employee
            </label>
            <select
              id={selectEmployeeId}
              value={selectedEmployeeId}
              onChange={(e) => {
                setSelectedEmployeeId(e.target.value);
                setSamples([]);
              }}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
            >
              {roster.map((emp) => (
                <option key={emp.userId} value={emp.userId}>
                  {emp.employeeName} {emp.employeeCode ? `(${emp.employeeCode})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-950 aspect-video flex items-center justify-center">
            <video
              ref={videoRef}
              muted
              playsInline
              className="h-full w-full object-cover -scale-x-100"
            />
            {!cameraActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center text-slate-300 p-4">
                <Camera className="h-8 w-8 mb-2 text-slate-400" />
                <p className="text-xs">Start webcam to capture 3–5 face samples</p>
              </div>
            )}
          </div>

          {modelError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {modelError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {!cameraActive ? (
              <button
                type="button"
                onClick={() => void startCamera()}
                disabled={loadingModels}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
              >
                <Camera className="h-3.5 w-3.5" />
                {loadingModels ? 'Loading Models...' : 'Start Camera'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={autoScanning || samples.length >= 5}
                  onClick={startAutoScan}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#635BDB] px-3.5 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
                >
                  {autoScanning ? `Scanning (${samples.length}/5)...` : 'Auto-Scan (5 Frames)'}
                </button>
                <button
                  type="button"
                  disabled={autoScanning}
                  onClick={() => void captureSample()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Capture Single ({samples.length}/5)
                </button>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="inline-flex h-9 items-center rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Stop Camera
                </button>
              </>
            )}

            <button
              type="button"
              disabled={samples.length === 0 || saving}
              onClick={() => void handleSaveEnrollment()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Enrollment'}
            </button>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 space-y-1">
            <div>
              <strong>Current Profile:</strong>{' '}
              {currentStatus?.enrolled
                ? `Enrolled (${currentStatus.descriptorCount} vectors, encrypted ${currentStatus.encryptionKeyVersion ?? 'v1'})`
                : 'Not yet enrolled'}
            </div>
            <p className="text-slate-500">
              Security Boundary: Descriptors are AES-256-GCM encrypted at rest and reference
              snapshots are stored in private storage outside PostgreSQL.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              All Users &amp; Roles — Face Registration Roster
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center rounded-lg bg-slate-100 p-0.5 text-xs">
                {(['ALL', 'PENDING', 'COMPLETED'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => {
                      setStatusFilter(tab);
                      setPage(1);
                    }}
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                      statusFilter === tab
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab === 'ALL'
                      ? `All (${summary.totalCount})`
                      : tab === 'PENDING'
                        ? `Pending (${summary.pendingCount})`
                        : `Completed (${summary.completedCount})`}
                  </button>
                ))}
              </div>
              <input
                type="search"
                placeholder="Search user or code..."
                aria-label="Search biometric employee roster"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="h-8 w-48 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
              />
            </div>
          </div>
          <DataTable
            data={roster}
            columns={rosterCols}
            keyExtractor={(r) => r.userId}
          />
          <PaginationBar
            page={page}
            pageSize={pageSize}
            total={rosterTotal}
            itemLabel="employees"
            onPageChange={setPage}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
          />
        </div>
      </div>
    </div>
  );
}
