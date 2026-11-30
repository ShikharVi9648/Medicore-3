import crypto from 'node:crypto';
import { Router } from 'express';
import {
  AuthenticatedUser,
  createEncounterSchema,
  updateEncounterSchema,
} from '@medicore/shared';
import { db } from '../data/syntheticStore';
import { ConflictError, ForbiddenError, NotFoundError } from '../lib/errors';
import { paginateItems } from '../lib/pagination';
import { sendSuccess } from '../lib/response';
import { requireRoles } from '../middleware/auth';
import {
  filterEncountersForUser,
  hasClinicalRelationshipAndConsent,
  recordAuditEvent,
} from '../services/authorizationService';
import { assertEncounterTransition } from '../services/workflowEngine';

export const encountersRouter = Router();

encountersRouter.get(
  '/encounters',
  requireRoles('PATIENT', 'DOCTOR', 'NURSE'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      let encounters = filterEncountersForUser(user);

      if (typeof req.query.status === 'string' && req.query.status.trim()) {
        encounters = encounters.filter((e) => e.status === req.query.status);
      }
      if (typeof req.query.patientId === 'string' && req.query.patientId.trim()) {
        encounters = encounters.filter((e) => e.patientId === req.query.patientId);
      }

      const paged = paginateItems(encounters, req.query);
      sendSuccess(res, { encounters: paged.items }, 200, paged.meta);
    } catch (err) {
      next(err);
    }
  },
);

encountersRouter.get('/encounters/:id', (req, res, next) => {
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

encountersRouter.post(
  '/encounters',
  requireRoles('DOCTOR', 'NURSE'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const input = createEncounterSchema.parse(req.body);

      const patient = db.patients.find((p) => p.id === input.patientId);
      if (!patient) {
        throw new NotFoundError('Patient record not found');
      }

      const check = hasClinicalRelationshipAndConsent(user, patient);
      if (!check.allowed) {
        recordAuditEvent({
          actor: user,
          action: 'CREATE_ENCOUNTER',
          resourceType: 'ClinicalEncounter',
          resourceId: patient.id,
          outcome: 'DENIED',
          reason: check.reason,
          requestId: res.locals.requestId,
        });
        throw new ForbiddenError(check.reason);
      }

      if (input.appointmentId) {
        const appointment = db.appointments.find((a) => a.id === input.appointmentId);
        if (!appointment || appointment.patientId !== patient.id) {
          throw new NotFoundError('Matching appointment for patient not found');
        }
        if (appointment.status === 'CANCELLED') {
          throw new ConflictError('Cannot start an encounter from a cancelled appointment');
        }
      }

      const encounter = {
        id: `enc-${crypto.randomUUID().slice(0, 8)}`,
        patientId: patient.id,
        patientName: patient.fullName,
        providerId: user.providerProfileId ?? user.id,
        providerName: user.fullName,
        encounterDate: new Date().toISOString(),
        status: 'IN_PROGRESS' as const,
        chiefComplaint: input.chiefComplaint,
        diagnosisCode: input.diagnosisCode,
        diagnosisSummary: input.diagnosisSummary,
        clinicalNotes: input.clinicalNotes,
        prescriptions: [],
      };

      db.encounters.push(encounter);

      recordAuditEvent({
        actor: user,
        action: 'CREATE_ENCOUNTER',
        resourceType: 'ClinicalEncounter',
        resourceId: encounter.id,
        outcome: 'ALLOWED',
        reason: 'Created clinical encounter for consented patient',
        requestId: res.locals.requestId,
      });

      const scopedEncounter =
        user.role === 'NURSE' ? { ...encounter, prescriptions: undefined } : encounter;
      sendSuccess(res, { encounter: scopedEncounter }, 201);
    } catch (err) {
      next(err);
    }
  },
);

encountersRouter.patch(
  '/encounters/:id',
  requireRoles('DOCTOR', 'NURSE'),
  (req, res, next) => {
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
          action: 'UPDATE_ENCOUNTER',
          resourceType: 'ClinicalEncounter',
          resourceId: encounter.id,
          outcome: 'DENIED',
          reason: check.reason,
          requestId: res.locals.requestId,
        });
        throw new ForbiddenError(check.reason);
      }

      const input = updateEncounterSchema.parse(req.body);
      if (input.status !== undefined) {
        assertEncounterTransition(encounter.status, input.status);
        encounter.status = input.status;
      }
      if (input.diagnosisCode !== undefined) encounter.diagnosisCode = input.diagnosisCode;
      if (input.diagnosisSummary !== undefined) encounter.diagnosisSummary = input.diagnosisSummary;
      if (input.clinicalNotes !== undefined) encounter.clinicalNotes = input.clinicalNotes;

      recordAuditEvent({
        actor: user,
        action: 'UPDATE_ENCOUNTER',
        resourceType: 'ClinicalEncounter',
        resourceId: encounter.id,
        outcome: 'ALLOWED',
        reason: 'Updated clinical encounter documentation',
        requestId: res.locals.requestId,
      });

      const scopedEncounter =
        user.role === 'NURSE' ? { ...encounter, prescriptions: undefined } : encounter;
      sendSuccess(res, { encounter: scopedEncounter });
    } catch (err) {
      next(err);
    }
  },
);
