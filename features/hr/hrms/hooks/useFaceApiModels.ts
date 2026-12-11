'use client';

import { useCallback, useState } from 'react';

export interface FaceDetectionOutput {
  descriptor: number[];
  landmarks68: Array<{ x: number; y: number }>;
  confidence: number;
}

interface FaceApiRuntime {
  nets: {
    tinyFaceDetector: { loadFromUri: (uri: string) => Promise<void> };
    faceLandmark68Net: { loadFromUri: (uri: string) => Promise<void> };
    faceRecognitionNet: { loadFromUri: (uri: string) => Promise<void> };
  };
  TinyFaceDetectorOptions: new (opts?: {
    inputSize?: number;
    scoreThreshold?: number;
  }) => unknown;
  detectSingleFace: (
    input: HTMLVideoElement,
    options: unknown
  ) => {
    withFaceLandmarks: () => {
      withFaceDescriptor: () => Promise<
        | {
            detection?: { score?: number; box?: { width?: number; height?: number } };
            landmarks?: { positions?: Array<{ x: number; y: number }> };
            descriptor?: Float32Array | number[];
          }
        | undefined
      >;
    };
  };
  detectAllFaces?: (
    input: HTMLVideoElement,
    options: unknown
  ) => {
    withFaceLandmarks: () => {
      withFaceDescriptors: () => Promise<
        Array<{
          detection?: { score?: number; box?: { width?: number; height?: number } };
          landmarks?: { positions?: Array<{ x: number; y: number }> };
          descriptor?: Float32Array | number[];
        }>
      >;
    };
  };
}

const LOCAL_FACE_API_SRC = '/face-api/face-api.js';
const CDN_FACE_API_SRC =
  'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.14/dist/face-api.js';

let cachedRuntimePromise: Promise<FaceApiRuntime> | null = null;
let cachedRuntimeInstance: FaceApiRuntime | null = null;

async function loadScriptTag(src: string): Promise<void> {
  if (typeof window === 'undefined') {
    throw new Error('Face recognition only runs in a browser context.');
  }
  const win = window as unknown as { faceapi?: FaceApiRuntime };
  if (win.faceapi) return;

  await new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[data-hrms-faceapi="${src}"]`
    );
    if (existing) {
      existing.remove();
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.dataset.hrmsFaceapi = src;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(new Error(`Unable to load face-api browser runtime from ${src}`));
    };
    document.head.appendChild(script);
  });
}

async function loadFaceApiScriptWithLocalPreference(): Promise<FaceApiRuntime> {
  const globalWin = window as unknown as { faceapi?: FaceApiRuntime };
  if (!globalWin.faceapi) {
    // Prefer locally self-hosted bundle under public/face-api/ before falling back to CDN.
    try {
      await loadScriptTag(LOCAL_FACE_API_SRC);
    } catch {
      await loadScriptTag(CDN_FACE_API_SRC);
    }
  }
  const faceapi = globalWin.faceapi;
  if (!faceapi) {
    throw new Error('Face recognition library failed to initialize.');
  }
  return faceapi;
}

async function initFaceApi(): Promise<FaceApiRuntime> {
  if (!cachedRuntimePromise) {
    cachedRuntimePromise = (async () => {
      const faceapi = await loadFaceApiScriptWithLocalPreference();
      const modelUri = '/models';
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(modelUri),
        faceapi.nets.faceLandmark68Net.loadFromUri(modelUri),
        faceapi.nets.faceRecognitionNet.loadFromUri(modelUri),
      ]);
      cachedRuntimeInstance = faceapi;
      return faceapi;
    })().catch((err) => {
      cachedRuntimePromise = null;
      cachedRuntimeInstance = null;
      throw err;
    });
  }
  return cachedRuntimePromise;
}

export function useFaceApiModels() {
  const [modelsReady, setModelsReady] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);

  const ensureModelsLoaded = useCallback(async (): Promise<FaceApiRuntime | null> => {
    if (cachedRuntimeInstance) {
      return cachedRuntimeInstance;
    }
    setLoadingModels(true);
    setModelError(null);
    try {
      const api = await initFaceApi();
      setModelsReady(true);
      return api;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to load biometric face models.';
      setModelError(msg);
      return null;
    } finally {
      setLoadingModels(false);
    }
  }, []);

  const detectSingleFace = useCallback(
    async (videoEl: HTMLVideoElement): Promise<FaceDetectionOutput | null> => {
      const api = cachedRuntimeInstance ?? (await ensureModelsLoaded());
      if (!api) return null;

      const options = new api.TinyFaceDetectorOptions({
        inputSize: 224,
        scoreThreshold: 0.45,
      });

      let result:
        | {
            detection?: { score?: number; box?: { width?: number; height?: number } };
            landmarks?: { positions?: Array<{ x: number; y: number }> };
            descriptor?: Float32Array | number[];
          }
        | undefined;

      if (typeof api.detectAllFaces === 'function') {
        const all = await api
          .detectAllFaces(videoEl, options)
          .withFaceLandmarks()
          .withFaceDescriptors();
        if (all.length > 0) {
          // Pick the largest (closest foreground) face so background bystanders are ignored
          result = all.reduce((best, cur) => {
            const bestArea =
              (best.detection?.box?.width ?? 0) * (best.detection?.box?.height ?? 0);
            const curArea =
              (cur.detection?.box?.width ?? 0) * (cur.detection?.box?.height ?? 0);
            return curArea > bestArea ? cur : best;
          });
        }
      } else {
        result = await api
          .detectSingleFace(videoEl, options)
          .withFaceLandmarks()
          .withFaceDescriptor();
      }

      if (!result || !result.descriptor || !result.landmarks?.positions) {
        return null;
      }

      return {
        descriptor: Array.from(result.descriptor),
        landmarks68: result.landmarks.positions.map((pt) => ({ x: pt.x, y: pt.y })),
        confidence: Number((result.detection?.score ?? 0.9).toFixed(3)),
      };
    },
    [ensureModelsLoaded]
  );

  return {
    modelsReady,
    loadingModels,
    modelError,
    ensureModelsLoaded,
    detectSingleFace,
  };
}
