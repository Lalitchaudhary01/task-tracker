'use client';

import React, { useEffect, useState } from 'react';
import { Check, Copy, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { accessExternalShareAction } from '../actions/sharing.actions';
import { decryptExternalShareSnapshot } from '../lib/crypto';
import type { DecryptedVaultPayload } from '../types';

export function ExternalShareViewer({ token }: { token: string }) {
  const [secretFragment, setSecretFragment] = useState<string>('');
  const [requiresEmail, setRequiresEmail] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [payload, setPayload] = useState<DecryptedVaultPayload | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    const frag =
      typeof window !== 'undefined' ? window.location.hash.replace(/^#/, '') : '';

    Promise.resolve().then(async () => {
      if (!active) return;
      setSecretFragment(frag);
      if (!frag) {
        setLoading(false);
        setError('Missing decryption secret in URL fragment (#...).');
        return;
      }

      const res = await accessExternalShareAction({ token });
      if (!active) return;
      if (!res.ok) {
        setLoading(false);
        setError(res.error);
        return;
      }
      if (res.data.requiresEmail) {
        setRequiresEmail(true);
        setLoading(false);
        return;
      }
      try {
        const decrypted = await decryptExternalShareSnapshot(res.data, token, frag);
        setPayload(decrypted);
      } catch {
        setError('Unable to decrypt shared item. The link fragment may be invalid.');
      } finally {
        setLoading(false);
      }
    });

    return () => {
      active = false;
    };
  }, [token]);

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    const res = await accessExternalShareAction({
      token,
      recipientEmail: emailInput.trim(),
    });
    if (!res.ok) {
      setLoading(false);
      setError(res.error);
      return;
    }
    try {
      const decrypted = await decryptExternalShareSnapshot(
        res.data,
        token,
        secretFragment
      );
      setRequiresEmail(false);
      setPayload(decrypted);
    } catch {
      setError('Decryption failed. Check your full share URL.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#F8F9FB] p-4">
      <div className="w-full max-w-[480px] rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-[#635BDB]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-slate-900">
              ArthoVista Encrypted Share
            </h1>
            <p className="text-xs text-slate-500">
              End-to-end encrypted snapshot decrypted locally in your browser.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="py-8 text-center text-xs text-slate-500">
            Fetching & decrypting shared item...
          </div>
        ) : error ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-700">
            {error}
          </div>
        ) : requiresEmail ? (
          <form onSubmit={handleVerifyEmail} className="space-y-3">
            <p className="text-xs text-slate-600">
              This share link is restricted to an authorized recipient email address.
            </p>
            <input
              type="email"
              required
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="Enter recipient email"
              className="h-10 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
            />
            <button
              type="submit"
              className="h-10 w-full rounded-[10px] bg-[#635BDB] text-xs font-semibold text-white hover:bg-[#5249C9]"
            >
              Verify & Decrypt
            </button>
          </form>
        ) : payload ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
              <div className="text-sm font-semibold text-slate-900">{payload.title}</div>
              {payload.username && (
                <div className="text-xs text-slate-600">
                  Username: <span className="font-medium text-slate-900">{payload.username}</span>
                </div>
              )}
              {payload.url && (
                <div className="text-xs text-slate-600 break-all">URL: {payload.url}</div>
              )}
              {(payload.password || payload.apiSecret || payload.content) && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <span className="font-mono text-xs text-slate-900 break-all">
                    {revealed
                      ? payload.password || payload.apiSecret || payload.content
                      : '••••••••••••'}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setRevealed((v) => !v)}
                      aria-label="Toggle secret"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-500"
                    >
                      {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const val = payload.password || payload.apiSecret || payload.content || '';
                        await navigator.clipboard.writeText(val);
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 1800);
                      }}
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-xs font-medium text-slate-700"
                    >
                      {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              )}
              {payload.notes && (
                <div className="text-xs text-slate-600 whitespace-pre-wrap">{payload.notes}</div>
              )}
            </div>
            <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
              <Lock className="h-3 w-3" />
              <span>Original vault remains isolated and private.</span>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
