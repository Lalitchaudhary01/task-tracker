'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import {
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { triggerBrowserFileDownload } from '@/lib/utils';
import {
  completeMandatoryTotpUnlockAction,
  confirmMandatoryTotpEnrollmentAction,
  restartMandatoryTotpEnrollmentAction,
} from '../actions/totp.actions';
import type {
  CompleteVaultUnlockDTO,
  TotpEnrollmentSetupDTO,
} from '../types';

interface MandatoryTotpEnrollmentCardProps {
  initialSetup: TotpEnrollmentSetupDTO;
  initialChallengeExpiresAt: number;
  userEmail: string;
  onUnlockCompleted: (unlockData: CompleteVaultUnlockDTO) => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function MandatoryTotpEnrollmentCard({
  initialSetup,
  initialChallengeExpiresAt,
  userEmail,
  onUnlockCompleted,
  onSignOut,
}: MandatoryTotpEnrollmentCardProps) {
  const [step, setStep] = useState<'scan' | 'recovery_codes'>('scan');
  const [setup, setSetup] = useState<TotpEnrollmentSetupDTO>(initialSetup);
  const [challengeExpiresAt, setChallengeExpiresAt] = useState<number>(
    initialChallengeExpiresAt
  );
  const [challengeRemainingSecs, setChallengeRemainingSecs] = useState<number>(() =>
    Math.max(0, initialChallengeExpiresAt - Math.floor(Date.now() / 1000))
  );
  const [totpWindowSecs, setTotpWindowSecs] = useState<number>(
    () => 30 - (Math.floor(Date.now() / 1000) % 30)
  );

  const [otpCode, setOtpCode] = useState('');
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [savedCodesAck, setSavedCodesAck] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);

  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [refreshingSetup, setRefreshingSetup] = useState(false);
  const [finishingUnlock, setFinishingUnlock] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const tick = () => {
      const nowSec = Math.floor(Date.now() / 1000);
      setTotpWindowSecs(30 - (nowSec % 30));
      setChallengeRemainingSecs(Math.max(0, challengeExpiresAt - nowSec));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [challengeExpiresAt]);

  const handleCopySecret = async () => {
    try {
      await navigator.clipboard.writeText(setup.manualSecret);
      setCopiedSecret(true);
      window.setTimeout(() => setCopiedSecret(false), 1800);
    } catch {
      setError('Unable to copy secret key automatically. Select and copy it manually.');
    }
  };

  const handleRefreshQr = async () => {
    setError('');
    setRefreshingSetup(true);
    try {
      const res = await restartMandatoryTotpEnrollmentAction();
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setSetup(res.data.setup);
      setChallengeExpiresAt(res.data.challengeExpiresAt);
      setOtpCode('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to regenerate QR setup.'
      );
    } finally {
      setRefreshingSetup(false);
    }
  };

