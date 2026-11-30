import React from 'react';
import { AlertCircle, Inbox, Loader2 } from 'lucide-react';
import { ApiClientError } from '@/lib/apiClient';

export function LoadingState({ label = 'Loading clinical records...' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600"
    >
      <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center">
      <Inbox className="mb-2 h-6 w-6 text-slate-400" />
      <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-slate-500">{description}</p>
    </div>
  );
}

export function ErrorBanner({ error }: { error: unknown }) {
  const message =
    error instanceof ApiClientError
      ? error.message
      : error instanceof Error
        ? error.message
        : 'An unexpected error occurred.';
  const requestId = error instanceof ApiClientError ? error.requestId : undefined;

  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
      <div>
        <p className="font-medium">{message}</p>
        {requestId && (
          <p className="mt-1 text-xs text-rose-600">Reference ID: {requestId}</p>
        )}
      </div>
    </div>
  );
}
