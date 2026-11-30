'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LabOrderView, updateLabResultSchema } from '@medicore/shared';
import { apiRequest } from '@/lib/apiClient';
import { useAuth } from '@/lib/authContext';
import { EmptyState, ErrorBanner, LoadingState } from '@/components/StateFeedback';
import { StatusBadge } from '@/components/StatusBadge';

export function LabPortalView() {
  const { token } = useAuth();
  const queryClient = useQueryClient();

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [resultValue, setResultValue] = useState('');
  const [unit, setUnit] = useState('mg/dL');
  const [referenceRange, setReferenceRange] = useState('70 - 199 mg/dL');
  const [abnormalFlag, setAbnormalFlag] = useState<
    'NORMAL' | 'HIGH' | 'LOW' | 'CRITICAL'
  >('NORMAL');
  const [technicianNotes, setTechnicianNotes] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const labsQuery = useQuery({
    queryKey: ['lab', 'orders'],
    queryFn: () => apiRequest<{ labOrders: LabOrderView[] }>('/lab-orders', { token }),
    enabled: Boolean(token),
  });

  const submitMutation = useMutation({
    mutationFn: (payload: unknown) =>
      apiRequest(`/lab-orders/${selectedOrderId}/result`, {
        method: 'PATCH',
        token,
        body: payload,
      }),
    onSuccess: () => {
      setSelectedOrderId(null);
      setResultValue('');
      setTechnicianNotes('');
      setValidationError(null);
      queryClient.invalidateQueries({ queryKey: ['lab', 'orders'] });
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedOrderId) return;
    setValidationError(null);

    const parsed = updateLabResultSchema.safeParse({
      resultValue,
      unit,
      referenceRange,
      abnormalFlag,
      technicianNotes: technicianNotes || undefined,
    });
    if (!parsed.success) {
      setValidationError(parsed.error.issues[0]?.message ?? 'Invalid lab result');
      return;
    }

    submitMutation.mutate(parsed.data);
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
        <strong>Laboratory Scope:</strong> Technicians view pending diagnostic orders
        and record verified synthetic results. Unrelated encounter notes and billing
        records remain inaccessible.
      </div>

      {labsQuery.isLoading ? (
        <LoadingState label="Loading diagnostic lab queue..." />
      ) : labsQuery.error ? (
        <ErrorBanner error={labsQuery.error} />
      ) : !labsQuery.data?.labOrders.length ? (
        <EmptyState
          title="No lab orders queued"
          description="Ordered diagnostic panels will appear here."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <section className="space-y-3 lg:col-span-2">
            {labsQuery.data.labOrders.map((order) => (
              <article
                key={order.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      {order.testName} ({order.testCode})
                    </h2>
                    <p className="text-xs text-slate-600">
                      Patient: <strong>{order.patientName}</strong> • Ordered by{' '}
                      {order.orderedByProviderName}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge label={order.priority} />
                    <StatusBadge label={order.status} />
                  </div>
                </div>

                {order.result ? (
                  <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
                    <div className="flex items-center gap-2">
                      <span>
                        Verified Value:{' '}
                        <strong>
                          {order.result.value} {order.result.unit}
                        </strong>{' '}
                        (Ref: {order.result.referenceRange})
                      </span>
                      <StatusBadge label={order.result.abnormalFlag} />
                    </div>
                  </div>
                ) : (
                  <div className="mt-3">
                    <button
                      type="button"
                      onClick={() => setSelectedOrderId(order.id)}
                      className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
                    >
                      Enter Verified Result
                    </button>
                  </div>
                )}
              </article>
            ))}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-base font-semibold text-slate-900">
              Record Lab Result
            </h2>
            {!selectedOrderId ? (
              <p className="text-xs text-slate-500">
                Select a pending order from the queue to enter verified measurements.
              </p>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3" noValidate>
                <p className="text-xs font-medium text-teal-800">
                  Order ID: <span className="font-mono">{selectedOrderId}</span>
                </p>
                <label className="block text-xs font-medium text-slate-700">
                  Result Value
                  <input
                    value={resultValue}
                    onChange={(e) => setResultValue(e.target.value)}
                    placeholder="e.g., 178"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Unit
                  <input
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Reference Range
                  <input
                    value={referenceRange}
                    onChange={(e) => setReferenceRange(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Flag
                  <select
                    value={abnormalFlag}
                    onChange={(e) =>
                      setAbnormalFlag(
                        e.target.value as 'NORMAL' | 'HIGH' | 'LOW' | 'CRITICAL',
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  >
                    <option value="NORMAL">NORMAL</option>
                    <option value="HIGH">HIGH</option>
                    <option value="LOW">LOW</option>
                    <option value="CRITICAL">CRITICAL</option>
                  </select>
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Technician Notes (optional)
                  <input
                    value={technicianNotes}
                    onChange={(e) => setTechnicianNotes(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </label>

                {validationError && (
                  <p role="alert" className="text-xs font-medium text-rose-700">
                    {validationError}
                  </p>
                )}
                {submitMutation.error && <ErrorBanner error={submitMutation.error} />}

                <button
                  type="submit"
                  disabled={submitMutation.isPending}
                  className="w-full rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
                >
                  {submitMutation.isPending ? 'Saving...' : 'Verify & Publish Result'}
                </button>
              </form>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
