import { Router } from 'express';
import { z } from 'zod';
import { AuthenticatedUser } from '@medicore/shared';
import { NotFoundError } from '../lib/errors';
import { paginateItems } from '../lib/pagination';
import { sendSuccess } from '../lib/response';
import { authenticate, requireRoles } from '../middleware/auth';
import { recordAuditEvent } from '../services/authorizationService';
import {
  dispatchSandboxNotification,
  listNotificationJobs,
  retryDeadLetterNotification,
} from '../services/notificationQueue';

export const notificationsRouter = Router();

notificationsRouter.use(authenticate);

const sendNotificationSchema = z.object({
  channel: z.enum(['EMAIL', 'SMS']),
  recipient: z.string().trim().min(3).max(160),
  subject: z.string().trim().max(150).optional(),
  body: z.string().trim().min(3).max(1000),
  idempotencyKey: z.string().trim().min(4).max(100),
  maxAttempts: z.coerce.number().int().min(1).max(5).default(3),
  simulateFailures: z.coerce.number().int().min(0).max(5).default(0),
});

notificationsRouter.get(
  '/notifications',
  requireRoles('RECEPTIONIST', 'DOCTOR', 'LAB_TECHNICIAN', 'ADMIN'),
  (req, res, next) => {
    try {
      let items = listNotificationJobs();
      if (typeof req.query.status === 'string' && req.query.status.trim()) {
        items = items.filter((j) => j.status === req.query.status);
      }
      const paged = paginateItems(items, req.query);
      sendSuccess(res, { notifications: paged.items }, 200, paged.meta);
    } catch (err) {
      next(err);
    }
  },
);

notificationsRouter.post(
  '/notifications/send',
  requireRoles('RECEPTIONIST', 'DOCTOR', 'LAB_TECHNICIAN', 'ADMIN'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const input = sendNotificationSchema.parse(req.body);
      const result = dispatchSandboxNotification(input);

      recordAuditEvent({
        actor: user,
        action: 'SEND_SANDBOX_NOTIFICATION',
        resourceType: 'NotificationJob',
        resourceId: result.job.id,
        outcome: result.job.status === 'SENT' ? 'ALLOWED' : 'DENIED',
        reason: `${result.job.channel} notification ${result.job.status} (${result.job.sandboxProvider})`,
        requestId: res.locals.requestId,
      });

      sendSuccess(
        res,
        result,
        result.deduplicated ? 200 : result.job.status === 'SENT' ? 201 : 202,
      );
    } catch (err) {
      next(err);
    }
  },
);

notificationsRouter.post(
  '/notifications/:id/retry',
  requireRoles('ADMIN', 'RECEPTIONIST'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const retried = retryDeadLetterNotification(String(req.params.id));
      if (!retried) {
        throw new NotFoundError('Notification job not found');
      }

      recordAuditEvent({
        actor: user,
        action: 'RETRY_DEAD_LETTER_NOTIFICATION',
        resourceType: 'NotificationJob',
        resourceId: retried.id,
        outcome: 'ALLOWED',
        reason: 'Operator triggered dead-letter recovery retry',
        requestId: res.locals.requestId,
      });

      sendSuccess(res, { job: retried });
    } catch (err) {
      next(err);
    }
  },
);
