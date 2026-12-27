import Link from 'next/link';
import { Banner, btnCls, btnGhostCls, inputCls } from '@/components/ui';
import {
  completeAccountActivation,
  resendActivationEmailAction,
  skipPasswordSetupAction,
} from './actions';

export default async function ActivatePage({
  searchParams,
}: {
  searchParams: Promise<{
    token?: string;
    from?: string;
    email?: string;
    tenant?: string;
    error?: string;
    ok?: string;
  }>;
}) {
  const { token, from, email, tenant, error, ok } = await searchParams;
  const validTokenShape = !!token && /^[A-Za-z0-9_-]{40,60}$/.test(token);
  const fromGoogle = from === 'google';

  return (
    <main className="grid min-h-dvh place-items-center bg-ground px-4 py-8">
      <section className="w-full max-w-lg rounded-2xl border border-line bg-surface p-6 shadow-xl shadow-slate-900/[.06] sm:p-9 space-y-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[.16em] text-lagoon-dark">
            {fromGoogle ? 'First-time Google Sign-In' : 'Account activation'}
          </p>
          <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-ink">
            {validTokenShape
              ? fromGoogle
                ? 'Create your password'
                : 'Activate your account & create a password'
              : 'Send a new activation link'}
          </h1>
          <p className="mt-2 text-sm text-muted leading-relaxed">
            {validTokenShape
              ? fromGoogle
                ? `Your Google account${email ? ` (${email})` : ''} is verified and active. Create a password below if you also want to sign in with email & password, email yourself a setup link, or skip straight to your dashboard.`
                : 'Set a password below to confirm activation and enable email & password sign-in. You can also sign in anytime with Google 1-Click.'
              : 'Enter the email address you registered with to receive a fresh 24-hour account activation and password creation link.'}
          </p>
        </div>

        {(error || ok) && <Banner error={error} ok={ok} />}

        {validTokenShape ? (
          <div className="space-y-4">
            <form action={completeAccountActivation} className="space-y-4">
              <input type="hidden" name="token" value={token} />
              <input type="hidden" name="from" value={from ?? ''} />
              <input type="hidden" name="email" value={email ?? ''} />
              <input type="hidden" name="tenant" value={tenant ?? ''} />
              <label className="block text-sm font-medium text-ink">
                Create password
                <input
                  name="newPassword"
                  type="password"
                  required
                  minLength={10}
                  maxLength={200}
                  autoComplete="new-password"
                  className={`${inputCls} mt-1.5`}
                />
                <span className="mt-1 block text-xs font-normal text-muted">
                  Use at least 10 characters.
                </span>
              </label>
              <label className="block text-sm font-medium text-ink">
                Confirm password
                <input
                  name="confirmPassword"
                  type="password"
                  required
                  minLength={10}
                  maxLength={200}
                  autoComplete="new-password"
                  className={`${inputCls} mt-1.5`}
                />
              </label>
              <button type="submit" className={`${btnCls} w-full`}>
                {fromGoogle ? 'Save password & continue to Dashboard' : 'Activate account & save password'}
              </button>
            </form>

            {fromGoogle && (
              <div className="space-y-2.5 pt-2 border-t border-line">
                <form action={skipPasswordSetupAction}>
                  <button type="submit" className={`${btnGhostCls} w-full text-xs font-bold`}>
                    Skip for now &amp; go to Dashboard →
                  </button>
                </form>
                {email && (
                  <form action={resendActivationEmailAction}>
                    <input type="hidden" name="email" value={email} />
                    <input type="hidden" name="tenant" value={tenant ?? ''} />
                    <button
                      type="submit"
                      className="w-full text-center text-xs font-medium text-lagoon-dark hover:underline py-1 cursor-pointer"
                    >
                      Email me the password setup link instead
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        ) : (
          <form action={resendActivationEmailAction} className="space-y-4">
            <label className="block text-sm font-medium text-ink">
              Registered email address
              <input
                name="email"
                type="email"
                required
                defaultValue={email ?? ''}
                placeholder="name@yourhotel.com"
                className={`${inputCls} mt-1.5`}
              />
            </label>
            <label className="block text-sm font-medium text-ink">
              Hotel organization code <span className="text-xs font-normal text-muted">(optional)</span>
              <input
                name="tenant"
                type="text"
                defaultValue={tenant ?? ''}
                placeholder="e.g. mumbai-darshan-hotel"
                className={`${inputCls} mt-1.5`}
              />
            </label>
            <button type="submit" className={`${btnCls} w-full`}>
              Send activation &amp; password link
            </button>
          </form>
        )}

        <p className="text-center text-sm">
          <Link href="/login" className="font-medium text-lagoon-dark underline">
            Back to Sign In
          </Link>
        </p>
      </section>
    </main>
  );
}
