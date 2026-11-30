import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { AuthenticatedUser, createAppointmentSchema } from '@medicore/shared';
import { db } from '../data/syntheticStore';
import { ConflictError, ForbiddenError, NotFoundError } from '../lib/errors';
import { paginateItems } from '../lib/pagination';
import { sendSuccess } from '../lib/response';
import { requireRoles } from '../middleware/auth';
import {
  filterAppointmentsForUser,
  recordAuditEvent,
} from '../services/authorizationService';
import {
  assertAppointmentTransition,
  assertValidTimezone,
  checkOrStoreAppointmentIdempotency,
  isWithinProviderSchedule,
  promoteWaitlistOnCancellation,
} from '../services/workflowEngine';

export const appointmentsRouter = Router();

const updateAppointmentStatusSchema = z.object({
  status: z.enum(['CHECKED_IN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']),
});

appointmentsRouter.get(
  '/appointments/:id',
  requireRoles('PATIENT', 'DOCTOR', 'NURSE', 'RECEPTIONIST', 'ADMIN'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const appointment = db.appointments.find((a) => a.id === req.params.id);
      if (!appointment) {
        throw new NotFoundError('Appointment not found');
      }

      const permitted = filterAppointmentsForUser(user).some(
        (a) => a.id === appointment.id,
      );
      if (!permitted) {
        recordAuditEvent({
          actor: user,
          action: 'READ_APPOINTMENT',
          resourceType: 'Appointment',
          resourceId: appointment.id,
          outcome: 'DENIED',
          reason: 'IDOR blocked: caller lacks appointment relationship',
          requestId: res.locals.requestId,
        });
        throw new ForbiddenError('You do not have access to this appointment');
      }

      sendSuccess(res, { appointment });
    } catch (err) {
      next(err);
    }
  },
);

appointmentsRouter.get(
  '/appointments',
  requireRoles('PATIENT', 'DOCTOR', 'NURSE', 'RECEPTIONIST', 'ADMIN'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      let appointments = filterAppointmentsForUser(user);

      if (typeof req.query.status === 'string' && req.query.status.trim()) {
        appointments = appointments.filter((a) => a.status === req.query.status);
      }
      if (typeof req.query.providerId === 'string' && req.query.providerId.trim()) {
        appointments = appointments.filter((a) => a.providerId === req.query.providerId);
      }
      if (typeof req.query.patientId === 'string' && req.query.patientId.trim()) {
        appointments = appointments.filter((a) => a.patientId === req.query.patientId);
      }

      const paged = paginateItems(appointments, req.query);
      sendSuccess(res, { appointments: paged.items }, 200, paged.meta);
    } catch (err) {
      next(err);
    }
  },
);

appointmentsRouter.post(
  '/appointments',
  requireRoles('RECEPTIONIST', 'PATIENT'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const input = createAppointmentSchema.parse(req.body);
      assertValidTimezone(input.timezone);

      const idempotencyKey = req.header('idempotency-key') ?? undefined;
      const idem = checkOrStoreAppointmentIdempotency(idempotencyKey, input);
      if (idem.cached) {
        sendSuccess(res, { appointment: idem.cached, replayed: true }, 200);
        return;
      }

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

      if (
        input.enforceScheduleWindow &&
        !isWithinProviderSchedule(
          provider.id,
          input.scheduledStart,
          input.scheduledEnd,
          input.timezone,
        )
      ) {
        throw new ConflictError(
          'Requested slot is outside the provider active clinic schedule',
        );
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
      idem.store(created);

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

appointmentsRouter.patch(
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
      assertAppointmentTransition(appointment.status, parsed.status);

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

      const promotion =
        parsed.status === 'CANCELLED'
          ? promoteWaitlistOnCancellation(appointment, user, res.locals.requestId)
          : {};

      sendSuccess(res, {
        appointment,
        ...(promotion.promotedWaitlist ? { promotedWaitlist: promotion.promotedWaitlist } : {}),
        ...(promotion.newAppointment ? { promotedAppointment: promotion.newAppointment } : {}),
      });
    } catch (err) {
      next(err);
    }
  },
);
