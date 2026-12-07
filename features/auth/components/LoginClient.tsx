'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Briefcase,
  Code2,
  Eye,
  EyeOff,
  Landmark,
  Lock,
  Mail,
  Megaphone,
  Server,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { ToastContainer } from '@/components/common/ToastContainer';
import {
  getAuthStatusAction,
  registerDepartmentUserAction,
  registerFirstAdminAction,
  type AuthSessionStatus,
} from '@/features/auth/actions/auth.actions';
import type { LoginRole } from '@/types';
import { cn } from '@/lib/utils';

const LOGIN_ROLES: Array<{
  role: LoginRole;
  label: string;
  hint: string;
  titlePlaceholder: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    role: 'Admin',
    label: 'Admin',
    hint: 'Full governance, projects, tasks & team controls',
    titlePlaceholder: 'Workspace Administrator',
    icon: ShieldCheck,
  },
  {
    role: 'IT',
    label: 'IT',
    hint: 'Engineering deliverables, boards & assigned tasks',
    titlePlaceholder: 'e.g., Software Engineer',
    icon: Code2,
  },
  {
    role: 'Marketing',
    label: 'Marketing',
    hint: 'Campaign workflows, deadlines & deliverables',
    titlePlaceholder: 'e.g., Growth Marketer',
    icon: Megaphone,
  },
  {
    role: 'Operation',
    label: 'Operation',
    hint: 'Daily operations, delivery coordination & workflows',
    titlePlaceholder: 'e.g., Operations Coordinator',
    icon: Briefcase,
  },
  {
    role: 'Backend',
    label: 'Backend',
    hint: 'APIs, database services, DevOps & system tasks',
    titlePlaceholder: 'e.g., Backend Engineer',
    icon: Server,
  },
  {
    role: 'Finance',
    label: 'Finance',
    hint: 'Budgets, billing, invoicing & financial reports',
    titlePlaceholder: 'e.g., Finance Analyst',
    icon: Landmark,
  },
];

function getSafeNextPath(): string {
  if (typeof window === 'undefined') return '/dashboard';
  const raw = new URLSearchParams(window.location.search).get('next');
  if (
    raw &&
    (raw.startsWith('/dashboard') ||
      raw.startsWith('/admin') ||
      raw.startsWith('/finance') ||
      raw.startsWith('/hr') ||
      raw.startsWith('/analytics'))
  ) {
    return raw;
  }
  return '/dashboard';
}

