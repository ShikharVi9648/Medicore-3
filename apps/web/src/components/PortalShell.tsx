'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LogOut, ShieldAlert, ShieldCheck } from 'lucide-react';
import { PortalExperience } from '@medicore/shared';
import { useAuth } from '@/lib/authContext';
import { LoadingState } from './StateFeedback';

const PORTAL_LABELS: Record<PortalExperience, string> = {
  patient: 'Patient Portal',
  clinician: 'Clinician Workspace',
  receptionist: 'Front Desk & Scheduling',
  lab: 'Laboratory Diagnostics',
  billing: 'Billing & Revenue',
  admin: 'Hospital Administration',
};

export function PortalShell({
  expectedPortal,
  title,
  subtitle,
  children,
}: {
  expectedPortal: PortalExperience;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const { user, isLoading, logout } = useAuth();
  const router = useRouter();

  if (isLoading) {
    return (
      <div className="mx-auto max-w-6xl p-6">
        <LoadingState label="Verifying authenticated session..." />
      </div>
    );
  }

  if (!user) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center p-6 text-center">
        <div className="w-full rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-amber-600" />
          <h1 className="text-xl font-semibold text-slate-900">
            Authentication Required
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Please sign in with a synthetic MediCore account to access this workspace.
          </p>
          <Link
            href="/login"
            className="mt-5 inline-flex items-center justify-center rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            Go to Sign In
          </Link>
        </div>
      </main>
    );
  }

  if (user.portal !== expectedPortal) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center p-6 text-center">
        <div
          role="alert"
          className="w-full rounded-2xl border border-rose-200 bg-white p-8 shadow-sm"
        >
          <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-rose-600" />
          <h1 className="text-xl font-semibold text-slate-900">
            Access Restricted for Role: {user.role}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Least-privilege access control prevents your account from opening the{' '}
            {PORTAL_LABELS[expectedPortal]}. All sensitive endpoints are also enforced
            server-side.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href={`/portal/${user.portal}`}
              className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
            >
              Return to {PORTAL_LABELS[user.portal]}
            </Link>
            <button
              type="button"
              onClick={async () => {
                await logout();
                router.push('/login');
              }}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Sign Out
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="bg-teal-900 px-4 py-1.5 text-center text-xs font-medium text-teal-100">
        SYNTHETIC DATA ENVIRONMENT — Educational engineering project; no real patient
        records or financial credentials.
      </div>

      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-700 font-bold text-white">
              M
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-slate-900">
                  MediCore
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-teal-800">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {PORTAL_LABELS[expectedPortal]}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Signed in as <strong className="text-slate-700">{user.fullName}</strong> (
                {user.role.replace(/_/g, ' ')})
              </p>
            </div>
          </div>

          <nav aria-label="Portal navigation" className="flex items-center gap-3">
            <Link
              href="/login"
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              Switch Synthetic Role
            </Link>
            <button
              type="button"
              onClick={async () => {
                await logout();
                router.push('/login');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
          <p className="mt-1 text-sm text-slate-600">{subtitle}</p>
        </div>
        {children}
      </main>
    </div>
  );
}
