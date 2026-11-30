import crypto from 'node:crypto';
import { Router } from 'express';
import { AuthenticatedUser, createWaitlistEntrySchema } from '@medicore/shared';
import { db } from '../data/syntheticStore';
import { ForbiddenError, NotFoundError } from '../lib/errors';
import { paginateItems } from '../lib/pagination';
import { sendSuccess } from '../lib/response';
import { requireRoles } from '../middleware/auth';
import { recordAuditEvent } from '../services/authorizationService';

export const waitlistRouter = Router();

waitlistRouter.get(
  '/waitlist',
  requireRoles('PATIENT', 'DOCTOR', 'RECEPTIONIST', 'ADMIN'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      let entries = [...db.waitlist];

      if (user.role === 'PATIENT') {
        entries = entries.filter((w) => w.patientId === user.patientProfileId);
      } else if (user.role === 'DOCTOR') {
        entries = entries.filter((w) => w.providerId === user.providerProfileId);
      }

      if (typeof req.query.status === 'string' && req.query.status.trim()) {
        entries = entries.filter((w) => w.status === req.query.status);
      }

      const paged = paginateItems(entries, req.query);
      sendSuccess(res, { waitlist: paged.items }, 200, paged.meta);
    } catch (err) {
      next(err);
    }
  },
);

waitlistRouter.post(
  '/waitlist',
  requireRoles('PATIENT', 'RECEPTIONIST'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const input = createWaitlistEntrySchema.parse(req.body);

      if (user.role === 'PATIENT' && user.patientProfileId !== input.patientId) {
        throw new ForbiddenError('Patients can only add themselves to the waitlist');
      }

      const patient = db.patients.find((p) => p.id === input.patientId);
      if (!patient) throw new NotFoundError('Target patient does not exist');

      const provider = db.providers.find((p) => p.id === input.providerId);
      if (!provider) throw new NotFoundError('Target provider does not exist');

      const department = db.departments.find((d) => d.id === input.departmentId);
      if (!department) throw new NotFoundError('Target department does not exist');

      const entry = {
        id: `wl-${crypto.randomUUID().slice(0, 8)}`,
        patientId: patient.id,
        patientName: patient.fullName,
        providerId: provider.id,
        providerName: provider.fullName,
        departmentId: department.id,
        preferredDate: input.preferredDate,
        priority: input.priority,
        reason: input.reason,
        status: 'WAITING' as const,
        createdAt: new Date().toISOString(),
      };

      db.waitlist.push(entry);

      recordAuditEvent({
        actor: user,
        action: 'JOIN_WAITLIST',
        resourceType: 'WaitlistEntry',
        resourceId: entry.id,
        outcome: 'ALLOWED',
        reason: `Added ${entry.priority} waitlist request for ${entry.preferredDate}`,
        requestId: res.locals.requestId,
      });

      sendSuccess(res, { waitlistEntry: entry }, 201);
    } catch (err) {
      next(err);
    }
  },
);
