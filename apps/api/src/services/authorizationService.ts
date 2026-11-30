import crypto from 'node:crypto';
import {
  AppointmentView,
  AuditLogView,
  AuthenticatedUser,
  ClinicalEncounterView,
  InvoiceView,
  LabOrderView,
  PatientSummary,
  PrescriptionView,
} from '@medicore/shared';
import { db } from '../data/syntheticStore';

export function recordAuditEvent(params: {
  actor: AuthenticatedUser;
  action: string;
  resourceType: string;
  resourceId: string;
  outcome: 'ALLOWED' | 'DENIED';
  reason?: string;
  requestId: string;
}): AuditLogView {
  const entry: AuditLogView = {
    id: `aud-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    actorId: params.actor.id,
    actorRole: params.actor.role,
    action: params.action,
    resourceType: params.resourceType,
    resourceId: params.resourceId,
    outcome: params.outcome,
    reason: params.reason,
    requestId: params.requestId,
  };
  db.auditLogs.unshift(entry);
  return entry;
}

/**
 * Checks whether a clinician (Doctor or Nurse) has an active care relationship
 * with the target patient AND whether the patient has granted care-team consent.
 */
export function hasClinicalRelationshipAndConsent(
  user: AuthenticatedUser,
  patient: PatientSummary,
): { allowed: boolean; reason: string } {
  if (user.role === 'PATIENT') {
    const isSelf = user.patientProfileId === patient.id;
    return isSelf
      ? { allowed: true, reason: 'Patient accessing own record' }
      : { allowed: false, reason: 'Cross-patient record access denied' };
  }

  if (user.role !== 'DOCTOR' && user.role !== 'NURSE') {
    return {
      allowed: false,
      reason: `Role ${user.role} lacks clinical record privileges`,
    };
  }

  if (!patient.consentGrantedToCareTeam) {
    return {
      allowed: false,
      reason: 'Patient has revoked care-team clinical data consent',
    };
  }

  if (user.role === 'DOCTOR') {
    const isPrimary = patient.primaryProviderId === user.providerProfileId;
    const hasAppointment = db.appointments.some(
      (a) => a.patientId === patient.id && a.providerId === user.providerProfileId,
    );
    return isPrimary || hasAppointment
      ? { allowed: true, reason: 'Assigned attending doctor with consent' }
      : { allowed: false, reason: 'Doctor is not assigned to this patient' };
  }

  // Nurse: permitted for patients receiving care in the nurse's assigned department
  const hasDepartmentCare = db.appointments.some(
    (a) => a.patientId === patient.id && a.departmentId === user.departmentId,
  );
  return hasDepartmentCare
    ? { allowed: true, reason: 'Assigned department nurse with patient consent' }
    : { allowed: false, reason: 'Nurse is outside patient care department' };
}

export function filterPatientsForUser(user: AuthenticatedUser): PatientSummary[] {
  switch (user.role) {
    case 'PATIENT':
      return db.patients.filter((p) => p.id === user.patientProfileId);
    case 'RECEPTIONIST':
      // Receptionists see demographic/scheduling directory only (no clinical notes)
      return db.patients;
    case 'DOCTOR':
    case 'NURSE':
      return db.patients.filter(
        (p) => hasClinicalRelationshipAndConsent(user, p).allowed,
      );
    case 'LAB_TECHNICIAN':
    case 'BILLING_OFFICER':
    case 'ADMIN':
      // Least-privilege: these roles do not browse the full patient demographic directory
      return [];
  }
}

export function filterAppointmentsForUser(user: AuthenticatedUser): AppointmentView[] {
  switch (user.role) {
    case 'PATIENT':
      return db.appointments.filter((a) => a.patientId === user.patientProfileId);
    case 'DOCTOR':
      return db.appointments.filter((a) => a.providerId === user.providerProfileId);
    case 'NURSE':
      return db.appointments.filter((a) => a.departmentId === user.departmentId);
    case 'RECEPTIONIST':
    case 'ADMIN':
      return db.appointments;
    case 'LAB_TECHNICIAN':
    case 'BILLING_OFFICER':
      return [];
  }
}

export function filterEncountersForUser(
  user: AuthenticatedUser,
): ClinicalEncounterView[] {
  if (user.role === 'PATIENT') {
    return db.encounters.filter((e) => e.patientId === user.patientProfileId);
  }

  if (user.role === 'DOCTOR' || user.role === 'NURSE') {
    return db.encounters
      .filter((e) => {
        const patient = db.patients.find((p) => p.id === e.patientId);
        if (!patient) return false;
        return hasClinicalRelationshipAndConsent(user, patient).allowed;
      })
      .map((e) => {
        // Nurses see encounter summary & vitals/notes, while prescription authoring/details
        // can remain scoped appropriately (here doctors see full prescriptions; nurses see care summary)
        if (user.role === 'NURSE') {
          return {
            ...e,
            prescriptions: undefined,
          };
        }
        return e;
      });
  }

  return [];
}

export function filterLabOrdersForUser(user: AuthenticatedUser): LabOrderView[] {
  switch (user.role) {
    case 'PATIENT':
      return db.labOrders.filter((l) => l.patientId === user.patientProfileId);
    case 'LAB_TECHNICIAN':
      return db.labOrders;
    case 'DOCTOR':
    case 'NURSE':
      return db.labOrders.filter((l) => {
        const patient = db.patients.find((p) => p.id === l.patientId);
        return patient
          ? hasClinicalRelationshipAndConsent(user, patient).allowed
          : false;
      });
    case 'RECEPTIONIST':
    case 'BILLING_OFFICER':
    case 'ADMIN':
      return [];
  }
}

export function filterInvoicesForUser(user: AuthenticatedUser): InvoiceView[] {
  switch (user.role) {
    case 'PATIENT':
      return db.invoices.filter((i) => i.patientId === user.patientProfileId);
    case 'BILLING_OFFICER':
      return db.invoices;
    default:
      return [];
  }
}

export function filterPrescriptionsForUser(user: AuthenticatedUser): PrescriptionView[] {
  if (user.role === 'PATIENT') {
    return db.prescriptions.filter((rx) => rx.patientId === user.patientProfileId);
  }

  if (user.role === 'DOCTOR') {
    return db.prescriptions.filter((rx) => {
      const patient = db.patients.find((p) => p.id === rx.patientId);
      return patient ? hasClinicalRelationshipAndConsent(user, patient).allowed : false;
    });
  }

  return [];
}
