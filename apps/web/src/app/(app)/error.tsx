'use client';

import Link from 'next/link';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const isNetwork =
    error.message?.includes('unreachable') ||
    error.message?.includes('temporarily unavailable') ||
    error.message?.includes('ECONNREFUSED') ||
    error.message?.includes('fetch failed');

  const isStaleAction =
    error.message?.includes('Server Action') ||
    error.message?.includes('failed-to-find-server-action') ||
    error.message?.includes('was not found on the server');

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-12">
      <section
        role="alert"
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-900/5 sm:p-8"
      >
        <div className="flex items-center gap-2">
          <span className={`flex h-2.5 w-2.5 rounded-full ${isStaleAction ? 'bg-amber-500' : 'bg-rose-500'} animate-pulse`} />
          <p className={`text-[11px] font-bold uppercase tracking-wider ${isStaleAction ? 'text-amber-600' : 'text-rose-600'}`}>
            {isStaleAction ? 'Workspace Sync Required' : isNetwork ? 'Service Unavailable' : 'Something Went Wrong'}
          </p>
        </div>

        <h1 className="mt-3 font-display text-xl font-bold tracking-tight text-slate-900">
          {isStaleAction
            ? 'Application Updated — Refresh Required'
            : isNetwork
            ? 'Temporarily Unable to Connect'
            : 'We Couldn’t Load This Page'}
        </h1>

        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          {isStaleAction
            ? 'The application recently updated while this browser tab was open. Refreshing the page will sync your workspace.'
            : 'Sorry for the inconvenience — we are having trouble loading this page right now. Your data is safe; please try again in a moment.'}
        </p>

        {error.digest && !isStaleAction && (
          <p className="mt-3 rounded-lg bg-slate-50 p-2 font-mono text-[11px] text-slate-500">
            Reference ID: {error.digest}
          </p>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (isStaleAction) {
                window.location.reload();
              } else {
                reset();
              }
            }}
            className="inline-flex min-h-10 items-center justify-center rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer shadow-sm"
          >
            {isStaleAction ? 'Refresh Page Now' : 'Retry Connection'}
          </button>
          <Link
            href="/dashboard"
            className="inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            Return to Front Desk
          </Link>
        </div>
      </section>
    </div>
  );
}
