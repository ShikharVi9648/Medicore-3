import { Router } from 'express';
import { db } from '../data/syntheticStore';
import { paginateItems } from '../lib/pagination';
import { sendSuccess } from '../lib/response';
import { requireRoles } from '../middleware/auth';

export const adminRouter = Router();

adminRouter.get('/admin/overview', requireRoles('ADMIN'), (_req, res) => {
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

adminRouter.get('/audit-logs', requireRoles('ADMIN'), (req, res, next) => {
  try {
    let logs = [...db.auditLogs];

    if (typeof req.query.outcome === 'string' && req.query.outcome.trim()) {
      logs = logs.filter((l) => l.outcome === req.query.outcome);
    }
    if (typeof req.query.actorRole === 'string' && req.query.actorRole.trim()) {
      logs = logs.filter((l) => l.actorRole === req.query.actorRole);
    }
    if (typeof req.query.action === 'string' && req.query.action.trim()) {
      logs = logs.filter((l) => l.action === req.query.action);
    }
    if (typeof req.query.resourceType === 'string' && req.query.resourceType.trim()) {
      logs = logs.filter((l) => l.resourceType === req.query.resourceType);
    }

    const paged = paginateItems(logs, req.query);
    sendSuccess(res, { auditLogs: paged.items }, 200, paged.meta);
  } catch (err) {
    next(err);
  }
});
