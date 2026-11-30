import crypto from 'node:crypto';
import { Router } from 'express';
import {
  AuthenticatedUser,
  createProviderScheduleSchema,
  updateProviderScheduleSchema,
} from '@medicore/shared';
import { db } from '../data/syntheticStore';
import { ConflictError, ForbiddenError, NotFoundError } from '../lib/errors';
import { paginateItems } from '../lib/pagination';
import { sendSuccess } from '../lib/response';
import { requireRoles } from '../middleware/auth';
import { recordAuditEvent } from '../services/authorizationService';
import { getBookableSlotsForDate } from '../services/workflowEngine';

export const providersRouter = Router();

function hhmmToMinutes(value: string): number {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

providersRouter.get(
  '/directory/providers',
  requireRoles('RECEPTIONIST', 'DOCTOR', 'NURSE', 'ADMIN', 'PATIENT'),
  (_req, res) => {
    sendSuccess(res, {
      departments: db.departments,
      providers: db.providers,
    });
  },
);

providersRouter.get(
  '/providers',
  requireRoles('RECEPTIONIST', 'DOCTOR', 'NURSE', 'ADMIN', 'PATIENT'),
  (req, res, next) => {
    try {
      let providers = [...db.providers];
      if (typeof req.query.departmentId === 'string' && req.query.departmentId.trim()) {
        providers = providers.filter((p) => p.departmentId === req.query.departmentId);
      }
      if (typeof req.query.role === 'string' && req.query.role.trim()) {
        providers = providers.filter((p) => p.role === req.query.role);
      }

      const paged = paginateItems(providers, req.query);
      sendSuccess(res, { providers: paged.items }, 200, paged.meta);
    } catch (err) {
      next(err);
    }
  },
);

providersRouter.get(
  '/providers/:id/schedules',
  requireRoles('RECEPTIONIST', 'DOCTOR', 'NURSE', 'ADMIN', 'PATIENT'),
  (req, res, next) => {
    try {
      const provider = db.providers.find((p) => p.id === req.params.id);
      if (!provider) {
        throw new NotFoundError('Provider not found');
      }

      let schedules = db.providerSchedules.filter((s) => s.providerId === provider.id);
      if (typeof req.query.dayOfWeek === 'string' && req.query.dayOfWeek.trim()) {
        schedules = schedules.filter((s) => s.dayOfWeek === req.query.dayOfWeek);
      }
      if (typeof req.query.isActive === 'string') {
        const active = req.query.isActive === 'true';
        schedules = schedules.filter((s) => s.isActive === active);
      }

      const paged = paginateItems(schedules, req.query);
      sendSuccess(res, { schedules: paged.items }, 200, paged.meta);
    } catch (err) {
      next(err);
    }
  },
);

providersRouter.get(
  '/providers/:id/availability',
  requireRoles('RECEPTIONIST', 'DOCTOR', 'NURSE', 'ADMIN', 'PATIENT'),
  (req, res, next) => {
    try {
      const provider = db.providers.find((p) => p.id === req.params.id);
      if (!provider) {
        throw new NotFoundError('Provider not found');
      }

      const date =
        typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
          ? req.query.date
          : '2026-12-01';
      const timezone =
        typeof req.query.timezone === 'string' && req.query.timezone.trim()
          ? req.query.timezone.trim()
          : 'UTC';

      const slots = getBookableSlotsForDate(provider.id, date, timezone);
      sendSuccess(res, {
        providerId: provider.id,
        date,
        timezone,
        slots,
      });
    } catch (err) {
      next(err);
    }
  },
);

providersRouter.post(
  '/providers/:id/schedules',
  requireRoles('DOCTOR', 'RECEPTIONIST', 'ADMIN'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const provider = db.providers.find((p) => p.id === req.params.id);
      if (!provider) {
        throw new NotFoundError('Provider not found');
      }

      if (user.role === 'DOCTOR' && user.providerProfileId !== provider.id) {
        recordAuditEvent({
          actor: user,
          action: 'CREATE_PROVIDER_SCHEDULE',
          resourceType: 'ProviderSchedule',
          resourceId: provider.id,
          outcome: 'DENIED',
          reason: 'Doctors can only manage their own clinic schedules',
          requestId: res.locals.requestId,
        });
        throw new ForbiddenError('Doctors may only update their own schedules');
      }

      const input = createProviderScheduleSchema.parse(req.body);
      const startMins = hhmmToMinutes(input.startTime);
      const endMins = hhmmToMinutes(input.endTime);

      if (endMins <= startMins) {
        throw new ConflictError('Schedule endTime must be after startTime');
      }

      const overlaps = db.providerSchedules.some((existing) => {
        if (!existing.isActive) return false;
        if (existing.providerId !== provider.id) return false;
        if (existing.dayOfWeek !== input.dayOfWeek) return false;
        const exStart = hhmmToMinutes(existing.startTime);
        const exEnd = hhmmToMinutes(existing.endTime);
        return startMins < exEnd && endMins > exStart;
      });

      if (overlaps) {
        throw new ConflictError(
          'Provider already has an active schedule overlapping this window',
        );
      }

      const schedule = {
        id: `sch-${crypto.randomUUID().slice(0, 8)}`,
        providerId: provider.id,
        providerName: provider.fullName,
        departmentId: provider.departmentId,
        dayOfWeek: input.dayOfWeek,
        startTime: input.startTime,
        endTime: input.endTime,
        slotDurationMinutes: input.slotDurationMinutes,
        location: input.location,
        isActive: true,
      };

      db.providerSchedules.push(schedule);

      recordAuditEvent({
        actor: user,
        action: 'CREATE_PROVIDER_SCHEDULE',
        resourceType: 'ProviderSchedule',
        resourceId: schedule.id,
        outcome: 'ALLOWED',
        reason: `Added ${schedule.dayOfWeek} clinic availability for ${provider.fullName}`,
        requestId: res.locals.requestId,
      });

      sendSuccess(res, { schedule }, 201);
    } catch (err) {
      next(err);
    }
  },
);

providersRouter.patch(
  '/providers/:id/schedules/:scheduleId',
  requireRoles('DOCTOR', 'RECEPTIONIST', 'ADMIN'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const schedule = db.providerSchedules.find(
        (s) => s.id === req.params.scheduleId && s.providerId === req.params.id,
      );
      if (!schedule) {
        throw new NotFoundError('Provider schedule not found');
      }

      if (user.role === 'DOCTOR' && user.providerProfileId !== schedule.providerId) {
        throw new ForbiddenError('Doctors may only update their own schedules');
      }

      const input = updateProviderScheduleSchema.parse(req.body);
      if (input.isActive !== undefined) schedule.isActive = input.isActive;
      if (input.location !== undefined) schedule.location = input.location;

      recordAuditEvent({
        actor: user,
        action: 'UPDATE_PROVIDER_SCHEDULE',
        resourceType: 'ProviderSchedule',
        resourceId: schedule.id,
        outcome: 'ALLOWED',
        reason: 'Updated provider clinic schedule',
        requestId: res.locals.requestId,
      });

      sendSuccess(res, { schedule });
    } catch (err) {
      next(err);
    }
  },
);
