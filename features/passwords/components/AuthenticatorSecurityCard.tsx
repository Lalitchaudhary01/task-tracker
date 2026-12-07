'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { cn, formatTimestamp, triggerBrowserFileDownload } from '@/lib/utils';
import {
  beginTotpEnrollmentAction,
  confirmTotpEnrollmentAction,
  getTotpSecurityStatusAction,
  regenerateTotpRecoveryCodesAction,
} from '../actions/totp.actions';
import { deriveUnlockMaterials } from '../lib/crypto';
import type {
  TotpEnrollmentSetupDTO,
  TotpSecurityStatusDTO,
  VaultKdfParams,
} from '../types';

interface AuthenticatorSecurityCardProps {
  kdfParams: VaultKdfParams | null;
  onNotify: (title: string, variant?: 'default' | 'success' | 'danger') => void;
  onTotpStatusChanged?: (enabled: boolean) => void;
  autoStartEnrollSeq?: number;
}

export function AuthenticatorSecurityCard({
  kdfParams,
  onNotify,
  onTotpStatusChanged,
  autoStartEnrollSeq = 0,
}: AuthenticatorSecurityCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const onNotifyRef = useRef(onNotify);
  const onTotpStatusChangedRef = useRef(onTotpStatusChanged);
  const handledEnrollSeqRef = useRef(0);

  useEffect(() => {
    onNotifyRef.current = onNotify;
  }, [onNotify]);

  useEffect(() => {
    onTotpStatusChangedRef.current = onTotpStatusChanged;
  }, [onTotpStatusChanged]);

  const [status, setStatus] = useState<TotpSecurityStatusDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusError, setStatusError] = useState('');
  const [busy, setBusy] = useState(false);

  // Inline Enrollment / Re-enrollment Flow state
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [enrollLoading, setEnrollLoading] = useState(false);
  const [enrollStep, setEnrollStep] = useState<
    'reauth' | 'scan' | 'recovery_codes'
  >('scan');
  const [enrollSetup, setEnrollSetup] = useState<TotpEnrollmentSetupDTO | null>(
    null
  );
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [confirmOtp, setConfirmOtp] = useState('');
  const [generatedCodes, setGeneratedCodes] = useState<string[]>([]);
  const [savedCodesAck, setSavedCodesAck] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);
  const [enrollError, setEnrollError] = useState('');

  // Re-auth inputs for re-enrollment / disable / regenerate
  const [authMaster, setAuthMaster] = useState('');
  const [authSecretKey, setAuthSecretKey] = useState('');
  const [authUseRecovery, setAuthUseRecovery] = useState(false);
  const [authOtp, setAuthOtp] = useState('');
  const [authRecoveryCode, setAuthRecoveryCode] = useState('');

  // Regenerate recovery codes modal
  const [regenOpen, setRegenOpen] = useState(false);
  const [regenError, setRegenError] = useState('');

  const clearReauthInputs = useCallback(() => {
    setAuthMaster('');
    setAuthSecretKey('');
    setAuthOtp('');
    setAuthRecoveryCode('');
    setAuthUseRecovery(false);
  }, []);

  const loadStatus = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) {
      setLoading(true);
    }
    setStatusError('');
    try {
      const res = await getTotpSecurityStatusAction();
      if (res.ok) {
        setStatus(res.data);
        onTotpStatusChangedRef.current?.(res.data.isEnabled);
      } else {
        setStatusError(res.error);
        onNotifyRef.current(res.error, 'danger');
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Failed to load Authenticator security status.';
      setStatusError(msg);
      onNotifyRef.current(msg, 'danger');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadStatus();
    });
    return () => {
      active = false;
    };
  }, [loadStatus]);

  const deriveAuthProofOrThrow = async (): Promise<string> => {
    if (!kdfParams) {
      throw new Error('Vault KDF parameters unavailable.');
    }
    if (!authMaster || !authSecretKey.trim()) {
      throw new Error('Enter your current Master Password and Secret Key.');
    }
    const { authProof } = await deriveUnlockMaterials({
      masterPassword: authMaster,
      secretKey: authSecretKey,
      saltB64: kdfParams.salt,
      memoryKiB: kdfParams.memoryKiB,
      iterations: kdfParams.iterations,
      parallelism: kdfParams.parallelism,
    });
    return authProof;
  };

  const handleOpenEnrollment = useCallback(
    async (statusOverride?: TotpSecurityStatusDTO | null) => {
      const currentStatus = statusOverride ?? status;
      setEnrollError('');
      setEnrollSetup(null);
      setConfirmOtp('');
      setGeneratedCodes([]);
      setSavedCodesAck(false);
      clearReauthInputs();

      if (currentStatus?.isEnabled) {
        setEnrollStep('reauth');
        setEnrollOpen(true);
        return;
      }

      setEnrollStep('scan');
      setEnrollOpen(true);
      setEnrollLoading(true);
      setBusy(true);
      try {
        const res = await beginTotpEnrollmentAction();
        if (!res.ok) {
          setEnrollError(res.error);
          onNotifyRef.current(res.error, 'danger');
          return;
        }
        setEnrollSetup(res.data);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to start Authenticator setup.';
        setEnrollError(msg);
        onNotifyRef.current(msg, 'danger');
      } finally {
        setEnrollLoading(false);
        setBusy(false);
      }
    },
    [clearReauthInputs, status]
  );

  useEffect(() => {
    if (
      loading ||
      autoStartEnrollSeq <= 0 ||
      autoStartEnrollSeq <= handledEnrollSeqRef.current
    ) {
      return;
    }

    let active = true;
    const seq = autoStartEnrollSeq;
    const currentStatus = status;
    const isEnrollOpen = enrollOpen;

    Promise.resolve().then(() => {
      if (!active) return;
      handledEnrollSeqRef.current = seq;
      cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      if (currentStatus && !currentStatus.isEnabled && !isEnrollOpen) {
        void handleOpenEnrollment(currentStatus);
      }
    });

    return () => {
      active = false;
    };
  }, [autoStartEnrollSeq, enrollOpen, handleOpenEnrollment, loading, status]);

  const handleReauthStartReenroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnrollError('');
    setBusy(true);
    try {
      const authProof = await deriveAuthProofOrThrow();
      const res = await beginTotpEnrollmentAction({
        authProof,
        ...(authUseRecovery
          ? { recoveryCode: authRecoveryCode.trim() }
          : { code: authOtp.trim() }),
      });
      if (!res.ok) {
        setEnrollError(res.error);
        return;
      }
      clearReauthInputs();
      setEnrollSetup(res.data);
      setEnrollStep('scan');
    } catch (err) {
      setEnrollError(
        err instanceof Error ? err.message : 'Verification failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnrollError('');
    if (!/^\d{6}$/.test(confirmOtp.trim())) {
      setEnrollError('Enter the 6-digit code shown in your authenticator app.');
      return;
    }
    setBusy(true);
    const res = await confirmTotpEnrollmentAction({ code: confirmOtp.trim() });
    setBusy(false);
    if (!res.ok) {
      setEnrollError(res.error);
      return;
    }
    setConfirmOtp('');
    setEnrollSetup(null);
    setGeneratedCodes(res.data.recoveryCodes);
    setSavedCodesAck(false);
    setEnrollStep('recovery_codes');
    onTotpStatusChangedRef.current?.(true);
    await loadStatus({ silent: true });
    onNotifyRef.current('Authenticator MFA enabled cleanly.', 'success');
  };

  const handleRegenerateCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegenError('');
    if (!/^\d{6}$/.test(authOtp.trim())) {
      setRegenError('Enter your current 6-digit authenticator code.');
      return;
    }
    setBusy(true);
    try {
      const authProof = await deriveAuthProofOrThrow();
      const res = await regenerateTotpRecoveryCodesAction({
        authProof,
        code: authOtp.trim(),
      });
      if (!res.ok) {
        setRegenError(res.error);
        return;
      }
      clearReauthInputs();
      setRegenOpen(false);
      setGeneratedCodes(res.data.recoveryCodes);
      setSavedCodesAck(false);
      setEnrollStep('recovery_codes');
      setEnrollOpen(true);
      await loadStatus({ silent: true });
      onNotifyRef.current('New recovery codes generated. Previous codes invalidated.', 'success');
    } catch (err) {
      setRegenError(err instanceof Error ? err.message : 'Failed to regenerate codes.');
    } finally {
      setBusy(false);
    }
  };

  const handleCloseEnrollModal = () => {
    if (enrollStep === 'recovery_codes' && !savedCodesAck) {
      setEnrollError('Confirm that you have safely saved these recovery codes before closing.');
      return;
    }
    setEnrollOpen(false);
    setEnrollLoading(false);
    setEnrollSetup(null);
    setGeneratedCodes([]);
    setConfirmOtp('');
    setEnrollError('');
    clearReauthInputs();
  };

  const downloadRecoveryCodesFile = () => {
    if (generatedCodes.length === 0) return;
    const text = [
      'ArthoVista Vault - Single-Use Authenticator Recovery Codes',
      `Generated: ${new Date().toISOString()}`,
      'Keep these codes offline in a secure location. Each code works once.',
      '',
      ...generatedCodes.map((c, idx) => `${String(idx + 1).padStart(2, '0')}. ${c}`),
    ].join('\n');
    triggerBrowserFileDownload(
      text,
      `arthovista-totp-recovery-codes-${new Date().toISOString().slice(0, 10)}.txt`,
      'text/plain;charset=utf-8'
    );
  };

  return (
    <div
      ref={cardRef}
      className="rounded-xl border border-slate-200 bg-white p-4 space-y-3.5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-[#635BDB]">
            <Smartphone className="h-4 w-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Authenticator Security (TOTP MFA)
              </h3>
              {loading && !status ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                  Checking...
                </span>
              ) : status ? (
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                    status.isEnabled
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-slate-100 text-slate-600'
                  )}
                >
                  {status.isEnabled ? 'Mandatory 2FA Active' : 'Enrollment Required'}
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Authenticator MFA (RFC 6238 6-digit TOTP) is mandatory after Master Password
              &amp; Secret Key on every vault unlock.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!loading && !status?.isEnabled && !enrollOpen && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleOpenEnrollment()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#635BDB] px-3 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-60"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Enable Authenticator
            </button>
          )}

          {status?.isEnabled && !enrollOpen && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleOpenEnrollment()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Replace Authenticator
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  clearReauthInputs();
                  setRegenError('');
                  setRegenOpen(true);
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Regenerate Codes
              </button>
            </>
          )}
        </div>
      </div>

      {statusError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
        >
          <span>{statusError}</span>
          <button
            type="button"
            onClick={() => void loadStatus()}
            className="rounded border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
          >
            Retry
          </button>
        </div>
      )}

      {!loading && status && !status.encryptionConfigured && (
        <div className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">Server TOTP Configuration Required</p>
              <p className="mt-0.5 text-[11px]">
                {status.configurationError ||
                  'TOTP_ENCRYPTION_KEY environment variable must be configured on the server before enabling Authenticator MFA.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadStatus()}
            className="rounded border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-50"
          >
            Re-check
          </button>
        </div>
      )}

      {!loading && status?.isEnabled && !enrollOpen && (
        <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2.5 text-xs sm:grid-cols-3">
          <div>
            <p className="text-[11px] text-slate-400">Enrolled</p>
            <p className="font-medium text-slate-800">
              {status.enrolledAt ? formatTimestamp(status.enrolledAt) : '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">Last Successful Verification</p>
            <p className="font-medium text-slate-800">
              {status.lastVerifiedAt ? formatTimestamp(status.lastVerifiedAt) : 'Never'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">Unused Recovery Codes</p>
            <p
              className={cn(
                'font-semibold tabular-nums',
                status.remainingRecoveryCodes <= 2 ? 'text-amber-700' : 'text-slate-800'
              )}
            >
              {status.remainingRecoveryCodes} / {status.totalRecoveryCodes} remaining
            </p>
          </div>
        </div>
      )}

      {/* Inline Setup / Re-enroll / Single-Use Recovery Codes Panel */}
      {enrollOpen && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center rounded-full border border-indigo-200 bg-white px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#5249C9]">
                {enrollStep === 'recovery_codes'
                  ? 'Step 2 of 2 · Save Recovery Codes'
                  : enrollStep === 'reauth'
                    ? 'Authorize Replacement'
                    : 'Step 1 of 2 · Scan & Verify OTP'}
              </span>
              <h4 className="mt-1.5 text-sm font-semibold text-slate-900">
                {enrollStep === 'recovery_codes'
                  ? 'Save Your Recovery Codes'
                  : enrollStep === 'reauth'
                    ? 'Authorize Authenticator Replacement'
                    : 'Set Up Authenticator App'}
              </h4>
              <p className="mt-0.5 text-xs text-slate-600">
                {enrollStep === 'recovery_codes'
                  ? 'These single-use codes are shown once. Store them safely offline before closing.'
                  : enrollStep === 'reauth'
                    ? 'Verify Master Password, Secret Key, and current MFA before generating a new secret.'
                    : 'Scan the QR code with Google Authenticator or enter the Base32 key manually, then verify your 6-digit code.'}
              </p>
            </div>
            {enrollStep !== 'recovery_codes' && (
              <button
                type="button"
                onClick={handleCloseEnrollModal}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
            )}
          </div>

          {enrollError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
            >
              {enrollError}
            </div>
          )}

          {enrollStep === 'scan' && enrollLoading && (
            <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3.5 py-4 text-xs text-slate-600">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-[#635BDB]" />
              Generating QR code and encrypted TOTP setup key...
            </div>
          )}

          {enrollStep === 'scan' && !enrollLoading && !enrollSetup && (
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleOpenEnrollment()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#635BDB] px-3 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-60"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Setup
              </button>
            </div>
          )}

          {enrollStep === 'reauth' && (
            <form onSubmit={handleReauthStartReenroll} className="space-y-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="password"
                  value={authMaster}
                  onChange={(e) => setAuthMaster(e.target.value)}
                  placeholder="Current Master Password"
                  className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 text-xs"
                />
                <input
                  type="text"
                  value={authSecretKey}
                  onChange={(e) => setAuthSecretKey(e.target.value)}
                  placeholder="Secret Key (AV1-...)"
                  className="h-9 rounded-[10px] border border-slate-200 bg-white px-3 font-mono text-xs"
                />
              </div>

              {!authUseRecovery ? (
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={authOtp}
                  onChange={(e) =>
                    setAuthOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  placeholder="Current 6-digit Authenticator OTP"
                  className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 font-mono text-sm tracking-widest"
                />
              ) : (
                <input
                  type="text"
                  value={authRecoveryCode}
                  onChange={(e) => setAuthRecoveryCode(e.target.value)}
                  placeholder="Recovery Code (XXXX-XXXX-XXXX)"
                  className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 font-mono text-xs uppercase"
                />
              )}

              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setAuthUseRecovery((v) => !v)}
                  className="text-[11px] font-medium text-[#635BDB] hover:underline"
                >
                  {authUseRecovery
                    ? 'Use 6-digit Authenticator code instead'
                    : 'Lost authenticator? Use a Recovery Code'}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-60"
                >
                  {busy ? 'Verifying...' : 'Continue to QR Setup'}
                </button>
              </div>
            </form>
          )}

          {enrollStep === 'scan' && enrollSetup && (
            <form onSubmit={handleConfirmEnrollment} className="space-y-4">
              <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row">
                <div className="shrink-0 rounded-lg border border-slate-200 bg-white p-2">
                  <Image
                    src={enrollSetup.qrCodeDataUrl}
                    alt="Authenticator QR Code"
                    width={156}
                    height={156}
                    unoptimized
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-2 text-xs">
                  <p className="font-semibold text-slate-900">
                    Can&apos;t scan? Enter key manually
                  </p>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono text-[11px] text-slate-800 break-all select-all">
                    {enrollSetup.manualSecret}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-500">
                      {enrollSetup.algorithm} · {enrollSetup.digits} digits ·{' '}
                      {enrollSetup.period}s
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(
                          enrollSetup.manualSecret
                        );
                        setCopiedSecret(true);
                        window.setTimeout(() => setCopiedSecret(false), 1800);
                      }}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {copiedSecret ? (
                        <Check className="h-3 w-3 text-emerald-600" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {copiedSecret ? 'Copied' : 'Copy Key'}
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="totp-enroll-confirm-code"
                  className="mb-1.5 block text-xs font-medium text-slate-700"
                >
                  Enter the 6-digit verification code from your app
                </label>
                <input
                  id="totp-enroll-confirm-code"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  autoFocus
                  value={confirmOtp}
                  onChange={(e) =>
                    setConfirmOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  placeholder="000000"
                  className="h-10 w-full rounded-[10px] border border-slate-200 bg-white px-3 text-center font-mono text-base tracking-[0.35em] text-slate-900 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={handleCloseEnrollModal}
                  className="inline-flex h-9 items-center rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || confirmOtp.length !== 6}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-60"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {busy ? 'Verifying...' : 'Verify & Enable'}
                </button>
              </div>
            </form>
          )}

          {enrollStep === 'recovery_codes' && (
            <div className="space-y-3.5">
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Each recovery code can be used once to unlock your vault if you lose
                  access to your authenticator device. They cannot be viewed again after
                  closing.
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-3 font-mono text-xs text-slate-900">
                {generatedCodes.map((code) => (
                  <div
                    key={code}
                    className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-center select-all"
                  >
                    {code}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(generatedCodes.join('\n'));
                    setCopiedCodes(true);
                    window.setTimeout(() => setCopiedCodes(false), 1800);
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copiedCodes ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedCodes ? 'Copied All' : 'Copy Codes'}
                </button>
                <button
                  type="button"
                  onClick={downloadRecoveryCodesFile}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download .txt
                </button>
              </div>

              <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={savedCodesAck}
                  onChange={(e) => {
                    setSavedCodesAck(e.target.checked);
                    if (e.target.checked) setEnrollError('');
                  }}
                  className="mt-0.5 rounded border-slate-300"
                />
                <span>
                  I have securely saved these recovery codes and understand they will not
                  be shown again.
                </span>
              </label>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleCloseEnrollModal}
                  className="inline-flex h-9 items-center rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white hover:bg-[#5249C9]"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Regenerate Recovery Codes Modal */}
      <Modal
        open={regenOpen}
        onClose={() => {
          clearReauthInputs();
          setRegenError('');
          setRegenOpen(false);
        }}
        title="Regenerate Recovery Codes"
        subtitle="Previous recovery codes will be immediately invalidated."
        maxWidth="460px"
      >
        <form onSubmit={handleRegenerateCodes} className="space-y-3">
          {regenError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
            >
              {regenError}
            </div>
          )}
          <input
            type="password"
            value={authMaster}
            onChange={(e) => setAuthMaster(e.target.value)}
            placeholder="Current Master Password"
            className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-xs"
          />
          <input
            type="text"
            value={authSecretKey}
            onChange={(e) => setAuthSecretKey(e.target.value)}
            placeholder="Secret Key (AV1-...)"
            className="h-9 w-full rounded-[10px] border border-slate-200 px-3 font-mono text-xs"
          />
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={authOtp}
            onChange={(e) =>
              setAuthOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
            }
            placeholder="Current 6-digit Authenticator OTP"
            className="h-9 w-full rounded-[10px] border border-slate-200 px-3 font-mono text-sm tracking-widest"
          />
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                clearReauthInputs();
                setRegenOpen(false);
              }}
              className="inline-flex h-9 items-center rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-60"
            >
              {busy ? 'Generating...' : 'Regenerate Codes'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
