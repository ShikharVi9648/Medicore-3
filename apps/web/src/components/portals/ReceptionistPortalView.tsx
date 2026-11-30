'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AppointmentView,
  createAppointmentSchema,
  PatientSummary,
} from '@medicore/shared';
import { apiRequest } from '@/lib/apiClient';
import { useAuth } from '@/lib/authContext';
import { EmptyState, ErrorBanner, LoadingState } from '@/components/StateFeedback';
import { StatusBadge } from '@/components/StatusBadge';

interface DirectoryResponse {
  departments: Array<{ id: string; code: string; name: string }>;
  providers: Array<{
    id: string;
    fullName: string;
    role: string;
    departmentId: string;
  }>;
}

export function ReceptionistPortalView() {
  const { token } = useAuth();
  const queryClient = useQueryClient();

  const [patientId, setPatientId] = useState('pat-001');
  const [providerId, setProviderId] = useState('prov-001');
  const [departmentId, setDepartmentId] = useState('dept-cardio');
  const [scheduledStart, setScheduledStart] = useState('2026-12-02T09:00:00.000Z');
  const [scheduledEnd, setScheduledEnd] = useState('2026-12-02T09:30:00.000Z');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const patientsQuery = useQuery({
    queryKey: ['receptionist', 'patients'],
    queryFn: () => apiRequest<{ patients: PatientSummary[] }>('/patients', { token }),
    enabled: Boolean(token),
  });

  const directoryQuery = useQuery({
    queryKey: ['receptionist', 'directory'],
    queryFn: () => apiRequest<DirectoryResponse>('/directory/providers', { token }),
    enabled: Boolean(token),
  });

  const appointmentsQuery = useQuery({
    queryKey: ['receptionist', 'appointments'],
    queryFn: () =>
      apiRequest<{ appointments: AppointmentView[] }>('/appointments', { token }),
    enabled: Boolean(token),
  });

  const createMutation = useMutation({
    mutationFn: (payload: unknown) =>
      apiRequest('/appointments', { method: 'POST', token, body: payload }),
    onSuccess: () => {
      setReason('');
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ['receptionist', 'appointments'] });
    },
  });

  const checkInMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiRequest(`/appointments/${id}/status`, {
        method: 'PATCH',
        token,
        body: { status },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['receptionist', 'appointments'] });
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = createAppointmentSchema.safeParse({
      patientId,
      providerId,
      departmentId,
      scheduledStart,
      scheduledEnd,
      reason,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid appointment details');
      return;
    }
    createMutation.mutate(parsed.data);
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
        <strong>Least-Privilege Scope:</strong> Receptionists manage patient
        demographics and appointment check-ins. Clinical diagnoses, encounter notes, and
        lab results are withheld by the backend.
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-base font-semibold text-slate-900">
            Schedule Appointment
          </h2>
          <form onSubmit={handleSubmit} className="space-y-3" noValidate>
            <div>
              <label
                htmlFor="apt-patient"
                className="block text-xs font-medium text-slate-700"
              >
                Patient
              </label>
              <select
                id="apt-patient"
                value={patientId}
                onChange={(e) => setPatientId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {(patientsQuery.data?.patients ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName} ({p.mrn})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="apt-provider"
                className="block text-xs font-medium text-slate-700"
              >
                Provider
              </label>
              <select
                id="apt-provider"
                value={providerId}
                onChange={(e) => {
                  const nextProv = e.target.value;
                  setProviderId(nextProv);
                  const found = directoryQuery.data?.providers.find(
                    (pr) => pr.id === nextProv,
                  );
                  if (found) setDepartmentId(found.departmentId);
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {(directoryQuery.data?.providers ?? [])
                  .filter((p) => p.role === 'DOCTOR')
                  .map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.fullName}
                    </option>
                  ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <label className="block text-xs font-medium text-slate-700">
                Start Time (UTC ISO)
                <input
                  value={scheduledStart}
                  onChange={(e) => setScheduledStart(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                End Time (UTC ISO)
                <input
                  value={scheduledEnd}
                  onChange={(e) => setScheduledEnd(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
                />
              </label>
            </div>

            <div>
              <label
                htmlFor="apt-reason"
                className="block text-xs font-medium text-slate-700"
              >
                Visit Reason
              </label>
              <input
                id="apt-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g., Synthetic follow-up visit"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            {formError && (
              <p role="alert" className="text-xs font-medium text-rose-700">
                {formError}
              </p>
            )}
            {createMutation.error && <ErrorBanner error={createMutation.error} />}

            <button
              type="submit"
              disabled={createMutation.isPending}
              className="w-full rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {createMutation.isPending ? 'Scheduling...' : 'Create Appointment'}
            </button>
          </form>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          <h2 className="mb-3 text-base font-semibold text-slate-900">
            Daily Appointment Schedule & Check-In
          </h2>
          {appointmentsQuery.isLoading ? (
            <LoadingState label="Loading hospital schedule..." />
          ) : appointmentsQuery.error ? (
            <ErrorBanner error={appointmentsQuery.error} />
          ) : !appointmentsQuery.data?.appointments.length ? (
            <EmptyState
              title="No appointments scheduled"
              description="Use the booking form to schedule a patient visit."
            />
          ) : (
            <ul className="space-y-3">
              {appointmentsQuery.data.appointments.map((apt) => (
                <li
                  key={apt.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3.5"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {apt.patientName}
                      </span>
                      <StatusBadge label={apt.status} />
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      {apt.providerName} ({apt.departmentName}) •{' '}
                      {new Date(apt.scheduledStart).toLocaleString()}
                    </p>
                  </div>
                  {apt.status === 'SCHEDULED' && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          checkInMutation.mutate({ id: apt.id, status: 'CHECKED_IN' })
                        }
                        className="rounded-md bg-sky-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-800"
                      >
                        Check In
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          checkInMutation.mutate({ id: apt.id, status: 'CANCELLED' })
                        }
                        className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
