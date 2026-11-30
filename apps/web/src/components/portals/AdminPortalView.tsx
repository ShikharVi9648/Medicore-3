'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { AuditLogView } from '@medicore/shared';
import { apiRequest } from '@/lib/apiClient';
import { useAuth } from '@/lib/authContext';
import { EmptyState, ErrorBanner, LoadingState } from '@/components/StateFeedback';
import { StatusBadge } from '@/components/StatusBadge';

interface AdminOverviewResponse {
  departments: Array<{ id: string; code: string; name: string }>;
  staffDirectory: Array<{
    id: string;
    fullName: string;
    role: string;
    specialty: string;
    departmentName: string;
  }>;
  metrics: {
    totalPatients: number;
    totalAppointments: number;
    pendingLabOrders: number;
    unpaidInvoices: number;
    deniedAccessEvents: number;
  };
}

export function AdminPortalView() {
  const { token } = useAuth();

  const overviewQuery = useQuery({
    queryKey: ['admin', 'overview'],
    queryFn: () => apiRequest<AdminOverviewResponse>('/admin/overview', { token }),
    enabled: Boolean(token),
  });

  const auditQuery = useQuery({
    queryKey: ['admin', 'audit-logs'],
    queryFn: () => apiRequest<{ auditLogs: AuditLogView[] }>('/audit-logs', { token }),
    enabled: Boolean(token),
  });

  if (overviewQuery.isLoading) {
    return <LoadingState label="Loading hospital operational dashboard..." />;
  }

  if (overviewQuery.error) {
    return <ErrorBanner error={overviewQuery.error} />;
  }

  const overview = overviewQuery.data;

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
        <strong>Administrative Least-Privilege:</strong> Hospital administrators oversee
        departments, staff rosters, operational metrics, and access audit logs without
        direct access to patient clinical notes.
      </div>

      {overview && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              ['Synthetic Patients', overview.metrics.totalPatients],
              ['Appointments', overview.metrics.totalAppointments],
              ['Pending Labs', overview.metrics.pendingLabOrders],
              ['Open Invoices', overview.metrics.unpaidInvoices],
              ['Denied Access Events', overview.metrics.deniedAccessEvents],
            ].map(([label, value]) => (
              <div
                key={String(label)}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <p className="text-xs font-medium text-slate-500">{label}</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
              </div>
            ))}
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-base font-semibold text-slate-900">
              Departments & Clinical Staff Directory
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {overview.staffDirectory.map((staff) => (
                <div
                  key={staff.id}
                  className="rounded-xl border border-slate-100 bg-slate-50 p-3.5"
                >
                  <p className="text-sm font-semibold text-slate-900">
                    {staff.fullName}
                  </p>
                  <p className="text-xs text-slate-600">
                    {staff.role} • {staff.departmentName} ({staff.specialty})
                  </p>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-base font-semibold text-slate-900">
          Security & Clinical Record Access Audit Trail
        </h2>
        {auditQuery.isLoading ? (
          <LoadingState label="Loading audit trail..." />
        ) : auditQuery.error ? (
          <ErrorBanner error={auditQuery.error} />
        ) : !auditQuery.data?.auditLogs.length ? (
          <EmptyState
            title="No audit events recorded"
            description="Authentication and record access decisions appear here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2">Timestamp</th>
                  <th className="px-3 py-2">Actor Role</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Resource</th>
                  <th className="px-3 py-2">Outcome</th>
                  <th className="px-3 py-2">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditQuery.data.auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-3 py-2 font-mono text-slate-500">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="px-3 py-2 font-medium text-slate-800">
                      {log.actorRole}
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-700">{log.action}</td>
                    <td className="px-3 py-2 text-slate-600">
                      {log.resourceType}:{log.resourceId}
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge label={log.outcome} />
                    </td>
                    <td className="px-3 py-2 text-slate-600">{log.reason ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
