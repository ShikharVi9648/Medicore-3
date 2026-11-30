import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  AuthenticatedUser,
  createAppointmentSchema,
  updateInvoiceStatusSchema,
  updateLabResultSchema,
} from '@medicore/shared';
import { db } from '../data/syntheticStore';
import { ConflictError, ForbiddenError, NotFoundError } from '../lib/errors';
import { sendSuccess } from '../lib/response';
import { authenticate, requireRoles } from '../middleware/auth';
import {
  filterAppointmentsForUser,
  filterEncountersForUser,
  filterInvoicesForUser,
  filterLabOrdersForUser,
  filterPatientsForUser,
  hasClinicalRelationshipAndConsent,
  recordAuditEvent,
} from '../services/authorizationService';

export const portalRouter = Router();

portalRouter.use(authenticate);

// -----------------------------------------------------------------------------
// Reference directory for scheduling dropdowns (Receptionist, Doctor, Nurse, Admin)
// -----------------------------------------------------------------------------
portalRouter.get(
  '/directory/providers',
  requireRoles('RECEPTIONIST', 'DOCTOR', 'NURSE', 'ADMIN', 'PATIENT'),
  (_req, res) => {
    sendSuccess(res, {
      departments: db.departments,
      providers: db.providers,
    });
  },
);

// -----------------------------------------------------------------------------
// Patients (Role + Record-Relationship + Consent enforced)
// -----------------------------------------------------------------------------
portalRouter.get(
  '/patients',
  requireRoles('PATIENT', 'DOCTOR', 'NURSE', 'RECEPTIONIST'),
  (_req, res) => {
    const user = res.locals.user as AuthenticatedUser;
    const patients = filterPatientsForUser(user);
    sendSuccess(res, { patients }, 200, { total: patients.length });
  },
);

portalRouter.get('/patients/:id', (req, res, next) => {
  try {
    const user = res.locals.user as AuthenticatedUser;
    const patient = db.patients.find((p) => p.id === req.params.id);
    if (!patient) {
      throw new NotFoundError('Patient record not found');
    }

    if (user.role === 'RECEPTIONIST') {
      recordAuditEvent({
        actor: user,
        action: 'READ_PATIENT_DEMOGRAPHICS',
        resourceType: 'Patient',
        resourceId: patient.id,
        outcome: 'ALLOWED',
        reason: 'Receptionist demographic check-in access',
        requestId: res.locals.requestId,
      });
      sendSuccess(res, { patient });
      return;
    }

    const check = hasClinicalRelationshipAndConsent(user, patient);
    if (!check.allowed) {
      recordAuditEvent({
        actor: user,
        action: 'READ_PATIENT_RECORD',
        resourceType: 'Patient',
        resourceId: patient.id,
        outcome: 'DENIED',
        reason: check.reason,
        requestId: res.locals.requestId,
      });
      throw new ForbiddenError(check.reason);
    }

    recordAuditEvent({
      actor: user,
      action: 'READ_PATIENT_RECORD',
      resourceType: 'Patient',
      resourceId: patient.id,
      outcome: 'ALLOWED',
      reason: check.reason,
      requestId: res.locals.requestId,
    });
    sendSuccess(res, { patient });
  } catch (err) {
    next(err);
  }
});

// Patient self-service consent toggle (only the patient themselves can change it)
const consentToggleSchema = z.object({
  consentGrantedToCareTeam: z.boolean(),
});

portalRouter.patch(
  '/patients/:id/consent',
  requireRoles('PATIENT'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const patient = db.patients.find((p) => p.id === req.params.id);
      if (!patient) {
        throw new NotFoundError('Patient record not found');
      }

      if (user.patientProfileId !== patient.id) {
        recordAuditEvent({
          actor: user,
          action: 'UPDATE_CONSENT',
          resourceType: 'PatientConsent',
          resourceId: patient.id,
          outcome: 'DENIED',
          reason: 'Cannot modify another patient consent preference',
          requestId: res.locals.requestId,
        });
        throw new ForbiddenError('You may only update your own consent settings');
      }

      const body = consentToggleSchema.parse(req.body);
      patient.consentGrantedToCareTeam = body.consentGrantedToCareTeam;

      recordAuditEvent({
        actor: user,
        action: 'UPDATE_CONSENT',
        resourceType: 'PatientConsent',
        resourceId: patient.id,
        outcome: 'ALLOWED',
        reason: `Care-team consent set to ${body.consentGrantedToCareTeam}`,
        requestId: res.locals.requestId,
      });

      sendSuccess(res, { patient });
    } catch (err) {
      next(err);
    }
  },
);

