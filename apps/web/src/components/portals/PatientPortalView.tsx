'use client';

import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AppointmentView,
  ClinicalEncounterView,
  InvoiceView,
  LabOrderView,
  PatientSummary,
} from '@medicore/shared';
import { apiRequest } from '@/lib/apiClient';
import { useAuth } from '@/lib/authContext';
import { EmptyState, ErrorBanner, LoadingState } from '@/components/StateFeedback';
import { StatusBadge } from '@/components/StatusBadge';

export function PatientPortalView() {
  const { token, user } = useAuth();
  const queryClient = useQueryClient();

  const patientsQuery = useQuery({
    queryKey: ['patient', 'profile'],
    queryFn: () => apiRequest<{ patients: PatientSummary[] }>('/patients', { token }),
    enabled: Boolean(token),
  });

  const appointmentsQuery = useQuery({
    queryKey: ['patient', 'appointments'],
    queryFn: () =>
      apiRequest<{ appointments: AppointmentView[] }>('/appointments', { token }),
    enabled: Boolean(token),
  });

  const encountersQuery = useQuery({
    queryKey: ['patient', 'encounters'],
    queryFn: () =>
      apiRequest<{ encounters: ClinicalEncounterView[] }>('/encounters', { token }),
    enabled: Boolean(token),
  });

  const labsQuery = useQuery({
    queryKey: ['patient', 'labs'],
    queryFn: () => apiRequest<{ labOrders: LabOrderView[] }>('/lab-orders', { token }),
    enabled: Boolean(token),
  });

  const invoicesQuery = useQuery({
    queryKey: ['patient', 'invoices'],
    queryFn: () => apiRequest<{ invoices: InvoiceView[] }>('/invoices', { token }),
    enabled: Boolean(token),
  });

  const consentMutation = useMutation({
    mutationFn: (consentGrantedToCareTeam: boolean) =>
      apiRequest<{ patient: PatientSummary }>(
        `/patients/${user?.patientProfileId}/consent`,
        {
          method: 'PATCH',
          token,
          body: { consentGrantedToCareTeam },
        },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['patient', 'profile'] });
    },
  });

  if (patientsQuery.isLoading) {
    return <LoadingState label="Loading your personal health summary..." />;
  }

  if (patientsQuery.error) {
    return <ErrorBanner error={patientsQuery.error} />;
  }

  const profile = patientsQuery.data?.patients[0];

  return (
    <div className="space-y-6">
      {profile && (
        <section
          aria-labelledby="patient-profile-heading"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2
                id="patient-profile-heading"
                className="text-lg font-semibold text-slate-900"
              >
                Patient Profile & Care-Team Consent
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                MRN: <span className="font-mono">{profile.mrn}</span> • Primary
                Provider: <strong>{profile.primaryProviderName}</strong> • Plan:{' '}
                {profile.insurancePlan}
              </p>
            </div>
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5">
              <div>
                <p className="text-xs font-medium text-slate-700">
                  Care-Team Clinical Consent
                </p>
                <p className="text-xs text-slate-500">
                  {profile.consentGrantedToCareTeam
                    ? 'Assigned clinicians can view clinical notes'
                    : 'Clinical notes locked from care team'}
                </p>
              </div>
              <button
                type="button"
                disabled={consentMutation.isPending}
                onClick={() =>
                  consentMutation.mutate(!profile.consentGrantedToCareTeam)
                }
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition ${
                  profile.consentGrantedToCareTeam
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-teal-700 hover:bg-teal-800'
                }`}
              >
                {profile.consentGrantedToCareTeam ? 'Revoke Consent' : 'Grant Consent'}
              </button>
            </div>
          </div>
          {consentMutation.error && (
            <div className="mt-3">
              <ErrorBanner error={consentMutation.error} />
            </div>
          )}
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section
          aria-labelledby="patient-appointments-heading"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <h2
            id="patient-appointments-heading"
            className="mb-3 text-base font-semibold text-slate-900"
          >
            My Upcoming Appointments
          </h2>
          {appointmentsQuery.isLoading ? (
            <LoadingState label="Loading appointments..." />
          ) : appointmentsQuery.error ? (
            <ErrorBanner error={appointmentsQuery.error} />
          ) : !appointmentsQuery.data?.appointments.length ? (
            <EmptyState
              title="No appointments scheduled"
              description="Contact reception to book an outpatient visit."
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
                      {apt.departmentName} — {apt.providerName}
                    </span>
                    <StatusBadge label={apt.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{apt.reason}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {new Date(apt.scheduledStart).toLocaleString()}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          aria-labelledby="patient-labs-heading"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <h2
            id="patient-labs-heading"
            className="mb-3 text-base font-semibold text-slate-900"
          >
            My Laboratory Results
          </h2>
          {labsQuery.isLoading ? (
            <LoadingState label="Loading lab results..." />
          ) : labsQuery.error ? (
            <ErrorBanner error={labsQuery.error} />
          ) : !labsQuery.data?.labOrders.length ? (
            <EmptyState
              title="No lab orders on file"
              description="Diagnostic lab results ordered by your clinician will appear here."
            />
          ) : (
            <ul className="space-y-3">
              {labsQuery.data.labOrders.map((lab) => (
                <li
                  key={lab.id}
                  className="rounded-xl border border-slate-100 bg-slate-50 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {lab.testName}
                    </span>
                    <StatusBadge label={lab.status} />
                  </div>
                  {lab.result ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-700">
                      <span className="font-semibold">
                        {lab.result.value} {lab.result.unit}
                      </span>
                      <span className="text-slate-500">
                        (Ref: {lab.result.referenceRange})
                      </span>
                      <StatusBadge label={lab.result.abnormalFlag} />
                    </div>
                  ) : (
                    <p className="mt-1 text-xs text-slate-500">
                      Pending laboratory verification
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section
          aria-labelledby="patient-encounters-heading"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <h2
            id="patient-encounters-heading"
            className="mb-3 text-base font-semibold text-slate-900"
          >
            Clinical Encounters & Prescriptions
          </h2>
          {encountersQuery.isLoading ? (
            <LoadingState label="Loading encounters..." />
          ) : encountersQuery.error ? (
            <ErrorBanner error={encountersQuery.error} />
          ) : !encountersQuery.data?.encounters.length ? (
            <EmptyState
              title="No clinical encounters recorded"
              description="Completed visits and prescriptions appear here."
            />
          ) : (
            <ul className="space-y-3">
              {encountersQuery.data.encounters.map((enc) => (
                <li
                  key={enc.id}
                  className="rounded-xl border border-slate-100 bg-slate-50 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {enc.chiefComplaint}
                    </span>
                    <StatusBadge label={enc.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {enc.diagnosisSummary} ({enc.diagnosisCode})
                  </p>
                  {enc.clinicalNotes && (
                    <p className="mt-1 text-xs text-slate-700">{enc.clinicalNotes}</p>
                  )}
                  {enc.prescriptions && enc.prescriptions.length > 0 && (
                    <div className="mt-2 rounded-lg border border-teal-100 bg-white p-2 text-xs">
                      <p className="font-semibold text-teal-800">Prescriptions:</p>
                      {enc.prescriptions.map((rx) => (
                        <p key={rx.id} className="text-slate-700">
                          {rx.medication} — {rx.dosage} ({rx.frequency})
                        </p>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          aria-labelledby="patient-invoices-heading"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <h2
            id="patient-invoices-heading"
            className="mb-3 text-base font-semibold text-slate-900"
          >
            My Billing Statements
          </h2>
          {invoicesQuery.isLoading ? (
            <LoadingState label="Loading statements..." />
          ) : invoicesQuery.error ? (
            <ErrorBanner error={invoicesQuery.error} />
          ) : !invoicesQuery.data?.invoices.length ? (
            <EmptyState
              title="No billing statements"
              description="Statements issued after encounters will appear here."
            />
          ) : (
            <ul className="space-y-3">
              {invoicesQuery.data.invoices.map((inv) => (
                <li
                  key={inv.id}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-3.5"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {inv.invoiceNumber} — {inv.serviceCategory}
                    </p>
                    <p className="text-xs text-slate-500">
                      Issued {new Date(inv.issuedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-slate-900">
                      ${(inv.amountCents / 100).toFixed(2)}
                    </p>
                    <StatusBadge label={inv.status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
