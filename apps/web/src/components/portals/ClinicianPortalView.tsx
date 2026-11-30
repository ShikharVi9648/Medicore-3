'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AppointmentView,
  ClinicalEncounterView,
  LabOrderView,
  PatientSummary,
} from '@medicore/shared';
import { apiRequest } from '@/lib/apiClient';
import { useAuth } from '@/lib/authContext';
import { EmptyState, ErrorBanner, LoadingState } from '@/components/StateFeedback';
import { StatusBadge } from '@/components/StatusBadge';

export function ClinicianPortalView() {
  const { token, user } = useAuth();
  const queryClient = useQueryClient();
  const [probeEncounterId, setProbeEncounterId] = useState('enc-002');
  const [probeResult, setProbeResult] = useState<string | null>(null);
  const [probeError, setProbeError] = useState<unknown>(null);

  const patientsQuery = useQuery({
    queryKey: ['clinician', 'patients'],
    queryFn: () => apiRequest<{ patients: PatientSummary[] }>('/patients', { token }),
    enabled: Boolean(token),
  });

  const appointmentsQuery = useQuery({
    queryKey: ['clinician', 'appointments'],
    queryFn: () =>
      apiRequest<{ appointments: AppointmentView[] }>('/appointments', { token }),
    enabled: Boolean(token),
  });

  const encountersQuery = useQuery({
    queryKey: ['clinician', 'encounters'],
    queryFn: () =>
      apiRequest<{ encounters: ClinicalEncounterView[] }>('/encounters', { token }),
    enabled: Boolean(token),
  });

  const labsQuery = useQuery({
    queryKey: ['clinician', 'labs'],
    queryFn: () => apiRequest<{ labOrders: LabOrderView[] }>('/lab-orders', { token }),
    enabled: Boolean(token),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiRequest(`/appointments/${id}/status`, {
        method: 'PATCH',
        token,
        body: { status },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clinician', 'appointments'] });
    },
  });

  async function handleRecordProbe(e: React.FormEvent) {
    e.preventDefault();
    setProbeError(null);
    setProbeResult(null);
    try {
      const data = await apiRequest<{ encounter: ClinicalEncounterView }>(
        `/encounters/${encodeURIComponent(probeEncounterId.trim())}`,
        { token },
      );
      setProbeResult(
        `Authorized: ${data.encounter.patientName} — ${data.encounter.chiefComplaint}`,
      );
    } catch (err) {
      setProbeError(err);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4 text-xs text-teal-900">
        <strong>Relationship & Consent Scope Active:</strong> Only patients assigned to
        your care relationship with active consent appear below. Unassigned or
        consent-revoked clinical records are blocked server-side and audited.
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-base font-semibold text-slate-900">
            Assigned Consented Patients
          </h2>
          {patientsQuery.isLoading ? (
            <LoadingState label="Loading consented patient panel..." />
          ) : patientsQuery.error ? (
            <ErrorBanner error={patientsQuery.error} />
          ) : !patientsQuery.data?.patients.length ? (
            <EmptyState
              title="No consented patients assigned"
              description="Patients appear here when assigned to you with care-team consent enabled."
            />
          ) : (
            <ul className="space-y-3">
              {patientsQuery.data.patients.map((patient) => (
                <li
                  key={patient.id}
                  className="rounded-xl border border-slate-100 bg-slate-50 p-3.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900">
                      {patient.fullName}
                    </span>
                    <span className="font-mono text-xs text-slate-500">
                      {patient.mrn}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    DOB: {patient.dateOfBirth} • Primary: {patient.primaryProviderName}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-base font-semibold text-slate-900">
            Scheduled Clinical Queue
          </h2>
          {appointmentsQuery.isLoading ? (
            <LoadingState label="Loading appointments..." />
          ) : appointmentsQuery.error ? (
            <ErrorBanner error={appointmentsQuery.error} />
          ) : !appointmentsQuery.data?.appointments.length ? (
            <EmptyState
              title="No appointments in queue"
              description="Upcoming appointments for your scope will appear here."
            />
          ) : (
            <ul className="space-y-3">
              {appointmentsQuery.data.appointments.map((apt) => (
                <li
                  key={apt.id}
                  className="rounded-xl border border-slate-100 bg-slate-50 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {apt.patientName}
                    </span>
                    <StatusBadge label={apt.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{apt.reason}</p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {apt.status === 'CHECKED_IN' && (
                      <button
                        type="button"
                        onClick={() =>
                          statusMutation.mutate({ id: apt.id, status: 'IN_PROGRESS' })
                        }
                        className="rounded-md bg-teal-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-teal-800"
                      >
                        Start Encounter
                      </button>
                    )}
                    {apt.status === 'IN_PROGRESS' && (
                      <button
                        type="button"
                        onClick={() =>
                          statusMutation.mutate({ id: apt.id, status: 'COMPLETED' })
                        }
                        className="rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800"
                      >
                        Mark Completed
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-base font-semibold text-slate-900">
            Clinical Encounters {user?.role === 'NURSE' ? '(Care Summary)' : '& Prescriptions'}
          </h2>
          {encountersQuery.isLoading ? (
            <LoadingState label="Loading encounters..." />
          ) : encountersQuery.error ? (
            <ErrorBanner error={encountersQuery.error} />
          ) : !encountersQuery.data?.encounters.length ? (
            <EmptyState
              title="No permitted encounters"
              description="Only encounters for assigned, consented patients are shown."
            />
          ) : (
            <ul className="space-y-3">
              {encountersQuery.data.encounters.map((enc) => (
                <li
                  key={enc.id}
                  className="rounded-xl border border-slate-100 bg-slate-50 p-3.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900">
                      {enc.patientName} — {enc.chiefComplaint}
                    </span>
                    <StatusBadge label={enc.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{enc.clinicalNotes}</p>
                  {user?.role === 'NURSE' ? (
                    <p className="mt-2 text-xs italic text-slate-500">
                      Prescription authoring view is restricted to attending physicians.
                    </p>
                  ) : (
                    enc.prescriptions &&
                    enc.prescriptions.length > 0 && (
                      <div className="mt-2 rounded-lg bg-white p-2 text-xs text-slate-700">
                        {enc.prescriptions.map((rx) => (
                          <p key={rx.id}>
                            Rx: <strong>{rx.medication}</strong> ({rx.dosage},{' '}
                            {rx.frequency})
                          </p>
                        ))}
                      </div>
                    )
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-base font-semibold text-slate-900">
            Consented Patient Lab Results
          </h2>
          {labsQuery.isLoading ? (
            <LoadingState label="Loading lab results..." />
          ) : labsQuery.error ? (
            <ErrorBanner error={labsQuery.error} />
          ) : !labsQuery.data?.labOrders.length ? (
            <EmptyState
              title="No accessible lab orders"
              description="Lab orders for consented patients appear here."
            />
          ) : (
            <ul className="space-y-3">
              {labsQuery.data.labOrders.map((lab) => (
                <li
                  key={lab.id}
                  className="rounded-xl border border-slate-100 bg-slate-50 p-3.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900">
                      {lab.patientName}: {lab.testName}
                    </span>
                    <StatusBadge label={lab.status} />
                  </div>
                  {lab.result && (
                    <p className="mt-1 text-xs text-slate-700">
                      Result: {lab.result.value} {lab.result.unit} (
                      {lab.result.abnormalFlag})
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          Server-Side Record Boundary Check (IDOR / Consent Verification)
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          Try requesting <code>enc-001</code> (assigned/consented),{' '}
          <code>enc-002</code> (unassigned patient), or <code>enc-003</code> (patient
          revoked consent) to verify backend enforcement and audit logging.
        </p>
        <form onSubmit={handleRecordProbe} className="mt-3 flex flex-wrap gap-3">
          <input
            aria-label="Encounter ID to verify"
            value={probeEncounterId}
            onChange={(e) => setProbeEncounterId(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-teal-600 focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-lg bg-slate-800 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-900"
          >
            Request Encounter via API
          </button>
        </form>
        {probeResult && (
          <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
            {probeResult}
          </p>
        )}
        {Boolean(probeError) && (
          <div className="mt-3">
            <ErrorBanner error={probeError} />
          </div>
        )}
      </section>
    </div>
  );
}
