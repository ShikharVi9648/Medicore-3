import crypto from 'node:crypto';
import { Router } from 'express';
import {
  AuthenticatedUser,
  createInvoiceSchema,
  updateInvoiceStatusSchema,
} from '@medicore/shared';
import { db } from '../data/syntheticStore';
import { ConflictError, ForbiddenError, NotFoundError } from '../lib/errors';
import { paginateItems } from '../lib/pagination';
import { sendSuccess } from '../lib/response';
import { requireRoles } from '../middleware/auth';
import {
  filterInvoicesForUser,
  recordAuditEvent,
} from '../services/authorizationService';

export const billingRouter = Router();

billingRouter.get(
  '/invoices/:id',
  requireRoles('PATIENT', 'BILLING_OFFICER'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const invoice = db.invoices.find((i) => i.id === req.params.id);
      if (!invoice) {
        throw new NotFoundError('Invoice not found');
      }

      const permitted = filterInvoicesForUser(user).some((i) => i.id === invoice.id);
      if (!permitted) {
        recordAuditEvent({
          actor: user,
          action: 'READ_INVOICE',
          resourceType: 'Invoice',
          resourceId: invoice.id,
          outcome: 'DENIED',
          reason: 'IDOR blocked: patient cannot view another patient invoice',
          requestId: res.locals.requestId,
        });
        throw new ForbiddenError('You do not have permission to view this invoice');
      }

      sendSuccess(res, { invoice });
    } catch (err) {
      next(err);
    }
  },
);

billingRouter.get(
  '/invoices',
  requireRoles('PATIENT', 'BILLING_OFFICER'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      let invoices = filterInvoicesForUser(user);

      if (typeof req.query.status === 'string' && req.query.status.trim()) {
        invoices = invoices.filter((i) => i.status === req.query.status);
      }
      if (typeof req.query.patientId === 'string' && req.query.patientId.trim()) {
        invoices = invoices.filter((i) => i.patientId === req.query.patientId);
      }

      const paged = paginateItems(invoices, req.query);
      sendSuccess(res, { invoices: paged.items }, 200, paged.meta);
    } catch (err) {
      next(err);
    }
  },
);

billingRouter.post(
  '/invoices',
  requireRoles('BILLING_OFFICER'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const input = createInvoiceSchema.parse(req.body);

      const patient = db.patients.find((p) => p.id === input.patientId);
      if (!patient) {
        throw new NotFoundError('Target patient does not exist');
      }

      const encounter = db.encounters.find(
        (e) => e.id === input.encounterId && e.patientId === patient.id,
      );
      if (!encounter) {
        throw new NotFoundError('Matching clinical encounter for patient not found');
      }

      const invoice = {
        id: `inv-${crypto.randomUUID().slice(0, 8)}`,
        invoiceNumber: `INV-SYN-${new Date().getUTCFullYear()}-${String(
          db.invoices.length + 1,
        ).padStart(3, '0')}`,
        patientId: patient.id,
        patientName: patient.fullName,
        encounterId: encounter.id,
        serviceCategory: input.serviceCategory,
        amountCents: input.amountCents,
        currency: 'USD' as const,
        status: input.status,
        issuedAt: new Date().toISOString(),
      };

      db.invoices.push(invoice);

      recordAuditEvent({
        actor: user,
        action: 'CREATE_INVOICE',
        resourceType: 'Invoice',
        resourceId: invoice.id,
        outcome: 'ALLOWED',
        reason: `Created synthetic invoice ${invoice.invoiceNumber}`,
        requestId: res.locals.requestId,
      });

      sendSuccess(res, { invoice }, 201);
    } catch (err) {
      next(err);
    }
  },
);

billingRouter.patch(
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
      if (invoice.status === 'VOID' && input.status === 'PAID') {
        throw new ConflictError('Voided invoices cannot be marked paid');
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
