'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { loginSchema, PortalExperience, UserRole } from '@medicore/shared';
import { apiRequest } from '@/lib/apiClient';
import { useAuth } from '@/lib/authContext';
import { ErrorBanner } from '@/components/StateFeedback';

interface DemoAccount {
  email: string;
  fullName: string;
  role: UserRole;
  portal: PortalExperience;
}

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const directoryQuery = useQuery({
    queryKey: ['demo-directory'],
    queryFn: () =>
      apiRequest<{ accounts: DemoAccount[] }>('/auth/demo-directory'),
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setValidationError(null);
    setSubmitError(null);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setValidationError(parsed.error.issues[0]?.message ?? 'Invalid credentials');
      return;
    }

    setIsSubmitting(true);
    try {
      const user = await login(parsed.data.email, parsed.data.password);
      router.push(`/portal/${user.portal}`);
    } catch (err) {
      setSubmitError(err);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10">
      <div className="mx-auto max-w-4xl">
        <div className="mb-6 rounded-xl border border-teal-200 bg-teal-900 px-4 py-2.5 text-center text-xs font-medium text-teal-50">
          MediCore Synthetic Sandbox — Educational demonstration only. No real patient
          or financial data.
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h1 className="text-2xl font-bold text-slate-900">MediCore Sign In</h1>
            <p className="mt-1 text-sm text-slate-600">
              Sign in to access your role-specific healthcare workspace.
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
                >
                  Email Address
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@synthetic.medicore.local"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
                >
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter synthetic password"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600"
                />
              </div>

              {validationError && (
                <p role="alert" className="text-xs font-medium text-rose-700">
                  {validationError}
                </p>
              )}
              {Boolean(submitError) && <ErrorBanner error={submitError} />}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:opacity-60"
              >
                {isSubmitting ? 'Authenticating...' : 'Sign In'}
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">
              Synthetic Role Directory (Dev/Demo)
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Select a synthetic persona to populate their email, then enter the
              documented local demo password from the README to authenticate via JWT.
            </p>

            <div className="mt-4 space-y-2">
              {(directoryQuery.data?.accounts ?? []).map((acct) => (
                <button
                  key={acct.email}
                  type="button"
                  onClick={() => setEmail(acct.email)}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-left text-xs transition hover:border-teal-500 hover:bg-teal-50/40"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{acct.fullName}</p>
                    <p className="font-mono text-slate-500">{acct.email}</p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700">
                    {acct.role}
                  </span>
                </button>
              ))}
              {!directoryQuery.data?.accounts.length && (
                <p className="text-xs text-slate-500">
                  Start the API server on port 4000 to view available synthetic demo
                  identities.
                </p>
              )}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
