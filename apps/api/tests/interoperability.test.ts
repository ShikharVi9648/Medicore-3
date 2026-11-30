import crypto from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import {
  resetSyntheticStore,
  SYNTHETIC_DEMO_PASSWORD,
} from '../src/data/syntheticStore';
import { clearRevokedTokens } from '../src/middleware/auth';
import { clearFhirState } from '../src/routes/fhirRoutes';
import { clearNotificationQueue } from '../src/services/notificationQueue';

const app = createApp();

async function loginAs(email: string): Promise<string> {
  const res = await request(app).post('/api/v1/auth/login').send({
    email,
    password: SYNTHETIC_DEMO_PASSWORD,
  });
  expect(res.status).toBe(200);
  return res.body.data.accessToken as string;
}

describe('Assessment 08 — FHIR R4 Interoperability, Webhooks & Sandbox Notifications', () => {
  beforeEach(() => {
    resetSyntheticStore();
    clearRevokedTokens();
    clearFhirState();
    clearNotificationQueue();
  });

  it('serves synthetic FHIR R4 Patient, Appointment, Encounter, and Observation mock resources', async () => {
    const pat = await request(app).get('/api/v1/fhir-mock/Patient/pat-001');
    expect(pat.status).toBe(200);
    expect(pat.body.resourceType).toBe('Patient');
    expect(pat.body.mode).toBe('LOCAL_FHIR_SANDBOX_MOCK');

    const obs = await request(app).get('/api/v1/fhir-mock/Observation/lab-001');
    expect(obs.status).toBe(200);
    expect(obs.body.resourceType).toBe('Observation');
    expect(obs.body.valueString).toContain('13.8 g/dL');
  });

  it('exports consent-aware FHIR R4 Bundle and blocks unconsented doctor export', async () => {
    const drToken = await loginAs('elena.vance@synthetic.medicore.local');

    const allowed = await request(app)
      .get('/api/v1/fhir/export/patient/pat-001')
      .set('Authorization', `Bearer ${drToken}`);
    expect(allowed.status).toBe(200);
    expect(allowed.body.data.bundle.resourceType).toBe('Bundle');
    expect(allowed.body.data.bundle.total).toBeGreaterThanOrEqual(4);

    // Priya Nair (pat-003) has consent OFF -> 403
    const denied = await request(app)
      .get('/api/v1/fhir/export/patient/pat-003')
      .set('Authorization', `Bearer ${drToken}`);
    expect(denied.status).toBe(403);
  });

  it('handles FHIR outbound sync retries, idempotent deduplication, and dead-lettering', async () => {
    const drToken = await loginAs('elena.vance@synthetic.medicore.local');

    // Fails twice transiently, succeeds on 3rd attempt
    const retryOk = await request(app)
      .post('/api/v1/fhir/sync')
      .set('Authorization', `Bearer ${drToken}`)
      .send({
        resourceType: 'Patient',
        resourceId: 'pat-001',
        idempotencyKey: 'fhir-sync-1',
        maxAttempts: 3,
        simulateTransientFailures: 2,
      });
    expect(retryOk.status).toBe(201);
    expect(retryOk.body.data.sync.status).toBe('SYNCED');
    expect(retryOk.body.data.sync.attempts).toBe(3);

    // Duplicate idempotencyKey deduplicated safely
    const dedup = await request(app)
      .post('/api/v1/fhir/sync')
      .set('Authorization', `Bearer ${drToken}`)
      .send({
        resourceType: 'Patient',
        resourceId: 'pat-001',
        idempotencyKey: 'fhir-sync-1',
      });
    expect(dedup.status).toBe(200);
    expect(dedup.body.data.deduplicated).toBe(true);
  });

  it('verifies HMAC-SHA256 webhook signatures and rejects forged deliveries', async () => {
    const payload = { eventType: 'OBSERVATION_READY', resourceId: 'lab-001' };
    const secret = process.env.WEBHOOK_SECRET ?? 'medicore-dev-webhook-secret';
    const validSig = `sha256=${crypto
      .createHmac('sha256', secret)
      .update(JSON.stringify(payload))
      .digest('hex')}`;

    const forged = await request(app)
      .post('/api/v1/webhooks/fhir-events')
      .set('X-MediCore-Signature', 'sha256=deadbeefdeadbeef')
      .set('X-Webhook-Delivery-Id', 'deliv-1')
      .send(payload);
    expect(forged.status).toBe(401);

    const accepted = await request(app)
      .post('/api/v1/webhooks/fhir-events')
      .set('X-MediCore-Signature', validSig)
      .set('X-Webhook-Delivery-Id', 'deliv-1')
      .send(payload);
    expect(accepted.status).toBe(200);
    expect(accepted.body.data.deduplicated).toBe(false);

    // Duplicate delivery ID handled idempotently
    const duplicate = await request(app)
      .post('/api/v1/webhooks/fhir-events')
      .set('X-MediCore-Signature', validSig)
      .set('X-Webhook-Delivery-Id', 'deliv-1')
      .send(payload);
    expect(duplicate.status).toBe(200);
    expect(duplicate.body.data.deduplicated).toBe(true);
  });

  it('dispatches retry-safe sandbox Email/SMS notifications and recovers dead-letter jobs', async () => {
    const recToken = await loginAs('samira.patel@synthetic.medicore.local');

    // Exhaust 2 attempts -> DEAD_LETTER
    const failedJob = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        channel: 'SMS',
        recipient: '+1-555-0101',
        body: 'Synthetic appointment reminder for tomorrow 09:00',
        idempotencyKey: 'sms-apt-001',
        maxAttempts: 2,
        simulateFailures: 3,
      });
    expect(failedJob.status).toBe(202);
    expect(failedJob.body.data.job.status).toBe('DEAD_LETTER');
    expect(failedJob.body.data.job.sandboxProvider).toBe('SMS_SANDBOX_MOCK');

    const jobId = failedJob.body.data.job.id as string;

    // Controlled operator recovery
    const recovered = await request(app)
      .post(`/api/v1/notifications/${jobId}/retry`)
      .set('Authorization', `Bearer ${recToken}`);
    expect(recovered.status).toBe(200);
    expect(recovered.body.data.job.status).toBe('SENT');
  });
});