export function LoginClient({
  initialStatus,
}: {
  initialStatus?: AuthSessionStatus;
} = {}) {
  const router = useRouter();
  const {
    authReady,
    isAuthenticated,
    loginWithCredentials,
    pushToast,
  } = useWorkspace();

  const [selectedRole, setSelectedRole] = useState<LoginRole>('Admin');
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [roleTitle, setRoleTitle] = useState('Workspace Administrator');
  const [departmentTitle, setDepartmentTitle] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [setupMode, setSetupMode] = useState(() =>
    Boolean(initialStatus && initialStatus.dbReady && !initialStatus.hasAnyUsers)
  );
  const [dbError, setDbError] = useState(() => initialStatus?.dbError ?? '');

  const supportsSelfSignUp = selectedRole !== 'Admin';
  const isDepartmentSignUp = !setupMode && supportsSelfSignUp && authMode === 'signup';

  useEffect(() => {
    if (authReady && isAuthenticated) {
      router.replace(getSafeNextPath());
    }
  }, [authReady, isAuthenticated, router]);

  useEffect(() => {
    const nextPath = getSafeNextPath();
    router.prefetch(nextPath);
    if (initialStatus) return;

    let active = true;
    getAuthStatusAction()
      .then((status) => {
        if (!active) return;
        if (!status.dbReady && status.dbError) {
          setDbError(status.dbError);
        } else {
          setDbError('');
          if (status.authenticated) {
            router.replace(nextPath);
            return;
          }
          if (!status.hasAnyUsers) {
            setSetupMode(true);
            setSelectedRole('Admin');
          }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [initialStatus, router]);

  const handleSelectRole = (role: LoginRole) => {
    setSelectedRole(role);
    if (role === 'Admin') {
      setAuthMode('signin');
    }
    setError('');
    setSuccessMessage('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMessage('');
    setSubmitting(true);

    if (setupMode) {
      const res = await registerFirstAdminAction({
        name,
        email,
        password,
        roleTitle,
      });
      setSubmitting(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.replace(getSafeNextPath());
      return;
    }

    if (isDepartmentSignUp) {
      const res = await registerDepartmentUserAction({
        name,
        email,
        password,
        loginRole: selectedRole,
        roleTitle: departmentTitle,
      });
      setSubmitting(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }

      const registeredEmail = res.data.user.email;
      setEmail(registeredEmail);
      setPassword('');
      setName('');
      setDepartmentTitle('');
      setAuthMode('signin');
      setSuccessMessage(
        `Account registered for ${registeredEmail}. Sign in below using your ${selectedRole} credentials.`
      );
      pushToast({
        title: `${selectedRole} account created`,
        description: `You can now sign in as ${registeredEmail}.`,
        variant: 'success',
      });
      return;
    }

    const res = await loginWithCredentials(email, password, selectedRole);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error ?? 'Invalid login credentials.');
      return;
    }
    router.replace(getSafeNextPath());
  };

  const activeRoleMeta = LOGIN_ROLES.find((r) => r.role === selectedRole);

  return (
    <div className="min-h-dvh bg-[#F8F9FB] flex flex-col items-center justify-center px-3 py-8 sm:px-4 sm:py-10">
      <div className="w-full max-w-[460px]">
        {/* Brand Mark */}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-xs">
            <Image
              src="/arthovista-logo.png"
              alt="ArthoVista"
              width={36}
              height={36}
              priority
              className="h-full w-full object-contain"
            />
          </div>
          <h1 className="text-lg font-semibold tracking-tight text-slate-900">
            {setupMode
              ? 'Set up ArthoVista Admin'
              : isDepartmentSignUp
                ? `Sign up for ${selectedRole}`
                : 'Sign in to ArthoVista'}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {setupMode
              ? 'No workspace accounts found yet. Create the initial Administrator account.'
              : isDepartmentSignUp
                ? `Register your ${selectedRole} workspace account first, then sign in with your credentials.`
                : 'Select your role and enter your workspace credentials'}
          </p>
        </div>

        {/* Single Centered Form Card */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          {dbError && (
            <div
              role="status"
              className="mb-4 rounded-[10px] border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] text-amber-800 space-y-1"
            >
              <div>
                <strong>Database connection required:</strong> Configure{' '}
                <code className="font-mono">DATABASE_URL</code> in{' '}
                <code className="font-mono">.env</code>, run{' '}
                <code className="font-mono">npx prisma db push</code>, and restart{' '}
                <code className="font-mono">npm run dev</code>.
              </div>
              <div className="font-mono text-[10px] text-amber-700 break-all">
                {dbError}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Top Role Selector */}
            {!setupMode && (
              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1.5">
                  Role
                </span>
                <div
                  role="radiogroup"
                  aria-label="Select workspace login role"
                  className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 rounded-[10px] border border-slate-200 bg-slate-50 p-1"
                >
                  {LOGIN_ROLES.map((item) => {
                    const Icon = item.icon;
                    const selected = selectedRole === item.role;
                    return (
                      <button
                        key={item.role}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => handleSelectRole(item.role)}
                        className={cn(
                          'flex items-center justify-center gap-1.5 rounded-lg py-2 px-2 text-xs font-medium transition-all',
                          selected
                            ? 'bg-white text-[#5249C9] shadow-xs ring-1 ring-slate-200/80'
                            : 'text-slate-600 hover:text-slate-900'
                        )}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
                {activeRoleMeta && (
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    {activeRoleMeta.hint}
                  </p>
                )}
              </div>
            )}

            {/* Sign In / Sign Up Switcher for IT & Marketing */}
            {!setupMode && supportsSelfSignUp && (
              <div
                role="tablist"
                aria-label={`${selectedRole} authentication mode`}
                className="grid grid-cols-2 gap-1 rounded-[10px] border border-slate-200 bg-slate-50 p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'signin'}
                  onClick={() => {
                    setAuthMode('signin');
                    setError('');
                  }}
                  className={cn(
                    'rounded-lg py-1.5 text-xs font-medium transition-all',
                    authMode === 'signin'
                      ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/80'
                      : 'text-slate-500 hover:text-slate-800'
                  )}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'signup'}
                  onClick={() => {
                    setAuthMode('signup');
                    setError('');
                    setSuccessMessage('');
                  }}
                  className={cn(
                    'rounded-lg py-1.5 text-xs font-medium transition-all',
                    authMode === 'signup'
                      ? 'bg-white text-[#5249C9] shadow-xs ring-1 ring-slate-200/80'
                      : 'text-slate-500 hover:text-slate-800'
                  )}
                >
                  Sign Up
                </button>
              </div>
            )}

            {successMessage && (
              <div
                role="status"
                className="rounded-[10px] border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800"
              >
                {successMessage}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-[10px] border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
              >
                {error}
              </div>
            )}

            {setupMode && (
              <>
                <div>
                  <label
                    htmlFor="setup-name"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Full Name
                  </label>
                  <input
                    id="setup-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    required
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setError('');
                    }}
                    placeholder="e.g., Lalit Chaudhary"
                    className="h-10 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
                  />
                </div>
                <div>
                  <label
                    htmlFor="setup-title"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Role Title
                  </label>
                  <input
                    id="setup-title"
                    name="organization-title"
                    type="text"
                    required
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    placeholder="Workspace Administrator"
                    className="h-10 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
                  />
                </div>
              </>
            )}

            {isDepartmentSignUp && (
              <>
                <div>
                  <label
                    htmlFor="signup-name"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Full Name
                  </label>
                  <input
                    id="signup-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    enterKeyHint="next"
                    required
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setError('');
                    }}
                    placeholder={
                      selectedRole === 'IT' ? 'e.g., Aman Verma' : 'e.g., Priya Nair'
                    }
                    className="h-10 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
                  />
                </div>
                <div>
                  <label
                    htmlFor="signup-title"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Job Title <span className="text-slate-400 font-normal">(optional)</span>
                  </label>
                  <input
                    id="signup-title"
                    name="organization-title"
                    type="text"
                    autoComplete="organization-title"
                    enterKeyHint="next"
                    value={departmentTitle}
                    onChange={(e) => setDepartmentTitle(e.target.value)}
                    placeholder={
                      activeRoleMeta?.titlePlaceholder ?? 'e.g., Team Specialist'
                    }
                    className="h-10 w-full rounded-[10px] border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
                  />
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Work Email
              </label>
              <div className="relative flex items-center">
                <Mail className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="next"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError('');
                  }}
                  placeholder="name@company.com"
                  className="h-10 w-full rounded-[10px] border border-slate-200 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor={setupMode || isDepartmentSignUp ? 'new-password' : 'login-password'}
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Password
              </label>
              <div className="relative flex items-center">
                <Lock className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
                <input
                  id={setupMode || isDepartmentSignUp ? 'new-password' : 'login-password'}
                  name={setupMode || isDepartmentSignUp ? 'new-password' : 'password'}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={
                    setupMode || isDepartmentSignUp ? 'new-password' : 'current-password'
                  }
                  minLength={setupMode || isDepartmentSignUp ? 6 : undefined}
                  enterKeyHint="done"
                  required
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError('');
                  }}
                  placeholder={
                    setupMode || isDepartmentSignUp
                      ? 'Create a password (min 6 characters)'
                      : 'Enter password'
                  }
                  className="h-10 w-full rounded-[10px] border border-slate-200 pl-9 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15"
                />
                <button
                  type="button"
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || Boolean(dbError)}
              className="mt-1 inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-[#635BDB] px-4 text-sm font-medium text-white transition-colors hover:bg-[#5249C9] disabled:opacity-60"
            >
              {setupMode ? (
                <>
                  <UserPlus className="h-4 w-4" />
                  {submitting ? 'Creating Admin...' : 'Create Admin Account'}
                </>
              ) : isDepartmentSignUp ? (
                <>
                  <UserPlus className="h-4 w-4" />
                  {submitting ? `Creating ${selectedRole} account...` : `Create ${selectedRole} account`}
                </>
              ) : (
                <>
                  {submitting ? 'Signing in...' : `Sign in as ${selectedRole}`}
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>

            {!setupMode && supportsSelfSignUp && (
              <p className="pt-1 text-center text-[11px] text-slate-500">
                {authMode === 'signin' ? (
                  <>
                    New to {selectedRole}?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('signup');
                        setError('');
                        setSuccessMessage('');
                      }}
                      className="font-medium text-[#5249C9] hover:underline"
                    >
                      Sign up with your credentials
                    </button>
                  </>
                ) : (
                  <>
                    Already registered in {selectedRole}?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('signin');
                        setError('');
                      }}
                      className="font-medium text-[#5249C9] hover:underline"
                    >
                      Sign in instead
                    </button>
                  </>
                )}
              </p>
            )}
          </form>
        </div>
      </div>

      <ToastContainer />
    </div>
  );
}
