import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  AuthenticatedUser,
  registerPatientSchema,
  updatePatientSchema,
} from '@medicore/shared';
import { db } from '../data/syntheticStore';
import { ConflictError, ForbiddenError, NotFoundError } from '../lib/errors';
import { paginateItems } from '../lib/pagination';
import { sendSuccess } from '../lib/response';
import { requireRoles } from '../middleware/auth';
import {
  filterPatientsForUser,
  hasClinicalRelationshipAndConsent,
  recordAuditEvent,
} from '../services/authorizationService';

export const patientsRouter = Router();

const consentToggleSchema = z.object({
  consentGrantedToCareTeam: z.boolean(),
});

patientsRouter.get(
  '/patients',
  requireRoles('PATIENT', 'DOCTOR', 'NURSE', 'RECEPTIONIST'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      let patients = filterPatientsForUser(user);

      const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
      if (search) {
        patients = patients.filter(
          (p) =>
            p.fullName.toLowerCase().includes(search) ||
            p.mrn.toLowerCase().includes(search) ||
            p.email.toLowerCase().includes(search),
        );
      }

      if (typeof req.query.consent === 'string') {
        const wantConsent = req.query.consent === 'true';
        patients = patients.filter((p) => p.consentGrantedToCareTeam === wantConsent);
      }

      const paged = paginateItems(patients, req.query);
      sendSuccess(res, { patients: paged.items }, 200, paged.meta);
    } catch (err) {
      next(err);
    }
  },
);

patientsRouter.post(
  '/patients',
  requireRoles('RECEPTIONIST', 'ADMIN'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const input = registerPatientSchema.parse(req.body);

      const emailLower = input.email.toLowerCase();
      if (db.patients.some((p) => p.email.toLowerCase() === emailLower)) {
        throw new ConflictError('A synthetic patient with this email already exists');
      }

      const mrn =
        input.mrn ?? `MRN-SYN-${Math.floor(1000 + Math.random() * 9000)}`;
      if (db.patients.some((p) => p.mrn.toLowerCase() === mrn.toLowerCase())) {
        throw new ConflictError('A synthetic patient with this MRN already exists');
      }

      const provider = db.providers.find(
        (p) => p.id === input.primaryProviderId && p.role === 'DOCTOR',
      );
      if (!provider) {
        throw new NotFoundError('Primary doctor provider does not exist');
      }

      const patient = {
        id: `pat-${crypto.randomUUID().slice(0, 8)}`,
        mrn,
        fullName: input.fullName,
        dateOfBirth: input.dateOfBirth,
        phone: input.phone,
        email: input.email,
        insurancePlan: input.insurancePlan,
        primaryProviderId: provider.id,
        primaryProviderName: provider.fullName,
        consentGrantedToCareTeam: input.consentGrantedToCareTeam,
      };

      db.patients.push(patient);

      recordAuditEvent({
        actor: user,
        action: 'REGISTER_PATIENT',
        resourceType: 'Patient',
        resourceId: patient.id,
        outcome: 'ALLOWED',
        reason: 'Registered new synthetic patient profile',
        requestId: res.locals.requestId,
      });

      sendSuccess(res, { patient }, 201);
    } catch (err) {
      next(err);
    }
  },
);

patientsRouter.get('/patients/:id', (req, res, next) => {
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

patientsRouter.patch(
  '/patients/:id',
  requireRoles('PATIENT', 'RECEPTIONIST'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const patient = db.patients.find((p) => p.id === req.params.id);
      if (!patient) {
        throw new NotFoundError('Patient record not found');
      }

      if (user.role === 'PATIENT' && user.patientProfileId !== patient.id) {
        recordAuditEvent({
          actor: user,
          action: 'UPDATE_PATIENT',
          resourceType: 'Patient',
          resourceId: patient.id,
          outcome: 'DENIED',
          reason: 'Cross-patient profile modification denied',
          requestId: res.locals.requestId,
        });
        throw new ForbiddenError('You may only update your own contact details');
      }

      const input = updatePatientSchema.parse(req.body);
      if (input.email) {
        const duplicate = db.patients.some(
          (p) =>
            p.id !== patient.id &&
            p.email.toLowerCase() === input.email!.toLowerCase(),
        );
        if (duplicate) {
          throw new ConflictError('Another patient already uses that email');
        }
        patient.email = input.email;
      }
      if (input.phone) patient.phone = input.phone;
      if (input.insurancePlan) patient.insurancePlan = input.insurancePlan;

      recordAuditEvent({
        actor: user,
        action: 'UPDATE_PATIENT',
        resourceType: 'Patient',
        resourceId: patient.id,
        outcome: 'ALLOWED',
        reason: 'Updated synthetic patient demographic fields',
        requestId: res.locals.requestId,
      });

      sendSuccess(res, { patient });
    } catch (err) {
      next(err);
    }
  },
);

patientsRouter.get(
  '/patients/:id/consent',
  requireRoles('PATIENT', 'DOCTOR', 'NURSE', 'ADMIN'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const patient = db.patients.find((p) => p.id === req.params.id);
      if (!patient) {
        throw new NotFoundError('Patient record not found');
      }

      if (user.role === 'PATIENT' && user.patientProfileId !== patient.id) {
        throw new ForbiddenError('Cannot read another patient consent setting');
      }

      if (user.role === 'DOCTOR' || user.role === 'NURSE') {
        const check = hasClinicalRelationshipAndConsent(user, patient);
        if (!check.allowed && patient.primaryProviderId !== user.providerProfileId) {
          throw new ForbiddenError('No care relationship with this patient');
        }
      }

      sendSuccess(res, {
        consent: {
          patientId: patient.id,
          consentGrantedToCareTeam: patient.consentGrantedToCareTeam,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

patientsRouter.patch(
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
