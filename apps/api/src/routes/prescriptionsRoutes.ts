import crypto from 'node:crypto';
import { Router } from 'express';
import {
  AuthenticatedUser,
  createPrescriptionSchema,
  updatePrescriptionStatusSchema,
} from '@medicore/shared';
import { db } from '../data/syntheticStore';
import { ConflictError, ForbiddenError, NotFoundError } from '../lib/errors';
import { paginateItems } from '../lib/pagination';
import { sendSuccess } from '../lib/response';
import { requireRoles } from '../middleware/auth';
import {
  filterPrescriptionsForUser,
  hasClinicalRelationshipAndConsent,
  recordAuditEvent,
} from '../services/authorizationService';

export const prescriptionsRouter = Router();

prescriptionsRouter.get(
  '/prescriptions',
  requireRoles('PATIENT', 'DOCTOR'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      let prescriptions = filterPrescriptionsForUser(user);

      if (typeof req.query.status === 'string' && req.query.status.trim()) {
        prescriptions = prescriptions.filter((rx) => rx.status === req.query.status);
      }
      if (typeof req.query.patientId === 'string' && req.query.patientId.trim()) {
        prescriptions = prescriptions.filter(
          (rx) => rx.patientId === req.query.patientId,
        );
      }

      const paged = paginateItems(prescriptions, req.query);
      sendSuccess(res, { prescriptions: paged.items }, 200, paged.meta);
    } catch (err) {
      next(err);
    }
  },
);

prescriptionsRouter.post(
  '/prescriptions',
  requireRoles('DOCTOR'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const input = createPrescriptionSchema.parse(req.body);

      const patient = db.patients.find((p) => p.id === input.patientId);
      if (!patient) {
        throw new NotFoundError('Target patient does not exist');
      }

      const check = hasClinicalRelationshipAndConsent(user, patient);
      if (!check.allowed) {
        recordAuditEvent({
          actor: user,
          action: 'CREATE_PRESCRIPTION',
          resourceType: 'Prescription',
          resourceId: patient.id,
          outcome: 'DENIED',
          reason: check.reason,
          requestId: res.locals.requestId,
        });
        throw new ForbiddenError(check.reason);
      }

      const encounter = db.encounters.find(
        (e) => e.id === input.encounterId && e.patientId === patient.id,
      );
      if (!encounter) {
        throw new NotFoundError('Matching clinical encounter for patient not found');
      }

      const rx = {
        id: `rx-${crypto.randomUUID().slice(0, 8)}`,
        patientId: patient.id,
        patientName: patient.fullName,
        encounterId: encounter.id,
        prescribedByProviderId: user.providerProfileId ?? user.id,
        prescribedByProviderName: user.fullName,
        medication: input.medication,
        dosage: input.dosage,
        frequency: input.frequency,
        status: 'ACTIVE' as const,
        prescribedAt: new Date().toISOString(),
      };

      db.prescriptions.push(rx);
      encounter.prescriptions = encounter.prescriptions ?? [];
      encounter.prescriptions.push({
        id: rx.id,
        medication: rx.medication,
        dosage: rx.dosage,
        frequency: rx.frequency,
        status: rx.status,
      });

      recordAuditEvent({
        actor: user,
        action: 'CREATE_PRESCRIPTION',
        resourceType: 'Prescription',
        resourceId: rx.id,
        outcome: 'ALLOWED',
        reason: `Prescribed ${rx.medication} in encounter ${encounter.id}`,
        requestId: res.locals.requestId,
      });

      sendSuccess(res, { prescription: rx }, 201);
    } catch (err) {
      next(err);
    }
  },
);

prescriptionsRouter.patch(
  '/prescriptions/:id/status',
  requireRoles('DOCTOR'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const rx = db.prescriptions.find((r) => r.id === req.params.id);
      if (!rx) {
        throw new NotFoundError('Prescription not found');
      }

      const patient = db.patients.find((p) => p.id === rx.patientId);
      if (!patient) {
        throw new NotFoundError('Associated patient not found');
      }

      const check = hasClinicalRelationshipAndConsent(user, patient);
      if (!check.allowed) {
        recordAuditEvent({
          actor: user,
          action: 'UPDATE_PRESCRIPTION_STATUS',
          resourceType: 'Prescription',
          resourceId: rx.id,
          outcome: 'DENIED',
          reason: check.reason,
          requestId: res.locals.requestId,
        });
        throw new ForbiddenError(check.reason);
      }

      const input = updatePrescriptionStatusSchema.parse(req.body);
      if (rx.status === 'CANCELLED' && input.status === 'ACTIVE') {
        throw new ConflictError('Cancelled prescriptions cannot be reactivated');
      }

      rx.status = input.status;
      const encounter = db.encounters.find((e) => e.id === rx.encounterId);
      const nested = encounter?.prescriptions?.find((p) => p.id === rx.id);
      if (nested) {
        nested.status = input.status;
      }

      recordAuditEvent({
        actor: user,
        action: 'UPDATE_PRESCRIPTION_STATUS',
        resourceType: 'Prescription',
        resourceId: rx.id,
        outcome: 'ALLOWED',
        reason: `Prescription status changed to ${input.status}`,
        requestId: res.locals.requestId,
      });

      sendSuccess(res, { prescription: rx });
    } catch (err) {
      next(err);
    }
  },
);
