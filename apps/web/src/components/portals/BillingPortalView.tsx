'use client';

import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { InvoiceView } from '@medicore/shared';
import { apiRequest } from '@/lib/apiClient';
import { useAuth } from '@/lib/authContext';
import { EmptyState, ErrorBanner, LoadingState } from '@/components/StateFeedback';
import { StatusBadge } from '@/components/StatusBadge';

export function BillingPortalView() {
  const { token } = useAuth();
  const queryClient = useQueryClient();

  const invoicesQuery = useQuery({
    queryKey: ['billing', 'invoices'],
    queryFn: () => apiRequest<{ invoices: InvoiceView[] }>('/invoices', { token }),
    enabled: Boolean(token),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'PAID' | 'VOID' }) =>
      apiRequest(`/invoices/${id}/status`, {
        method: 'PATCH',
        token,
        body: { status, paymentMethod: 'INSURANCE_SANDBOX' },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['billing', 'invoices'] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
        <strong>Billing Separation Policy:</strong> Billing officers see invoice line
        categories and settlement status only. Detailed clinical encounter notes and
        lab results are withheld server-side.
      </div>

      {invoicesQuery.isLoading ? (
        <LoadingState label="Loading hospital billing ledger..." />
      ) : invoicesQuery.error ? (
        <ErrorBanner error={invoicesQuery.error} />
      ) : !invoicesQuery.data?.invoices.length ? (
        <EmptyState
          title="No invoices available"
          description="Generated encounter statements will appear here."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3">Invoice #</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Service Category</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoicesQuery.data.invoices.map((inv) => (
                <tr key={inv.id}>
                  <td className="px-4 py-3 font-mono text-xs">{inv.invoiceNumber}</td>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {inv.patientName}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{inv.serviceCategory}</td>
                  <td className="px-4 py-3 font-semibold text-slate-900">
                    ${(inv.amountCents / 100).toFixed(2)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge label={inv.status} />
                  </td>
                  <td className="px-4 py-3">
                    {inv.status === 'ISSUED' && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            updateMutation.mutate({ id: inv.id, status: 'PAID' })
                          }
                          className="rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800"
                        >
                          Record Sandbox Payment
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateMutation.mutate({ id: inv.id, status: 'VOID' })
                          }
                          className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Void
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {updateMutation.error && (
            <div className="p-4">
              <ErrorBanner error={updateMutation.error} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
