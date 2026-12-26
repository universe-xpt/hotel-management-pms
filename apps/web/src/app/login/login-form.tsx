'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { btnCls, FieldError, inputCls } from '@/components/ui';
import { validateEmail, validateOtp } from '@/lib/validation';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (res: { credential?: string }) => void;
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
            use_fedcm_for_prompt?: boolean;
          }) => void;
          renderButton: (
            el: HTMLElement,
            options: {
              type?: 'standard' | 'icon';
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
              shape?: 'rectangular' | 'pill' | 'circle' | 'square';
              width?: string | number;
            },
          ) => void;
          prompt: () => void;
          cancel: () => void;
        };
      };
    };
  }
}

interface GoogleWorkspaceChoice {
  slug: string;
  name: string;
  propertyId: string;
  propertyName: string;
  role: string;
}

export function LoginForm() {
  const router = useRouter();
  const [authMode, setAuthMode] = useState<'otp' | 'password'>('otp');
  const [tenant, setTenant] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [isSubmittingPassword, setIsSubmittingPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    tenant?: string | null;
    email?: string | null;
    otp?: string | null;
    password?: string | null;
  }>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  const checkTenant = (val: string, force = false): string | null => {
    const t = val.trim();
    if (!t) return force ? 'Property organization code is required.' : null;
    if (t.length < 2) return 'Organization code must be at least 2 characters.';
    if (/\s/.test(t)) return 'Organization code cannot contain spaces.';
    return null;
  };

  const checkEmail = (val: string, force = false): string | null => {
    if (!val.trim() && !force) return null;
    return validateEmail(val, true);
  };

  const checkOtpVal = (val: string, force = false): string | null => {
    if (!val.trim() && !force) return null;
    return validateOtp(val, true);
  };

  const checkPasswordVal = (val: string, force = false): string | null => {
    if (!val && !force) return null;
    return !val ? 'Password is required.' : null;
  };

  // OTP workflow state
  const [otpStep, setOtpStep] = useState<'request' | 'verify'>('request');
  const [otp, setOtp] = useState('');
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpSuccess, setOtpSuccess] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [isPending, startTransition] = useTransition();

  // Google 1-Click Sign-In & One Tap state
  const [googleClientId, setGoogleClientId] = useState<string | null>(
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '') || null,
  );
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [pendingGoogleToken, setPendingGoogleToken] = useState<string | null>(null);
  const [unlinkedGoogleToken, setUnlinkedGoogleToken] = useState<string | null>(null);
  const [requestHotelCode, setRequestHotelCode] = useState<string>('');
  const [requestNote, setRequestNote] = useState<string>('');
  const [requestBusy, setRequestBusy] = useState(false);
  const [requestSuccess, setRequestSuccess] = useState<string | null>(null);
  const [googleAccountLabel, setGoogleAccountLabel] = useState<string>('');
  const [googleWorkspaces, setGoogleWorkspaces] = useState<GoogleWorkspaceChoice[]>([]);
  const googleBtnRef = useRef<HTMLDivElement>(null);
  const tenantRef = useRef(tenant);
  tenantRef.current = tenant;

  const otpInputRef = useRef<HTMLInputElement>(null);

  const completeGoogleLogin = useCallback(async (idToken: string, selectedTenant?: string) => {
    setGoogleBusy(true);
    setGoogleError(null);
    setRequestSuccess(null);
    setUnlinkedGoogleToken(null);
    try {
      const res = await fetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idToken,
          ...(selectedTenant ? { tenant: selectedTenant } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (data?.code === 'GOOGLE_ACCOUNT_NOT_LINKED') {
          setUnlinkedGoogleToken(idToken);
          setRequestHotelCode(selectedTenant || '');
        }
        setGoogleError(data.error || 'Google 1-Click Sign-In failed. Please try again.');
        setGoogleBusy(false);
        return;
      }

      if (data.requiresTenantSelection && Array.isArray(data.workspaces)) {
        setPendingGoogleToken(idToken);
        setGoogleAccountLabel(data.email || '');
        setGoogleWorkspaces(data.workspaces);
        setGoogleBusy(false);
        return;
      }

      if (data.redirectUrl) {
        window.location.href = data.redirectUrl;
        return;
      }
      router.push('/dashboard');
    } catch {
      setGoogleError('Could not complete Google 1-Click Sign-In right now. Please try again.');
      setGoogleBusy(false);
    }
  }, [router]);

  // Pre-warm the backend API & load Google Client ID config on mount
  useEffect(() => {
    fetch('/api/auth/health', { cache: 'no-store' }).catch(() => {});
    fetch('/api/auth/google', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.enabled && d?.clientId) {
          setGoogleClientId(String(d.clientId));
        }
      })
      .catch(() => {});
  }, []);

  // Load Google Identity Services (GIS) One Tap + Continue with Google button
  useEffect(() => {
    if (!googleClientId || typeof window === 'undefined') return;

    const initGsi = () => {
      const gsi = window.google?.accounts?.id;
      if (!gsi) return;
      gsi.initialize({
        client_id: googleClientId,
        callback: (response) => {
          if (response?.credential) {
            void completeGoogleLogin(response.credential, tenantRef.current.trim() || undefined);
          }
        },
        auto_select: false,
        cancel_on_tap_outside: true,
        use_fedcm_for_prompt: true,
      });
      if (googleBtnRef.current) {
        googleBtnRef.current.innerHTML = '';
        gsi.renderButton(googleBtnRef.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          width: 360,
        });
      }
      gsi.prompt();
    };

    if (window.google?.accounts?.id) {
      initGsi();
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]',
    );
    if (existing) {
      existing.addEventListener('load', initGsi);
      return () => existing.removeEventListener('load', initGsi);
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGsi;
    document.head.appendChild(script);
  }, [googleClientId, completeGoogleLogin]);

  // Cooldown countdown
  useEffect(() => {
    if (cooldown <= 0) return;
    const interval = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [cooldown]);

  // Focus OTP input when transitioning to verify step
  useEffect(() => {
    if (otpStep === 'verify') {
      setTimeout(() => otpInputRef.current?.focus(), 100);
    }
  }, [otpStep]);

  const handleSendOtp = () => {
    setOtpError(null);
    setOtpSuccess(null);

    const cleanTenant = tenant.trim();
    const cleanEmail = email.trim();

    const tErr = checkTenant(cleanTenant, true);
    const eErr = checkEmail(cleanEmail, true);
    setTouched((prev) => ({ ...prev, tenant: true, email: true }));
    setFieldErrors((prev) => ({ ...prev, tenant: tErr, email: eErr }));
    if (tErr || eErr) return;

    startTransition(async () => {
      try {
        const res = await fetch('/api/auth/otp/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tenant: cleanTenant, email: cleanEmail }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          setOtpError(
            data.error ||
              (res.status >= 500
                ? 'Sorry for the inconvenience — our service is temporarily unavailable. Please try again in a moment.'
                : 'Failed to send verification code.'),
          );
          return;
        }
        setOtpSuccess(data.message || 'Verification code sent to your email.');
        if (data.devOtp) {
          setDevOtp(data.devOtp);
        }
        setOtpStep('verify');
        setCooldown(60);
      } catch {
        setOtpError('Sorry for the inconvenience — we could not reach the sign-in service. Please try again.');
      }
    });
  };

  const handleVerifyOtp = (e: React.FormEvent) => {
    e.preventDefault();
    setOtpError(null);

    const cleanOtp = otp.trim();
    const oErr = checkOtpVal(cleanOtp, true);
    setTouched((prev) => ({ ...prev, otp: true }));
    setFieldErrors((prev) => ({ ...prev, otp: oErr }));
    if (oErr) return;

    startTransition(async () => {
      try {
        const res = await fetch('/api/auth/otp/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tenant: tenant.trim(), email: email.trim(), otp: cleanOtp }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          setOtpError(
            data.error ||
              (res.status >= 500
                ? 'Sorry for the inconvenience — our service is temporarily unavailable. Please try again in a moment.'
                : 'Invalid or expired code.'),
          );
          return;
        }
        if (data.redirectUrl) {
          window.location.href = data.redirectUrl;
        } else {
          router.push('/dashboard');
        }
      } catch {
        setOtpError('Sorry for the inconvenience — we could not reach the sign-in service. Please try again.');
      }
    });
  };

  const handlePasswordSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPasswordError(null);

    const tErr = checkTenant(tenant, true);
    const eErr = checkEmail(email, true);
    const pErr = checkPasswordVal(password, true);
    setTouched((prev) => ({ ...prev, tenant: true, email: true, password: true }));
    setFieldErrors((prev) => ({ ...prev, tenant: tErr, email: eErr, password: pErr }));
    if (tErr || eErr || pErr) return;

    setIsSubmittingPassword(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenant: tenant.trim(),
          email: email.trim(),
          password,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.ok) {
        setPasswordError(
          data.error ||
            (res.status >= 500
              ? 'Sorry for the inconvenience — our service is temporarily unavailable. Please try again in a moment.'
              : 'Invalid organization code, email, or password.'),
        );
        setIsSubmittingPassword(false);
        return;
      }

      window.location.href = data.redirectUrl || '/dashboard';
    } catch {
      setPasswordError('Sorry for the inconvenience — we could not reach the sign-in service. Please try again.');
      setIsSubmittingPassword(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Multi-Workspace Google Account Picker (when same Google email belongs to 2+ hotels) */}
      {pendingGoogleToken && googleWorkspaces.length > 1 ? (
        <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4 space-y-3 animate-in fade-in">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-black text-foreground">
                Select Hotel Workspace
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Signed in with Google as <strong>{googleAccountLabel}</strong>. Choose which hotel to open:
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setPendingGoogleToken(null);
                setGoogleWorkspaces([]);
              }}
              className="text-xs font-bold text-muted-foreground hover:text-foreground cursor-pointer"
            >
              ✕
            </button>
          </div>
          <div className="space-y-2">
            {googleWorkspaces.map((ws) => (
              <button
                key={ws.slug}
                type="button"
                disabled={googleBusy}
                onClick={() => void completeGoogleLogin(pendingGoogleToken, ws.slug)}
                className="w-full flex items-center justify-between rounded-xl border border-border bg-card px-3.5 py-2.5 text-left hover:border-primary/50 hover:bg-muted/40 transition cursor-pointer"
              >
                <div>
                  <p className="text-xs font-bold text-foreground">{ws.name}</p>
                  <p className="text-[10.5px] text-muted-foreground">
                    {ws.propertyName} · Code: <span className="font-mono">{ws.slug}</span>
                  </p>
                </div>
                <span className="rounded-md bg-primary/15 px-2 py-0.5 text-[10px] font-bold uppercase text-primary">
                  {ws.role}
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {googleError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/90 p-3 text-xs text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300 flex items-start gap-2">
              <span className="text-sm shrink-0">⚠️</span>
              <span className="font-medium leading-relaxed">{googleError}</span>
            </div>
          )}

          {requestSuccess && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 p-3 text-xs text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200 flex items-start gap-2">
              <span className="text-sm shrink-0">✓</span>
              <span className="font-semibold leading-relaxed">{requestSuccess}</span>
            </div>
          )}

          {unlinkedGoogleToken && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/80 dark:border-amber-800/60 dark:bg-amber-950/30 p-4 space-y-3 animate-in fade-in">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-black text-foreground">
                    Request Staff Role Access to Your Hotel
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Your Google identity is verified. Enter your hotel code to ask the Owner or Manager to assign your role.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setUnlinkedGoogleToken(null)}
                  className="text-xs font-bold text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  ✕
                </button>
              </div>
              <div className="space-y-2">
                <input
                  type="text"
                  placeholder="Hotel Organization Code (e.g. royal-orchid)"
                  value={requestHotelCode}
                  onChange={(e) => setRequestHotelCode(e.target.value.toLowerCase())}
                  className="h-9 w-full rounded-xl border border-border bg-card px-3 text-xs font-mono text-foreground"
                />
                <input
                  type="text"
                  placeholder="Optional note (e.g. Front Desk morning shift)"
                  value={requestNote}
                  onChange={(e) => setRequestNote(e.target.value)}
                  className="h-9 w-full rounded-xl border border-border bg-card px-3 text-xs text-foreground"
                />
                <button
                  type="button"
                  disabled={requestBusy || !requestHotelCode.trim()}
                  onClick={async () => {
                    setRequestBusy(true);
                    setGoogleError(null);
                    try {
                      const res = await fetch('/api/auth/google/request-access', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          idToken: unlinkedGoogleToken,
                          tenant: requestHotelCode.trim(),
                          note: requestNote.trim() || undefined,
                        }),
                      });
                      const data = await res.json().catch(() => ({}));
                      if (!res.ok || !data.ok) {
                        setGoogleError(data.error || 'Could not send access request.');
                      } else {
                        setRequestSuccess(data.message || 'Access request sent!');
                        setUnlinkedGoogleToken(null);
                        setRequestNote('');
                      }
                    } catch {
                      setGoogleError('Network error while sending request.');
                    } finally {
                      setRequestBusy(false);
                    }
                  }}
                  className="w-full rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50 transition cursor-pointer"
                >
                  {requestBusy ? 'Sending Request…' : 'Send Access Request to Owner / Manager'}
                </button>
              </div>
            </div>
          )}

          {googleClientId ? (
            <div className="flex flex-col items-center">
              <div
                ref={googleBtnRef}
                className={`min-h-[42px] w-full flex justify-center ${googleBusy ? 'opacity-60 pointer-events-none' : ''}`}
              />
              {googleBusy && (
                <p className="mt-1.5 text-[11px] font-semibold text-muted-foreground">
                  Signing you in with Google…
                </p>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() =>
                setGoogleError(
                  'Google 1-Click Sign-In is ready on this app. Add your free GOOGLE_CLIENT_ID (from Google Cloud Console -> OAuth 2.0 Web Client ID) to .env to activate live Google sign-in.',
                )
              }
              className="w-full flex items-center justify-center gap-2.5 rounded-xl border border-border bg-card px-4 py-2.5 text-xs font-bold text-foreground shadow-2xs hover:bg-muted/50 transition cursor-pointer"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                <path fill="#34A853" d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.5 1.18-4.22 1.18-3.24 0-5.99-2.19-6.97-5.14H1.02v3.14C3.03 21.15 7.2 24 12 24Z" />
                <path fill="#FBBC05" d="M5.03 14.03c-.25-.74-.39-1.54-.39-2.36 0-.82.14-1.62.39-2.36V6.17H1.02C.37 7.47 0 8.95 0 10.5s.37 3.03 1.02 4.33l4.01-3.14Z" transform="translate(0 1.17)" />
                <path fill="#EA4335" d="M12 4.75c1.79 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.2 0 3.03 2.85 1.02 6.83l4.01 3.14c.98-2.95 3.73-5.22 6.97-5.22Z" />
              </svg>
              <span>Continue with Google (1-Click)</span>
            </button>
          )}

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-border" />
            <span className="mx-3 shrink text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Or sign in with OTP / Password
            </span>
            <div className="flex-grow border-t border-border" />
          </div>
        </div>
      )}

      {/* Auth Method Switcher Tabs */}
      <div className="grid grid-cols-2 rounded-xl bg-muted/60 p-1 border border-border gap-1">
        <button
          type="button"
          onClick={() => {
            setAuthMode('otp');
            setOtpError(null);
          }}
          className={`flex items-center justify-center gap-1 sm:gap-1.5 rounded-lg px-2 py-2 text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
            authMode === 'otp'
              ? 'bg-card text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <MailCheckIcon />
          <span className="truncate">Email Code (OTP)</span>
          <span className="hidden sm:inline rounded-md bg-teal-500/10 px-1.5 py-0.5 text-[10px] font-bold text-teal-600 dark:text-teal-400">
            Secure
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setAuthMode('password');
            setOtpError(null);
          }}
          className={`flex items-center justify-center gap-1 sm:gap-1.5 rounded-lg px-2 py-2 text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
            authMode === 'password'
              ? 'bg-card text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <LockIcon />
          <span>Password</span>
        </button>
      </div>

      {/* OTP Error Banner */}
      {otpError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50/90 p-3 text-xs text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300 flex items-start gap-2">
          <span className="text-sm shrink-0">⚠️</span>
          <span className="font-medium leading-relaxed">{otpError}</span>
        </div>
      )}

      {/* OTP Success Notice */}
      {otpSuccess && otpStep === 'verify' && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 p-3 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300 flex items-start gap-2">
          <span className="text-sm shrink-0">✉️</span>
          <span className="font-medium leading-relaxed">{otpSuccess}</span>
        </div>
      )}

      {/* Dev helper banner for local testing */}
      {devOtp && otpStep === 'verify' && (
        <div className="rounded-xl border border-amber-300/80 bg-amber-50/90 p-3 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="flex items-center justify-between">
            <span className="font-bold uppercase tracking-wider text-[10px] text-amber-700 dark:text-amber-300">
              Dev Mode Auto-Fill
            </span>
            <button
              type="button"
              onClick={() => setOtp(devOtp)}
              className="text-[11px] underline font-bold hover:text-amber-950 dark:hover:text-amber-100"
            >
              Fill Code
            </button>
          </div>
          <p className="mt-1 font-mono text-sm font-extrabold tracking-widest text-slate-900 dark:text-amber-100">
            {devOtp}
          </p>
          <p className="text-[10px] text-amber-700/80 dark:text-amber-400 mt-0.5">
            (Resend API key not configured or in local dev; production dispatches real emails)
          </p>
        </div>
      )}

      {/* ======================= EMAIL OTP MODE ======================= */}
      {authMode === 'otp' && (
        <div className="space-y-4">
          {otpStep === 'request' ? (
            <div className="space-y-4">
              {/* Property Organization Code */}
              <div>
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Property Organization Code
                </label>
                <div className="relative mt-1.5">
                  <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                    <BuildingIcon />
                  </div>
                  <input
                    name="tenant"
                    required
                    data-error-managed="true"
                    aria-invalid={Boolean(fieldErrors.tenant)}
                    autoComplete="organization"
                    placeholder="e.g. saksham-hotel"
                    value={tenant}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTenant(val);
                      setFieldErrors((prev) => ({
                        ...prev,
                        tenant: checkTenant(val, Boolean(touched.tenant)),
                      }));
                    }}
                    onBlur={() => {
                      setTouched((prev) => ({ ...prev, tenant: true }));
                      setFieldErrors((prev) => ({ ...prev, tenant: checkTenant(tenant, true) }));
                    }}
                    className={`${inputCls} pl-10 font-mono text-sm`}
                  />
                </div>
                <FieldError message={fieldErrors.tenant} />
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  The unique code of your hotel workspace.
                </p>
              </div>

              {/* Work Email */}
              <div>
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Work Email Address
                </label>
                <div className="relative mt-1.5">
                  <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                    <MailIcon />
                  </div>
                  <input
                    name="email"
                    type="email"
                    required
                    data-error-managed="true"
                    aria-invalid={Boolean(fieldErrors.email)}
                    autoComplete="username"
                    placeholder="name@yourhotel.com"
                    value={email}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEmail(val);
                      setFieldErrors((prev) => ({
                        ...prev,
                        email: checkEmail(val, Boolean(touched.email)),
                      }));
                    }}
                    onBlur={() => {
                      setTouched((prev) => ({ ...prev, email: true }));
                      setFieldErrors((prev) => ({ ...prev, email: checkEmail(email, true) }));
                    }}
                    className={`${inputCls} pl-10 text-sm`}
                  />
                </div>
                <FieldError message={fieldErrors.email} />
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  We will send a 6-digit one-time code to verify your identity.
                </p>
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleSendOtp}
                  className={`${btnCls} w-full py-3 text-sm text-primary-foreground font-semibold cursor-pointer shadow-md transition-all active:scale-[0.99] disabled:opacity-50`}
                >
                  {isPending ? (
                    <span className="flex items-center justify-center gap-2">
                      <Spinner /> Sending Code…
                    </span>
                  ) : (
                    <span className="flex items-center justify-center gap-1.5">
                      Send 6-Digit Code
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 ml-1" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12h14M13 6l6 6-6 6" />
                      </svg>
                    </span>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              {/* Recipient summary & change link */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 p-3 text-xs">
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] uppercase font-bold text-muted-foreground">Signing into</p>
                  <p className="font-semibold text-foreground truncate">
                    {tenant} · <span className="text-muted-foreground font-normal">{email}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOtpStep('request');
                    setOtp('');
                    setOtpError(null);
                  }}
                  className="shrink-0 text-xs font-semibold text-teal-600 hover:text-teal-700 dark:text-teal-400 underline cursor-pointer"
                >
                  Change
                </button>
              </div>

              {/* 6-Digit OTP Input */}
              <div>
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Enter 6-Digit Code
                </label>
                <div className="relative mt-1.5">
                  <input
                    ref={otpInputRef}
                    name="otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                    data-error-managed="true"
                    aria-invalid={Boolean(fieldErrors.otp)}
                    placeholder="••••••"
                    value={otp}
                    onChange={(e) => {
                      const val = e.target.value.replace(/\D/g, '').slice(0, 6);
                      setOtp(val);
                      setFieldErrors((prev) => ({
                        ...prev,
                        otp: checkOtpVal(val, Boolean(touched.otp)),
                      }));
                    }}
                    onBlur={() => {
                      setTouched((prev) => ({ ...prev, otp: true }));
                      setFieldErrors((prev) => ({ ...prev, otp: checkOtpVal(otp, true) }));
                    }}
                    className={`${inputCls} text-center font-mono text-xl tracking-[0.25em] sm:tracking-[0.4em] font-bold py-3.5`}
                  />
                </div>
                <FieldError message={fieldErrors.otp} />
                <div className="mt-2 flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">
                    Code valid for 10 minutes
                  </span>
                  {cooldown > 0 ? (
                    <span className="text-slate-400 dark:text-slate-500 font-medium">
                      Resend in {cooldown}s
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={handleSendOtp}
                      className="font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white underline cursor-pointer"
                    >
                      Resend Code
                    </button>
                  )}
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isPending || otp.length !== 6}
                  className={`${btnCls} w-full py-3 text-sm text-primary-foreground font-semibold cursor-pointer shadow-md transition-all active:scale-[0.99] disabled:opacity-50`}
                >
                  {isPending ? (
                    <span className="flex items-center justify-center gap-2">
                      <Spinner /> Verifying…
                    </span>
                  ) : (
                    <span className="flex items-center justify-center gap-1.5">
                      Verify &amp; Sign In
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 ml-1" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12h14M13 6l6 6-6 6" />
                      </svg>
                    </span>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* ===================== PASSWORD MODE ===================== */}
      {authMode === 'password' && (
        <form onSubmit={handlePasswordSubmit} className="space-y-4">
          {passwordError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/90 p-3 text-xs text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300 flex items-start gap-2 animate-in fade-in">
              <span className="text-sm shrink-0">⚠️</span>
              <span className="font-medium leading-relaxed">{passwordError}</span>
            </div>
          )}

          {/* Property Organization Code */}
          <div>
            <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
              Property Organization Code
            </label>
            <div className="relative mt-1.5">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                <BuildingIcon />
              </div>
              <input
                name="tenant"
                required
                data-error-managed="true"
                aria-invalid={Boolean(fieldErrors.tenant)}
                autoComplete="organization"
                placeholder="e.g. your-property-slug"
                value={tenant}
                onChange={(e) => {
                  const val = e.target.value;
                  setTenant(val);
                  setFieldErrors((prev) => ({
                    ...prev,
                    tenant: checkTenant(val, Boolean(touched.tenant)),
                  }));
                }}
                onBlur={() => {
                  setTouched((prev) => ({ ...prev, tenant: true }));
                  setFieldErrors((prev) => ({ ...prev, tenant: checkTenant(tenant, true) }));
                }}
                className={`${inputCls} pl-10 font-mono text-sm`}
              />
            </div>
            <FieldError message={fieldErrors.tenant} />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              The unique identifier assigned to your hotel organization.
            </p>
          </div>

          {/* Work Email */}
          <div>
            <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
              Work Email Address
            </label>
            <div className="relative mt-1.5">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                <MailIcon />
              </div>
              <input
                name="email"
                type="email"
                required
                data-error-managed="true"
                aria-invalid={Boolean(fieldErrors.email)}
                autoComplete="username"
                placeholder="name@yourhotel.com"
                value={email}
                onChange={(e) => {
                  const val = e.target.value;
                  setEmail(val);
                  setFieldErrors((prev) => ({
                    ...prev,
                    email: checkEmail(val, Boolean(touched.email)),
                  }));
                }}
                onBlur={() => {
                  setTouched((prev) => ({ ...prev, email: true }));
                  setFieldErrors((prev) => ({ ...prev, email: checkEmail(email, true) }));
                }}
                className={`${inputCls} pl-10 text-sm`}
              />
            </div>
            <FieldError message={fieldErrors.email} />
          </div>

          {/* Password */}
          <div>
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                Password
              </label>
              <Link
                href="/forgot-password"
                className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative mt-1.5">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                <LockIcon />
              </div>
              <input
                name="password"
                type={showPassword ? 'text' : 'password'}
                required
                data-error-managed="true"
                aria-invalid={Boolean(fieldErrors.password)}
                autoComplete="current-password"
                placeholder="••••••••••••"
                value={password}
                onChange={(e) => {
                  const val = e.target.value;
                  setPassword(val);
                  setFieldErrors((prev) => ({
                    ...prev,
                    password: checkPasswordVal(val, Boolean(touched.password)),
                  }));
                }}
                onBlur={() => {
                  setTouched((prev) => ({ ...prev, password: true }));
                  setFieldErrors((prev) => ({ ...prev, password: checkPasswordVal(password, true) }));
                }}
                className={`${inputCls} pl-10 pr-10 text-sm`}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOffIcon /> : <EyeIcon />}
              </button>
            </div>
            <FieldError message={fieldErrors.password} />
          </div>

          {/* Submit Button */}
          <div className="pt-1">
            <button
              type="submit"
              disabled={isSubmittingPassword}
              className={`${btnCls} w-full py-3 text-sm text-primary-foreground font-semibold cursor-pointer shadow-md transition-all active:scale-[0.99] disabled:opacity-50 flex items-center justify-center gap-2`}
            >
              {isSubmittingPassword ? (
                <>
                  <Spinner />
                  <span>Authenticating…</span>
                </>
              ) : (
                <>
                  <span>Sign In with Password</span>
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 ml-0.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12h14M13 6l6 6-6 6" />
                  </svg>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* Clean Onboarding Link for New Hoteliers */}
      <div className="pt-3 border-t border-border space-y-2.5">
        <Link
          href="/onboard"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 p-3 text-xs hover:border-primary/40 hover:bg-muted/50 transition-all group"
        >
          <div className="flex min-w-0 items-center gap-2 font-medium text-foreground">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground text-xs">
              ✦
            </span>
            <span className="truncate">New property? Register for a fresh workspace</span>
          </div>
          <span className="shrink-0 text-[11px] font-semibold text-primary group-hover:translate-x-0.5 transition-transform">
            Register Hotel →
          </span>
        </Link>

        {/* Discreet Client Showcase Link for Evaluators */}
        <div className="text-center pt-1">
          <Link
            href="/showcase"
            className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
          >
            Need to preview showcase environments? Explore Client Showcase →
          </Link>
        </div>
      </div>
    </div>
  );
}

function Spinner() {
  return (
    <svg className="animate-spin h-4 w-4 text-current" fill="none" viewBox="0 0 24 24">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
    </svg>
  );
}

function BuildingIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 21h18M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M9 8h1M14 8h1M9 12h1M14 12h1M9 16h1M14 16h1" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect width="20" height="16" x="2" y="4" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </svg>
  );
}

function MailCheckIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 13V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h9" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
      <path d="m16 19 2 2 4-4" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

function EyeIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
      <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
      <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
      <line x1="2" x2="22" y1="2" y2="22" />
    </svg>
  );
}
