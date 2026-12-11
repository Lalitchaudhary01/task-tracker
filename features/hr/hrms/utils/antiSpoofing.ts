import type { LivenessTelemetryInput } from '../types';

export interface LandmarkPoint {
  x: number;
  y: number;
}

export interface AntiSpoofStepResult {
  live: boolean;
  reason: string;
  progress: number;
  challenge: 'CALIBRATING' | 'SMILE_OR_TURN' | 'PASSED' | 'SPOOF_LOCKED';
  motionScore: number;
  framesAnalyzed: number;
}

/**
 * Client-side motion and expression heuristic detector ported cleanly from source `antiSpoofing.js`.
 *
 * SECURITY BOUNDARY:
 * Client-side landmark movement heuristics prevent accidental static photos held directly to a webcam,
 * but they cannot be treated as cryptographic proof of liveness against a compromised browser client.
 */
export class ClientAntiSpoofDetector {
  private baselineSmileRatio: number | null = null;
  private baselineYawRatio: number | null = null;
  private calibrationFrames = 0;
  private framesAnalyzed = 0;
  private motionPasses = 0;
  private staticCount = 0;
  private lockedAsSpoof = false;
  private verified = false;
  private lastNoseTip: LandmarkPoint | null = null;

  reset(): void {
    this.baselineSmileRatio = null;
    this.baselineYawRatio = null;
    this.calibrationFrames = 0;
    this.framesAnalyzed = 0;
    this.motionPasses = 0;
    this.staticCount = 0;
    this.lockedAsSpoof = false;
    this.verified = false;
    this.lastNoseTip = null;
  }

  analyzeLandmarks(landmarks68: LandmarkPoint[]): AntiSpoofStepResult {
    if (!Array.isArray(landmarks68) || landmarks68.length < 68) {
      return {
        live: false,
        reason: 'Align your face inside the camera frame.',
        progress: 0,
        challenge: 'CALIBRATING',
        motionScore: 0,
        framesAnalyzed: this.framesAnalyzed,
      };
    }

    if (this.lockedAsSpoof) {
      return {
        live: false,
        reason: 'Static image detected — click Retry to start a fresh capture.',
        progress: 0,
        challenge: 'SPOOF_LOCKED',
        motionScore: 0,
        framesAnalyzed: this.framesAnalyzed,
      };
    }

    if (this.verified) {
      return {
        live: true,
        reason: 'Natural movement observed — capturing face match.',
        progress: 100,
        challenge: 'PASSED',
        motionScore: 100,
        framesAnalyzed: this.framesAnalyzed,
      };
    }

    this.framesAnalyzed += 1;

    const leftEyeOuter = landmarks68[36];
    const rightEyeOuter = landmarks68[45];
    const noseTip = landmarks68[30];
    const mouthLeft = landmarks68[48];
    const mouthRight = landmarks68[54];

    const eyeSpan = Math.hypot(
      rightEyeOuter.x - leftEyeOuter.x,
      rightEyeOuter.y - leftEyeOuter.y
    );
    if (eyeSpan < 5) {
      return {
        live: false,
        reason: 'Move slightly closer to the camera.',
        progress: 10,
        challenge: 'CALIBRATING',
        motionScore: 0,
        framesAnalyzed: this.framesAnalyzed,
      };
    }

    const mouthWidth = Math.hypot(
      mouthRight.x - mouthLeft.x,
      mouthRight.y - mouthLeft.y
    );
    const smileRatio = mouthWidth / eyeSpan;

    const distLeft = Math.hypot(noseTip.x - leftEyeOuter.x, noseTip.y - leftEyeOuter.y);
    const distRight = Math.hypot(noseTip.x - rightEyeOuter.x, noseTip.y - rightEyeOuter.y);
    const yawRatio = distLeft / Math.max(distRight, 1);

    if (this.calibrationFrames < 2) {
      this.calibrationFrames += 1;
      this.baselineSmileRatio =
        this.baselineSmileRatio === null
          ? smileRatio
          : (this.baselineSmileRatio + smileRatio) / 2;
      this.baselineYawRatio =
        this.baselineYawRatio === null
          ? yawRatio
          : (this.baselineYawRatio + yawRatio) / 2;
      this.lastNoseTip = noseTip;

      return {
        live: false,
        reason: `Calibrating camera (${this.calibrationFrames}/2)...`,
        progress: Math.round((this.calibrationFrames / 2) * 35),
        challenge: 'CALIBRATING',
        motionScore: 20,
        framesAnalyzed: this.framesAnalyzed,
      };
    }

    const smileDelta = Math.abs(smileRatio - (this.baselineSmileRatio ?? smileRatio));
    const yawDelta = Math.abs(yawRatio - (this.baselineYawRatio ?? yawRatio));
    const noseMove = this.lastNoseTip
      ? Math.hypot(noseTip.x - this.lastNoseTip.x, noseTip.y - this.lastNoseTip.y)
      : 0;
    this.lastNoseTip = noseTip;

    if (noseMove < 0.35 && smileDelta < 0.03 && yawDelta < 0.05) {
      this.staticCount += 1;
    } else {
      this.staticCount = Math.max(0, this.staticCount - 2);
    }

    if (this.staticCount > 80) {
      this.lockedAsSpoof = true;
      return {
        live: false,
        reason: 'No micro-movement detected for 80+ frames.',
        progress: 0,
        challenge: 'SPOOF_LOCKED',
        motionScore: 0,
        framesAnalyzed: this.framesAnalyzed,
      };
    }

    const smileTriggered = smileDelta > 0.06;
    const yawTriggered = yawDelta > 0.12;
    const naturalMotionTriggered = noseMove >= 1.1;

    if (smileTriggered || yawTriggered || naturalMotionTriggered) {
      this.motionPasses += 1;
    }

    const motionScore = Math.min(
      100,
      Math.round(((smileDelta / 0.06 + yawDelta / 0.12) / 2) * 100)
    );

    if (this.motionPasses >= 2) {
      this.verified = true;
      return {
        live: true,
        reason: 'Movement challenge completed.',
        progress: 100,
        challenge: 'PASSED',
        motionScore: Math.max(80, motionScore),
        framesAnalyzed: this.framesAnalyzed,
      };
    }

    return {
      live: false,
      reason: 'Please smile gently or turn your head slightly.',
      progress: 40 + this.motionPasses * 25,
      challenge: 'SMILE_OR_TURN',
      motionScore,
      framesAnalyzed: this.framesAnalyzed,
    };
  }

  toTelemetry(clientConfidence?: number): LivenessTelemetryInput {
    return {
      framesAnalyzed: this.framesAnalyzed,
      motionScore: this.verified ? 85 : Math.min(80, this.motionPasses * 30),
      challengeType: 'SMILE_OR_TURN',
      challengeObserved: this.verified,
      clientConfidence,
    };
  }
}

/**
 * Formats client-submitted telemetry as an informational audit note.
 * Explicitly avoids trusting any raw client boolean as security proof.
 */
export function summarizeClientLivenessTelemetry(
  telemetry?: LivenessTelemetryInput | null
): string {
  if (!telemetry) {
    return 'NO_CLIENT_TELEMETRY';
  }
  const status = telemetry.challengeObserved ? 'CLIENT_MOTION_OBSERVED' : 'CLIENT_MOTION_UNCONFIRMED';
  return `${status};frames=${telemetry.framesAnalyzed};motion=${Math.round(telemetry.motionScore)}`;
}
