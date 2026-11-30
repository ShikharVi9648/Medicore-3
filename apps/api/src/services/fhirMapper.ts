import {
  AppointmentView,
  ClinicalEncounterView,
  LabOrderView,
  PatientSummary,
} from '@medicore/shared';

export interface FhirResource {
  resourceType: 'Patient' | 'Appointment' | 'Encounter' | 'Observation' | 'Bundle';
  id: string;
  [key: string]: unknown;
}

export function toFhirPatient(patient: PatientSummary): FhirResource {
  return {
    resourceType: 'Patient',
    id: patient.id,
    meta: { tag: [{ system: 'https://medicore.local/synthetic', code: 'SYNTHETIC' }] },
    identifier: [
      {
        system: 'https://medicore.local/mrn',
        value: patient.mrn,
      },
    ],
    name: [{ text: patient.fullName }],
    birthDate: patient.dateOfBirth,
    telecom: [
      { system: 'phone', value: patient.phone },
      { system: 'email', value: patient.email },
    ],
  };
}

export function toFhirAppointment(appointment: AppointmentView): FhirResource {
  const statusMap: Record<AppointmentView['status'], string> = {
    SCHEDULED: 'booked',
    CHECKED_IN: 'arrived',
    IN_PROGRESS: 'checked-in',
    COMPLETED: 'fulfilled',
    CANCELLED: 'cancelled',
  };

  return {
    resourceType: 'Appointment',
    id: appointment.id,
    status: statusMap[appointment.status],
    description: appointment.reason,
    start: appointment.scheduledStart,
    end: appointment.scheduledEnd,
    participant: [
      { actor: { reference: `Patient/${appointment.patientId}`, display: appointment.patientName }, status: 'accepted' },
      { actor: { reference: `Practitioner/${appointment.providerId}`, display: appointment.providerName }, status: 'accepted' },
    ],
  };
}

export function toFhirEncounter(encounter: ClinicalEncounterView): FhirResource {
  return {
    resourceType: 'Encounter',
    id: encounter.id,
    status: encounter.status === 'COMPLETED' ? 'finished' : 'in-progress',
    class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'AMB', display: 'ambulatory' },
    subject: { reference: `Patient/${encounter.patientId}`, display: encounter.patientName },
    period: { start: encounter.encounterDate },
    reasonCode: [{ text: encounter.chiefComplaint }],
  };
}

export function toFhirObservation(lab: LabOrderView): FhirResource {
  return {
    resourceType: 'Observation',
    id: lab.id,
    status: lab.status === 'COMPLETED' ? 'final' : 'registered',
    code: {
      coding: [{ system: 'https://medicore.local/lab-codes', code: lab.testCode, display: lab.testName }],
      text: lab.testName,
    },
    subject: { reference: `Patient/${lab.patientId}`, display: lab.patientName },
    effectiveDateTime: lab.result?.verifiedAt ?? lab.orderedAt,
    ...(lab.result
      ? {
          valueString: `${lab.result.value} ${lab.result.unit}`,
          referenceRange: [{ text: lab.result.referenceRange }],
          interpretation: [{ text: lab.result.abnormalFlag }],
        }
      : {}),
  };
}