// -----------------------------------------------------------------------------
// Clinical Encounters (Strictly Patient (self) & Assigned Clinician with Consent)
// -----------------------------------------------------------------------------
portalRouter.get(
  '/encounters',
  requireRoles('PATIENT', 'DOCTOR', 'NURSE'),
  (_req, res) => {
    const user = res.locals.user as AuthenticatedUser;
    const encounters = filterEncountersForUser(user);
    sendSuccess(res, { encounters }, 200, { total: encounters.length });
  },
);

portalRouter.get('/encounters/:id', (req, res, next) => {
  try {
    const user = res.locals.user as AuthenticatedUser;
    const encounter = db.encounters.find((e) => e.id === req.params.id);
    if (!encounter) {
      throw new NotFoundError('Clinical encounter not found');
    }

    const patient = db.patients.find((p) => p.id === encounter.patientId);
    if (!patient) {
      throw new NotFoundError('Associated patient not found');
    }

    const check = hasClinicalRelationshipAndConsent(user, patient);
    if (!check.allowed) {
      recordAuditEvent({
        actor: user,
        action: 'READ_ENCOUNTER',
        resourceType: 'ClinicalEncounter',
        resourceId: encounter.id,
        outcome: 'DENIED',
        reason: check.reason,
        requestId: res.locals.requestId,
      });
      throw new ForbiddenError(check.reason);
    }

    recordAuditEvent({
      actor: user,
      action: 'READ_ENCOUNTER',
      resourceType: 'ClinicalEncounter',
      resourceId: encounter.id,
      outcome: 'ALLOWED',
      reason: check.reason,
      requestId: res.locals.requestId,
    });

    const scopedEncounter =
      user.role === 'NURSE' ? { ...encounter, prescriptions: undefined } : encounter;

    sendSuccess(res, { encounter: scopedEncounter });
  } catch (err) {
    next(err);
  }
});

// -----------------------------------------------------------------------------
// Appointments (Scheduling, Overlap Prevention, Role-Scoped View)
// -----------------------------------------------------------------------------
portalRouter.get(
  '/appointments',
  requireRoles('PATIENT', 'DOCTOR', 'NURSE', 'RECEPTIONIST', 'ADMIN'),
  (_req, res) => {
    const user = res.locals.user as AuthenticatedUser;
    const appointments = filterAppointmentsForUser(user);
    sendSuccess(res, { appointments }, 200, { total: appointments.length });
  },
);

portalRouter.post(
  '/appointments',
  requireRoles('RECEPTIONIST', 'PATIENT'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const input = createAppointmentSchema.parse(req.body);

      if (user.role === 'PATIENT' && user.patientProfileId !== input.patientId) {
        throw new ForbiddenError('Patients can only book appointments for themselves');
      }

      const patient = db.patients.find((p) => p.id === input.patientId);
      if (!patient) {
        throw new NotFoundError('Target patient does not exist');
      }

      const provider = db.providers.find((p) => p.id === input.providerId);
      if (!provider) {
        throw new NotFoundError('Target provider does not exist');
      }

      const department = db.departments.find((d) => d.id === input.departmentId);
      if (!department) {
        throw new NotFoundError('Target department does not exist');
      }

      const startMs = Date.parse(input.scheduledStart);
      const endMs = Date.parse(input.scheduledEnd);
      if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
        throw new ConflictError('Appointment end time must be after start time');
      }

      const hasOverlap = db.appointments.some((existing) => {
        if (existing.status === 'CANCELLED') return false;
        if (existing.providerId !== input.providerId) return false;
        const exStart = Date.parse(existing.scheduledStart);
        const exEnd = Date.parse(existing.scheduledEnd);
        return startMs < exEnd && endMs > exStart;
      });

      if (hasOverlap) {
        throw new ConflictError(
          'Selected provider already has an overlapping appointment in this time slot',
        );
      }

      const created = {
        id: `apt-${crypto.randomUUID().slice(0, 8)}`,
        patientId: patient.id,
        patientName: patient.fullName,
        providerId: provider.id,
        providerName: provider.fullName,
        departmentId: department.id,
        departmentName: department.name,
        scheduledStart: input.scheduledStart,
        scheduledEnd: input.scheduledEnd,
        status: 'SCHEDULED' as const,
        reason: input.reason,
      };

      db.appointments.push(created);

      recordAuditEvent({
        actor: user,
        action: 'CREATE_APPOINTMENT',
        resourceType: 'Appointment',
        resourceId: created.id,
        outcome: 'ALLOWED',
        reason: 'Scheduled appointment without provider time conflict',
        requestId: res.locals.requestId,
      });

      sendSuccess(res, { appointment: created }, 201);
    } catch (err) {
      next(err);
    }
  },
);

const updateAppointmentStatusSchema = z.object({
  status: z.enum(['CHECKED_IN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']),
});

