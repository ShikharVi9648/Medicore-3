import crypto from 'node:crypto';
import { Router } from 'express';
import {
  AuthenticatedUser,
  createLabOrderSchema,
  updateLabOrderStatusSchema,
  updateLabResultSchema,
} from '@medicore/shared';
import { db } from '../data/syntheticStore';
import { ConflictError, ForbiddenError, NotFoundError } from '../lib/errors';
import { paginateItems } from '../lib/pagination';
import { sendSuccess } from '../lib/response';
import { requireRoles } from '../middleware/auth';
import {
  filterLabOrdersForUser,
  hasClinicalRelationshipAndConsent,
  recordAuditEvent,
} from '../services/authorizationService';
import { assertLabOrderTransition } from '../services/workflowEngine';

export const labsRouter = Router();

labsRouter.get(
  '/lab-orders/:id',
  requireRoles('PATIENT', 'DOCTOR', 'NURSE', 'LAB_TECHNICIAN'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const labOrder = db.labOrders.find((l) => l.id === req.params.id);
      if (!labOrder) {
        throw new NotFoundError('Lab order not found');
      }

      const permitted = filterLabOrdersForUser(user).some((l) => l.id === labOrder.id);
      if (!permitted) {
        recordAuditEvent({
          actor: user,
          action: 'READ_LAB_ORDER',
          resourceType: 'LabOrder',
          resourceId: labOrder.id,
          outcome: 'DENIED',
          reason: 'IDOR or consent denial on lab order read',
          requestId: res.locals.requestId,
        });
        throw new ForbiddenError('You do not have permission to view this lab order');
      }

      sendSuccess(res, { labOrder });
    } catch (err) {
      next(err);
    }
  },
);

labsRouter.get(
  '/lab-orders',
  requireRoles('PATIENT', 'DOCTOR', 'NURSE', 'LAB_TECHNICIAN'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      let labOrders = filterLabOrdersForUser(user);

      if (typeof req.query.status === 'string' && req.query.status.trim()) {
        labOrders = labOrders.filter((l) => l.status === req.query.status);
      }
      if (typeof req.query.priority === 'string' && req.query.priority.trim()) {
        labOrders = labOrders.filter((l) => l.priority === req.query.priority);
      }
      if (typeof req.query.patientId === 'string' && req.query.patientId.trim()) {
        labOrders = labOrders.filter((l) => l.patientId === req.query.patientId);
      }

      const paged = paginateItems(labOrders, req.query);
      sendSuccess(res, { labOrders: paged.items }, 200, paged.meta);
    } catch (err) {
      next(err);
    }
  },
);

labsRouter.post(
  '/lab-orders',
  requireRoles('DOCTOR'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const input = createLabOrderSchema.parse(req.body);

      const patient = db.patients.find((p) => p.id === input.patientId);
      if (!patient) {
        throw new NotFoundError('Target patient does not exist');
      }

      const check = hasClinicalRelationshipAndConsent(user, patient);
      if (!check.allowed) {
        recordAuditEvent({
          actor: user,
          action: 'CREATE_LAB_ORDER',
          resourceType: 'LabOrder',
          resourceId: patient.id,
          outcome: 'DENIED',
          reason: check.reason,
          requestId: res.locals.requestId,
        });
        throw new ForbiddenError(check.reason);
      }

      const labOrder = {
        id: `lab-${crypto.randomUUID().slice(0, 8)}`,
        patientId: patient.id,
        patientName: patient.fullName,
        orderedByProviderId: user.providerProfileId ?? user.id,
        orderedByProviderName: user.fullName,
        testCode: input.testCode,
        testName: input.testName,
        priority: input.priority,
        status: 'ORDERED' as const,
        orderedAt: new Date().toISOString(),
      };

      db.labOrders.push(labOrder);

      recordAuditEvent({
        actor: user,
        action: 'CREATE_LAB_ORDER',
        resourceType: 'LabOrder',
        resourceId: labOrder.id,
        outcome: 'ALLOWED',
        reason: `Ordered synthetic lab test ${labOrder.testCode}`,
        requestId: res.locals.requestId,
      });

      sendSuccess(res, { labOrder }, 201);
    } catch (err) {
      next(err);
    }
  },
);

labsRouter.patch(
  '/lab-orders/:id/status',
  requireRoles('LAB_TECHNICIAN'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const labOrder = db.labOrders.find((l) => l.id === req.params.id);
      if (!labOrder) {
        throw new NotFoundError('Lab order not found');
      }

      if (labOrder.status === 'COMPLETED') {
        throw new ConflictError('Completed lab orders cannot change workflow status');
      }

      const input = updateLabOrderStatusSchema.parse(req.body);
      if (input.status === 'CANCELLED') {
        throw new ConflictError('Lab technicians cannot cancel clinical orders directly');
      }
      assertLabOrderTransition(labOrder.status, input.status);

      labOrder.status = input.status;

      recordAuditEvent({
        actor: user,
        action: 'UPDATE_LAB_ORDER_STATUS',
        resourceType: 'LabOrder',
        resourceId: labOrder.id,
        outcome: 'ALLOWED',
        reason: `Lab order transitioned to ${input.status}`,
        requestId: res.locals.requestId,
      });

      sendSuccess(res, { labOrder });
    } catch (err) {
      next(err);
    }
  },
);

labsRouter.patch(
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
      if (labOrder.status === 'COMPLETED') {
        recordAuditEvent({
          actor: user,
          action: 'SUBMIT_LAB_RESULT',
          resourceType: 'LabOrder',
          resourceId: labOrder.id,
          outcome: 'DENIED',
          reason: 'Prevented overwriting already-verified lab result',
          requestId: res.locals.requestId,
        });
        throw new ConflictError('Lab order already has a verified result');
      }

      if (
        (input.expectedPatientId && input.expectedPatientId !== labOrder.patientId) ||
        (input.expectedTestCode && input.expectedTestCode !== labOrder.testCode)
      ) {
        recordAuditEvent({
          actor: user,
          action: 'SUBMIT_LAB_RESULT',
          resourceType: 'LabOrder',
          resourceId: labOrder.id,
          outcome: 'DENIED',
          reason: 'Rejected mismatched patient or test code on lab result association',
          requestId: res.locals.requestId,
        });
        throw new ConflictError(
          'Lab result patientId or testCode does not match target lab order',
        );
      }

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
