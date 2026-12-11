'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { useFaceApiModels } from '../../hooks/useFaceApiModels';
import { ClientAntiSpoofDetector } from '../../utils/antiSpoofing';
import type { LivenessTelemetryInput } from '../../types';

interface FaceCaptureModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  onCaptured: (payload: {
    descriptor: number[];
    telemetry: LivenessTelemetryInput;
  }) => void;
}

export function FaceCaptureModal({
  open,
  onClose,
  title = 'Biometric Face Check',
  onCaptured,
}: FaceCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<ClientAntiSpoofDetector>(new ClientAntiSpoofDetector());
  const onCapturedRef = useRef(onCaptured);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCapturedRef.current = onCaptured;
    onCloseRef.current = onClose;
  }, [onCaptured, onClose]);

  const { ensureModelsLoaded, detectSingleFace, loadingModels, modelError } =
    useFaceApiModels();

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('Initializing camera...');
  const [progress, setProgress] = useState(0);
  const [spoofLocked, setSpoofLocked] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const resetChallenge = useCallback(() => {
    detectorRef.current.reset();
    setSpoofLocked(false);
    setProgress(0);
    setStatusMessage('Look at the camera and smile or turn slightly...');
  }, []);

  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }

    let cancelled = false;
    let timerId: number | undefined;
    detectorRef.current.reset();

    async function start() {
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
        setSpoofLocked(false);
        setCameraError(null);
        setProgress(5);
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setStatusMessage('Align face inside the frame...');

        const loop = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            const detection = await detectSingleFace(videoRef.current);
            if (cancelled) return;
            if (detection) {
              const step = detectorRef.current.analyzeLandmarks(detection.landmarks68);
              setStatusMessage(step.reason);
              setProgress(step.progress);
              if (step.challenge === 'SPOOF_LOCKED') {
                setSpoofLocked(true);
                return;
              }
              if (step.live) {
                const telemetry = detectorRef.current.toTelemetry(detection.confidence);
                stopCamera();
                onCapturedRef.current({ descriptor: detection.descriptor, telemetry });
                onCloseRef.current();
                return;
              }
            } else {
              setStatusMessage('No face detected yet — center your face in good lighting.');
            }
          } catch {
            // Skip frame errors while video stream warms up
          }
          if (!cancelled) {
            timerId = window.setTimeout(loop, 320);
          }
        };

        timerId = window.setTimeout(loop, 400);
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof DOMException && err.name === 'NotAllowedError'
              ? 'Camera permission denied. Enable webcam access in browser settings and retry.'
              : err instanceof Error
                ? err.message
                : 'Webcam unavailable.';
          setCameraError(msg);
        }
      }
    }

    void start();

    return () => {
      cancelled = true;
      if (timerId) window.clearTimeout(timerId);
      stopCamera();
    };
  }, [open, ensureModelsLoaded, detectSingleFace, stopCamera]);

  return (
    <Modal
      open={open}
      onClose={() => {
        stopCamera();
        onCloseRef.current();
      }}
      title={title}
      subtitle="Live webcam capture compares your 128-D face descriptor server-side against your enrolled profile."
      maxWidth="max-w-lg"
    >
      <div className="space-y-4">
        <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-950 aspect-video flex items-center justify-center">
          <video
            ref={videoRef}
            muted
            playsInline
            className="h-full w-full object-cover -scale-x-100"
          />
          {!cameraError && !modelError && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-44 w-36 rounded-full border-2 border-dashed border-white/75 shadow-inner" />
            </div>
          )}
          {(cameraError || modelError) && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/90 p-5 text-center text-white">
              <ShieldAlert className="h-8 w-8 text-rose-400 mb-2" />
              <p className="text-xs font-medium">{cameraError || modelError}</p>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-medium text-slate-700">
              {progress >= 100 ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <Camera className="h-4 w-4 text-[#635BDB]" />
              )}
              {loadingModels ? 'Loading neural recognition weights...' : statusMessage}
            </span>
            <span className="font-semibold text-slate-500 tabular-nums">{progress}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-[#635BDB] transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        {spoofLocked && (
          <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            <span>Static frame lock triggered. Hold live motion and retry.</span>
            <button
              type="button"
              onClick={resetChallenge}
              className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2.5 py-1 font-medium text-white hover:bg-amber-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        )}

        <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
          Security Notice: Webcam landmark motion checks run locally in your browser to deter casual static-photo use. Server-side verification matches descriptors safely without exposing biometric templates.
        </p>
      </div>
    </Modal>
  );
}