portalRouter.patch(
  '/appointments/:id/status',
  requireRoles('RECEPTIONIST', 'DOCTOR', 'NURSE'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const appointment = db.appointments.find((a) => a.id === req.params.id);
      if (!appointment) {
        throw new NotFoundError('Appointment not found');
      }

      if (
        user.role === 'DOCTOR' &&
        appointment.providerId !== user.providerProfileId
      ) {
        throw new ForbiddenError('Cannot modify another provider appointment');
      }

      const parsed = updateAppointmentStatusSchema.parse(req.body);
      appointment.status = parsed.status;

      recordAuditEvent({
        actor: user,
        action: 'UPDATE_APPOINTMENT_STATUS',
        resourceType: 'Appointment',
        resourceId: appointment.id,
        outcome: 'ALLOWED',
        reason: `Transitioned appointment status to ${parsed.status}`,
        requestId: res.locals.requestId,
      });

      sendSuccess(res, { appointment });
    } catch (err) {
      next(err);
    }
  },
);

// -----------------------------------------------------------------------------
// Laboratory Orders & Results
// -----------------------------------------------------------------------------
portalRouter.get(
  '/lab-orders',
  requireRoles('PATIENT', 'DOCTOR', 'NURSE', 'LAB_TECHNICIAN'),
  (_req, res) => {
    const user = res.locals.user as AuthenticatedUser;
    const labOrders = filterLabOrdersForUser(user);
    sendSuccess(res, { labOrders }, 200, { total: labOrders.length });
  },
);

portalRouter.patch(
  '/lab-orders/:id/result',
  requireRoles('LAB_TECHNICIAN'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const labOrder = db.labOrders.find((l) => l.id === req.params.id);
      if (!labOrder) {
        throw new NotFoundError('Lab order not found');
      }

      const input = updateLabResultSchema.parse(req.body);
      labOrder.status = 'COMPLETED';
      labOrder.result = {
        value: input.resultValue,
        unit: input.unit,
        referenceRange: input.referenceRange,
        abnormalFlag: input.abnormalFlag,
        verifiedAt: new Date().toISOString(),
        technicianNotes: input.technicianNotes,
      };

      recordAuditEvent({
        actor: user,
        action: 'SUBMIT_LAB_RESULT',
        resourceType: 'LabOrder',
        resourceId: labOrder.id,
        outcome: 'ALLOWED',
        reason: 'Lab technician recorded verified synthetic result',
        requestId: res.locals.requestId,
      });

      sendSuccess(res, { labOrder });
    } catch (err) {
      next(err);
    }
  },
);

// -----------------------------------------------------------------------------
// Billing & Invoices
// -----------------------------------------------------------------------------
portalRouter.get(
  '/invoices',
  requireRoles('PATIENT', 'BILLING_OFFICER'),
  (_req, res) => {
    const user = res.locals.user as AuthenticatedUser;
    const invoices = filterInvoicesForUser(user);
    sendSuccess(res, { invoices }, 200, { total: invoices.length });
  },
);

portalRouter.patch(
  '/invoices/:id/status',
  requireRoles('BILLING_OFFICER'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const invoice = db.invoices.find((i) => i.id === req.params.id);
      if (!invoice) {
        throw new NotFoundError('Invoice not found');
      }

      const input = updateInvoiceStatusSchema.parse(req.body);
      if (invoice.status === 'PAID' && input.status === 'VOID') {
        throw new ConflictError('Paid invoices cannot be voided directly');
      }

      invoice.status = input.status;
      if (input.status === 'PAID') {
        invoice.paidAt = new Date().toISOString();
      }

      recordAuditEvent({
        actor: user,
        action: 'UPDATE_INVOICE_STATUS',
        resourceType: 'Invoice',
        resourceId: invoice.id,
        outcome: 'ALLOWED',
        reason: `Billing officer set invoice status to ${input.status}`,
        requestId: res.locals.requestId,
      });

      sendSuccess(res, { invoice });
    } catch (err) {
      next(err);
    }
  },
);

// -----------------------------------------------------------------------------
// Hospital Administration & Audit Logs (Least-privilege: no raw clinical notes)
// -----------------------------------------------------------------------------
portalRouter.get('/admin/overview', requireRoles('ADMIN'), (_req, res) => {
  sendSuccess(res, {
    departments: db.departments,
    staffDirectory: db.providers,
    metrics: {
      totalPatients: db.patients.length,
      totalAppointments: db.appointments.length,
      pendingLabOrders: db.labOrders.filter((l) => l.status !== 'COMPLETED').length,
      unpaidInvoices: db.invoices.filter((i) => i.status === 'ISSUED').length,
      deniedAccessEvents: db.auditLogs.filter((a) => a.outcome === 'DENIED').length,
    },
  });
});

portalRouter.get('/audit-logs', requireRoles('ADMIN'), (_req, res) => {
  sendSuccess(res, { auditLogs: db.auditLogs }, 200, {
    total: db.auditLogs.length,
  });
});
