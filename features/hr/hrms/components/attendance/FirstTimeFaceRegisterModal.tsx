'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Loader2,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { useFaceApiModels } from '../../hooks/useFaceApiModels';
import { registerMyFirstFaceAction } from '../../actions/attendance/biometric.actions';
import {
  BIOMETRIC_CONSENT_DISCLOSURE,
  BIOMETRIC_CONSENT_POLICY_VERSION,
} from '../../config';
import type { BiometricStatusDTO } from '../../types';

interface FirstTimeFaceRegisterModalProps {
  open: boolean;
  snapshotStorageConfigured: boolean;
  onClose: () => void;
  onRegistered: (status: BiometricStatusDTO) => void;
}

const TARGET_FRAMES = 5;

export function FirstTimeFaceRegisterModal({
  open,
  snapshotStorageConfigured,
  onClose,
  onRegistered,
}: FirstTimeFaceRegisterModalProps) {
  const consentId = useId();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  const onRegisteredRef = useRef(onRegistered);

  useEffect(() => {
    onCloseRef.current = onClose;
    onRegisteredRef.current = onRegistered;
  }, [onClose, onRegistered]);

  const { ensureModelsLoaded, detectSingleFace, loadingModels, modelError } =
    useFaceApiModels();

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [descriptors, setDescriptors] = useState<number[][]>([]);
  const [snapshotUrl, setSnapshotUrl] = useState('');
  const [acceptConsent, setAcceptConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(
    'Allow camera access, align your face in the circle, and click Start Face Scan.'
  );
  const [error, setError] = useState<string | null>(null);

  const stopCameraTracks = useCallback(() => {
    if (scanTimerRef.current) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    if (!open) {
      stopCameraTracks();
      return;
    }

    let cancelled = false;

    async function initCamera() {
      try {
        if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
          throw new Error('Webcam access is unavailable in this browser context.');
        }

        const [, stream] = await Promise.all([
          ensureModelsLoaded(),
          navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
            audio: false,
          }),
        ]);
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraError(null);
        setCameraActive(true);
        setFeedback('Camera active. Center your face inside the circle and click Start Face Scan.');
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof DOMException && err.name === 'NotAllowedError'
              ? 'Camera permission denied. Allow webcam access in browser settings and retry.'
              : err instanceof Error
                ? err.message
                : 'Unable to initialize camera.';
          setCameraError(msg);
        }
      }
    }

    void initCamera();

    return () => {
      cancelled = true;
      stopCameraTracks();
    };
  }, [open, ensureModelsLoaded, stopCameraTracks]);

  const startBurstCapture = () => {
    if (!cameraActive || !videoRef.current || capturing) return;
    if (scanTimerRef.current) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }

    setError(null);
    setDescriptors([]);
    setSnapshotUrl('');
    setProgress(0);
    setCapturing(true);
    setFeedback('Scanning face geometry... Look straight and move slightly.');

    const collected: number[][] = [];
    let capturedSnap = '';

    scanTimerRef.current = window.setInterval(async () => {
      if (!videoRef.current) return;
      try {
        const detection = await detectSingleFace(videoRef.current);
        if (!detection) {
          setFeedback('Hold steady — center your face inside the ring.');
          return;
        }

        if (!capturedSnap && snapshotStorageConfigured && videoRef.current.videoWidth > 0) {
          const canvas = document.createElement('canvas');
          canvas.width = 240;
          canvas.height = 180;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
            capturedSnap = canvas.toDataURL('image/jpeg', 0.72);
            setSnapshotUrl(capturedSnap);
          }
        }

        collected.push(detection.descriptor);
        const pct = Math.min(100, Math.round((collected.length / TARGET_FRAMES) * 100));
        setProgress(pct);
        setDescriptors([...collected]);
        setFeedback(
          `Capturing face samples: ${collected.length}/${TARGET_FRAMES} (${pct}%)`
        );

        if (collected.length >= TARGET_FRAMES) {
          if (scanTimerRef.current) {
            window.clearInterval(scanTimerRef.current);
            scanTimerRef.current = null;
          }
          setCapturing(false);
          setFeedback('Face scan complete! Accept privacy consent below and click Register Face.');
        }
      } catch {
        // Ignore transient warm-up frame error
      }
    }, 200);
  };

  const resetScan = () => {
    if (scanTimerRef.current) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    setCapturing(false);
    setDescriptors([]);
    setSnapshotUrl('');
    setProgress(0);
    setError(null);
    setFeedback('Reset. Center your face inside the circle and click Start Face Scan.');
  };

  const handleSave = async () => {
    if (descriptors.length < 3) {
      setError('Please complete the face scan first (minimum 3 samples).');
      return;
    }
    if (!acceptConsent) {
      setError('Please accept the biometric privacy consent checkbox first.');
      return;
    }

    setSaving(true);
    setError(null);
    const res = await registerMyFirstFaceAction({
      acceptConsent: true,
      descriptors,
      ...(snapshotStorageConfigured && snapshotUrl
        ? { referenceSnapshotDataUrl: snapshotUrl }
        : {}),
    });
    setSaving(false);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    stopCameraTracks();
    onRegisteredRef.current(res.data);
    onCloseRef.current();
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        stopCameraTracks();
        onCloseRef.current();
      }}
      title="First-Time Face Registration"
      subtitle="Register your face once so only your live face can mark your Check-In and Check-Out."
      maxWidth="max-w-lg"
    >
      <div className="space-y-4">
        {(error || modelError) && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error || modelError}</span>
          </div>
        )}

        <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
          <video
            ref={videoRef}
            muted
            playsInline
            className="h-full w-full -scale-x-100 object-cover"
          />
          {cameraActive && !cameraError && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div
                className={`h-48 w-48 rounded-full border-2 border-dashed transition-colors ${
                  descriptors.length >= TARGET_FRAMES
                    ? 'border-emerald-400 shadow-[0_0_24px_rgba(52,211,153,0.45)]'
                    : capturing
                      ? 'border-sky-400'
                      : 'border-white/70'
                }`}
              />
            </div>
          )}
          {cameraError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/95 p-5 text-center text-white">
              <Camera className="mb-2 h-8 w-8 text-rose-400" />
              <p className="text-xs font-medium">{cameraError}</p>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-medium text-slate-700">
              {loadingModels ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#635BDB]" />
              ) : descriptors.length >= TARGET_FRAMES ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <Camera className="h-3.5 w-3.5 text-[#635BDB]" />
              )}
              {loadingModels ? 'Loading facial engine...' : feedback}
            </span>
            <span className="font-semibold text-slate-500 tabular-nums">{progress}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-[#635BDB] transition-all duration-200"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <ShieldCheck className="h-4 w-4 text-[#635BDB]" />
            Biometric Privacy Notice ({BIOMETRIC_CONSENT_POLICY_VERSION})
          </div>
          <p className="text-[11px] leading-relaxed text-slate-600">
            {BIOMETRIC_CONSENT_DISCLOSURE}
          </p>
          <label
            htmlFor={consentId}
            className="flex cursor-pointer items-start gap-2 pt-1 text-xs font-medium text-slate-800"
          >
            <input
              id={consentId}
              type="checkbox"
              checked={acceptConsent}
              onChange={(e) => setAcceptConsent(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-[#635BDB]"
            />
            <span>
              I consent to registering my encrypted facial template for attendance verification.
              Once registered, only HR/Admin can reset it.
            </span>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {descriptors.length > 0 && (
            <button
              type="button"
              onClick={resetScan}
              disabled={capturing || saving}
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Re-scan
            </button>
          )}
          {descriptors.length < TARGET_FRAMES ? (
            <button
              type="button"
              disabled={!cameraActive || loadingModels || capturing}
              onClick={startBurstCapture}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-50"
            >
              {capturing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Scanning ({descriptors.length}/{TARGET_FRAMES})...
                </>
              ) : (
                <>
                  <Camera className="h-3.5 w-3.5" />
                  Start Face Scan ({TARGET_FRAMES} Frames)
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled={saving || !acceptConsent}
              onClick={() => void handleSave()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {saving ? 'Registering...' : 'Save & Register Face'}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
