import React from 'react';

const TONE_MAP: Record<string, string> = {
  ALLOWED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PAID: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  NORMAL: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ACTIVE: 'bg-teal-50 text-teal-700 border-teal-200',
  CHECKED_IN: 'bg-sky-50 text-sky-700 border-sky-200',
  SCHEDULED: 'bg-slate-100 text-slate-700 border-slate-200',
  ORDERED: 'bg-amber-50 text-amber-800 border-amber-200',
  ISSUED: 'bg-amber-50 text-amber-800 border-amber-200',
  IN_PROGRESS: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  URGENT: 'bg-rose-50 text-rose-700 border-rose-200',
  HIGH: 'bg-rose-50 text-rose-700 border-rose-200',
  CRITICAL: 'bg-rose-100 text-rose-800 border-rose-300',
  DENIED: 'bg-rose-50 text-rose-700 border-rose-200',
  CANCELLED: 'bg-slate-100 text-slate-500 border-slate-200',
  VOID: 'bg-slate-100 text-slate-500 border-slate-200',
};

export function StatusBadge({ label }: { label: string }) {
  const style = TONE_MAP[label] ?? 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${style}`}
    >
      {label.replace(/_/g, ' ')}
    </span>
  );
}
