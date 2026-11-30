import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { AuthenticatedUser } from '@medicore/shared';
import { db } from '../data/syntheticStore';
import { ForbiddenError, NotFoundError, UnauthorizedError } from '../lib/errors';
import { sendSuccess } from '../lib/response';
import { authenticate, requireRoles } from '../middleware/auth';
import {
  hasClinicalRelationshipAndConsent,
  recordAuditEvent,
} from '../services/authorizationService';
import {
  FhirResource,
  toFhirAppointment,
  toFhirEncounter,
  toFhirObservation,
  toFhirPatient,
} from '../services/fhirMapper';

export const fhirRouter = Router();

interface FhirSyncRecord {
  id: string;
  resourceType: string;
  resourceId: string;
  idempotencyKey: string;
  attempts: number;
  status: 'SYNCED' | 'DEAD_LETTER';
  lastError?: string;
  target: string;
  syncedAt?: string;
}

const syncHistory: FhirSyncRecord[] = [];
const syncIdempotency = new Map<string, FhirSyncRecord>();
const processedWebhooks = new Set<string>();

export function clearFhirState(): void {
  syncHistory.length = 0;
  syncIdempotency.clear();
  processedWebhooks.clear();
}

// -----------------------------------------------------------------------------
// Local FHIR R4 Mock Server (Explicitly Sandboxed Mock)
// -----------------------------------------------------------------------------
fhirRouter.get('/fhir-mock/Patient/:id', (req, res, next) => {
  const patient = db.patients.find((p) => p.id === req.params.id);
  if (!patient) return next(new NotFoundError('Synthetic FHIR Patient not found'));
  res.json({
    mode: 'LOCAL_FHIR_SANDBOX_MOCK',
    ...toFhirPatient(patient),
  });
});

fhirRouter.get('/fhir-mock/Appointment/:id', (req, res, next) => {
  const apt = db.appointments.find((a) => a.id === req.params.id);
  if (!apt) return next(new NotFoundError('Synthetic FHIR Appointment not found'));
  res.json({
    mode: 'LOCAL_FHIR_SANDBOX_MOCK',
    ...toFhirAppointment(apt),
  });
});

fhirRouter.get('/fhir-mock/Encounter/:id', (req, res, next) => {
  const enc = db.encounters.find((e) => e.id === req.params.id);
  if (!enc) return next(new NotFoundError('Synthetic FHIR Encounter not found'));
  res.json({
    mode: 'LOCAL_FHIR_SANDBOX_MOCK',
    ...toFhirEncounter(enc),
  });
});

fhirRouter.get('/fhir-mock/Observation/:id', (req, res, next) => {
  const lab = db.labOrders.find((l) => l.id === req.params.id);
  if (!lab) return next(new NotFoundError('Synthetic FHIR Observation not found'));
  res.json({
    mode: 'LOCAL_FHIR_SANDBOX_MOCK',
    ...toFhirObservation(lab),
  });
});