  const handleVerifyAndEnable = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setError('Enter the 6-digit code shown in your authenticator app.');
      return;
    }

    setVerifyingOtp(true);
    try {
      const res = await confirmMandatoryTotpEnrollmentAction({
        code: otpCode.trim(),
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setOtpCode('');
      setRecoveryCodes(res.data.recoveryCodes);
      setChallengeExpiresAt(res.data.challengeExpiresAt);
      setSavedCodesAck(false);
      setStep('recovery_codes');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to verify Authenticator OTP.'
      );
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleDownloadRecoveryCodes = () => {
    if (recoveryCodes.length === 0) return;
    const text = [
      'ArthoVista Password Manager — Single-Use Authenticator Recovery Codes',
      `Account: ${userEmail}`,
      `Generated: ${new Date().toISOString()}`,
      'Store these codes offline in a secure location. Each code can be used once.',
      'Note: These codes only replace the 6-digit Authenticator OTP step; they do not reset a forgotten Master Password or Secret Key (use your AVREC-... Vault Recovery Key for that).',
      '',
      ...recoveryCodes.map((c, idx) => `${String(idx + 1).padStart(2, '0')}. ${c}`),
    ].join('\n');
    triggerBrowserFileDownload(
      text,
      `arthovista-totp-recovery-codes-${new Date().toISOString().slice(0, 10)}.txt`,
      'text/plain;charset=utf-8'
    );
  };

  const handleContinueToVault = async () => {
    setError('');
    if (!savedCodesAck) {
      setError(
        'Confirm that you have safely saved your recovery codes before accessing the vault.'
      );
      return;
    }

    setFinishingUnlock(true);
    try {
      const res = await completeMandatoryTotpUnlockAction();
      if (!res.ok) {
        setError(res.error);
        return;
      }
      await onUnlockCompleted(res.data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to complete vault unlock after Authenticator setup.'
      );
    } finally {
      setFinishingUnlock(false);
    }
  };

  const handleSignOutClick = async () => {
    setSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="mx-auto max-w-[600px] rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-[#635BDB]">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800">
              {step === 'scan'
                ? 'Mandatory MFA Setup · Step 1 of 2'
                : 'Mandatory MFA Setup · Step 2 of 2'}
            </span>
            <h2 className="mt-1.5 text-base font-semibold text-slate-900">
              Secure Your Password Manager
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 leading-relaxed">
              Authenticator setup is required before you can access your vault.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={signingOut}
          onClick={() => void handleSignOutClick()}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60"
        >
          <LogOut className="h-3.5 w-3.5" />
          {signingOut ? 'Signing out...' : 'Sign Out'}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
        >
          {error}
        </div>
      )}

      {challengeRemainingSecs === 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            This setup session has expired. Sign out or re-enter your Master Password and Secret Key to continue.
          </span>
        </div>
      )}

      {step === 'scan' ? (
        <form onSubmit={handleVerifyAndEnable} className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs text-slate-600 space-y-1">
            <p className="font-semibold text-slate-800">
              How to set up Google Authenticator (RFC 6238)
            </p>
            <ol className="list-decimal pl-4 space-y-0.5 text-[11px]">
              <li>Install or open Google Authenticator (or Authy / 1Password) on your phone.</li>
              <li>Scan the QR code below or tap &quot;Copy Key&quot; to enter the Base32 secret manually.</li>
              <li>Enter the current 6-digit verification code and click &quot;Verify &amp; Enable&quot;.</li>
            </ol>
          </div>

          <div className="flex flex-col items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row">
            <div className="shrink-0 rounded-xl border border-slate-200 bg-white p-2.5 shadow-2xs">
              <Image
                src={setup.qrCodeDataUrl}
                alt="Google Authenticator Setup QR Code"
                width={164}
                height={164}
                unoptimized
              />
            </div>

            <div className="min-w-0 flex-1 space-y-2.5 text-xs">
              <div>
                <p className="font-semibold text-slate-900">
                  Manual Base32 Setup Key
                </p>
                <p className="text-[11px] text-slate-500">
                  Account: {setup.accountEmail}
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono text-[11px] text-slate-900 break-all select-all">
                {setup.manualSecret}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopySecret()}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copiedSecret ? (
                    <Check className="h-3 w-3 text-emerald-600" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copiedSecret ? 'Copied Key' : 'Copy Key'}
                </button>

                <a
                  href={setup.otpAuthUri}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 text-[11px] font-medium text-[#5249C9] hover:bg-indigo-100/70"
                >
                  <ExternalLink className="h-3 w-3" />
                  Open Authenticator App
                </a>

                <button
                  type="button"
                  disabled={refreshingSetup || verifyingOtp}
                  onClick={() => void handleRefreshQr()}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-60"
                >
                  <RefreshCw className="h-3 w-3" />
                  {refreshingSetup ? 'Refreshing...' : 'New QR'}
                </button>
              </div>

              <p className="text-[10px] text-slate-400">
                {setup.algorithm} · {setup.digits} digits · {setup.period}s · &quot;Open Authenticator App&quot; works on supported mobile devices; desktop browsers should scan the QR code.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="mandatory-totp-otp-input"
                className="font-medium text-slate-700"
              >
                6-Digit Verification Code <span className="text-rose-500">*</span>
              </label>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 tabular-nums">
                <Clock className="h-3 w-3 text-[#635BDB]" />
                Next code in {totpWindowSecs}s
              </span>
            </div>

            <input
              id="mandatory-totp-otp-input"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              autoFocus
              autoComplete="one-time-code"
              value={otpCode}
              onChange={(e) =>
                setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
              }
              placeholder="000000"
              className="h-11 w-full rounded-[10px] border border-slate-200 px-3 text-center font-mono text-lg tracking-[0.4em] text-slate-900 placeholder:text-slate-300 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
            />

            <div className="h-1 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full bg-[#635BDB] transition-all duration-1000"
                style={{ width: `${Math.round((totpWindowSecs / 30) * 100)}%` }}
              />
            </div>

            <p className="text-[11px] text-slate-400 tabular-nums">
              Setup session expires in{' '}
              {Math.floor(challengeRemainingSecs / 60)}:
              {String(challengeRemainingSecs % 60).padStart(2, '0')}
            </p>
          </div>

          <button
            type="submit"
            disabled={verifyingOtp || otpCode.length !== 6 || challengeRemainingSecs === 0}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#5249C9] disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4" />
            {verifyingOtp ? 'Verifying OTP & Enabling MFA...' : 'Verify & Enable'}
          </button>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong>Save these single-use Authenticator recovery codes now.</strong> They are
              displayed once and can replace your 6-digit authenticator OTP if you lose your phone
              (they do not reset a forgotten Master Password or Secret Key).
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-900">
            {recoveryCodes.map((code) => (
              <div
                key={code}
                className="rounded border border-slate-200 bg-white px-2.5 py-1.5 text-center select-all"
              >
                {code}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(recoveryCodes.join('\n'));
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
              {copiedCodes ? 'Copied All Codes' : 'Copy Codes'}
            </button>
            <button
              type="button"
              onClick={handleDownloadRecoveryCodes}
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
                if (e.target.checked) setError('');
              }}
              className="mt-0.5 rounded border-slate-300"
            />
            <span>
              I have securely saved these recovery codes and understand they will not be shown again.
            </span>
          </label>

          <button
            type="button"
            disabled={finishingUnlock || !savedCodesAck || challengeRemainingSecs === 0}
            onClick={() => void handleContinueToVault()}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#5249C9] disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4" />
            {finishingUnlock ? 'Unlocking Encrypted Vault...' : 'Continue to Vault'}
          </button>
        </div>
      )}
    </div>
  );
}