// -----------------------------------------------------------------------------
// Authenticated FHIR Export & Retry-Safe Outbound Sync
// -----------------------------------------------------------------------------
fhirRouter.get(
  '/fhir/export/patient/:id',
  authenticate,
  requireRoles('PATIENT', 'DOCTOR', 'ADMIN'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const patient = db.patients.find((p) => p.id === req.params.id);
      if (!patient) {
        throw new NotFoundError('Patient record not found');
      }

      if (user.role === 'PATIENT' && user.patientProfileId !== patient.id) {
        throw new ForbiddenError('Patients can only export their own FHIR bundle');
      }

      if (user.role === 'DOCTOR') {
        const check = hasClinicalRelationshipAndConsent(user, patient);
        if (!check.allowed) {
          recordAuditEvent({
            actor: user,
            action: 'FHIR_EXPORT_BUNDLE',
            resourceType: 'Patient',
            resourceId: patient.id,
            outcome: 'DENIED',
            reason: check.reason,
            requestId: res.locals.requestId,
          });
          throw new ForbiddenError(check.reason);
        }
      }

      const entries: FhirResource[] = [
        toFhirPatient(patient),
        ...db.appointments
          .filter((a) => a.patientId === patient.id)
          .map(toFhirAppointment),
        ...db.encounters
          .filter((e) => e.patientId === patient.id)
          .map(toFhirEncounter),
        ...db.labOrders
          .filter((l) => l.patientId === patient.id)
          .map(toFhirObservation),
      ];

      recordAuditEvent({
        actor: user,
        action: 'FHIR_EXPORT_BUNDLE',
        resourceType: 'Patient',
        resourceId: patient.id,
        outcome: 'ALLOWED',
        reason: `Exported FHIR R4 Bundle (${entries.length} resources)`,
        requestId: res.locals.requestId,
      });

      sendSuccess(res, {
        integrationMode: 'LOCAL_FHIR_SANDBOX_MOCK',
        bundle: {
          resourceType: 'Bundle',
          type: 'collection',
          total: entries.length,
          entry: entries.map((resource) => ({ resource })),
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

const fhirSyncSchema = z.object({
  resourceType: z.enum(['Patient', 'Appointment', 'Encounter', 'Observation']),
  resourceId: z.string().min(1),
  idempotencyKey: z.string().min(4).max(100),
  maxAttempts: z.coerce.number().int().min(1).max(5).default(3),
  simulateTransientFailures: z.coerce.number().int().min(0).max(5).default(0),
});

fhirRouter.post(
  '/fhir/sync',
  authenticate,
  requireRoles('DOCTOR', 'RECEPTIONIST', 'ADMIN'),
  (req, res, next) => {
    try {
      const user = res.locals.user as AuthenticatedUser;
      const input = fhirSyncSchema.parse(req.body);

      const existing = syncIdempotency.get(input.idempotencyKey);
      if (existing) {
        sendSuccess(res, { sync: existing, deduplicated: true });
        return;
      }

      let remainingFailures = input.simulateTransientFailures;
      let attempts = 0;
      let synced = false;
      let lastError: string | undefined;

      while (attempts < input.maxAttempts) {
        attempts += 1;
        if (remainingFailures > 0) {
          remainingFailures -= 1;
          lastError = `FHIR sandbox endpoint timeout on attempt ${attempts}`;
          continue;
        }
        synced = true;
        lastError = undefined;
        break;
      }

      const record: FhirSyncRecord = {
        id: `fhs-${crypto.randomUUID().slice(0, 8)}`,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        idempotencyKey: input.idempotencyKey,
        attempts,
        status: synced ? 'SYNCED' : 'DEAD_LETTER',
        lastError,
        target: process.env.FHIR_BASE_URL ?? 'http://localhost:4000/api/v1/fhir-mock',
        syncedAt: synced ? new Date().toISOString() : undefined,
      };

      syncHistory.unshift(record);
      syncIdempotency.set(input.idempotencyKey, record);

      recordAuditEvent({
        actor: user,
        action: 'FHIR_SYNC_RESOURCE',
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        outcome: synced ? 'ALLOWED' : 'DENIED',
        reason: synced
          ? `Synced to FHIR sandbox in ${attempts} attempt(s)`
          : `Moved to FHIR dead-letter queue after ${attempts} failed attempts`,
        requestId: res.locals.requestId,
      });

      sendSuccess(res, { sync: record, deduplicated: false }, synced ? 201 : 202);
    } catch (err) {
      next(err);
    }
  },
);

// -----------------------------------------------------------------------------
// Signed Webhook Receiver (HMAC-SHA256 + Delivery Idempotency)
// -----------------------------------------------------------------------------
const webhookEventSchema = z.object({
  eventType: z.enum(['OBSERVATION_READY', 'APPOINTMENT_UPDATED']),
  resourceId: z.string().min(1),
});

fhirRouter.post('/webhooks/fhir-events', (req, res, next) => {
  try {
    const signature = req.header('x-medicore-signature');
    const deliveryId = req.header('x-webhook-delivery-id');
    const secret = process.env.WEBHOOK_SECRET ?? 'medicore-dev-webhook-secret';

    if (!signature || !deliveryId) {
      throw new UnauthorizedError('Missing webhook signature or delivery ID');
    }

    const expected = `sha256=${crypto
      .createHmac('sha256', secret)
      .update(JSON.stringify(req.body ?? {}))
      .digest('hex')}`;

    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      throw new UnauthorizedError('Invalid webhook HMAC signature');
    }

    if (processedWebhooks.has(deliveryId)) {
      sendSuccess(res, { accepted: true, deduplicated: true, deliveryId });
      return;
    }

    const parsed = webhookEventSchema.parse(req.body);
    processedWebhooks.add(deliveryId);

    sendSuccess(res, {
      accepted: true,
      deduplicated: false,
      deliveryId,
      eventType: parsed.eventType,
      resourceId: parsed.resourceId,
    });
  } catch (err) {
    next(err);
  }
});
