import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import {
  resetSyntheticStore,
  SYNTHETIC_DEMO_PASSWORD,
} from '../src/data/syntheticStore';
import { clearRevokedTokens } from '../src/middleware/auth';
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

describe('Assessment 15 — Healthcare Incident Simulations & Regression Controls', () => {
  beforeEach(() => {
    resetSyntheticStore();
    clearRevokedTokens();
    clearNotificationQueue();
  });

  it('INC-01: detects, blocks, and correlates unauthorized clinical record access via X-Request-Id', async () => {
    const carlosToken = await loginAs('carlos.vega@synthetic.medicore.local');
    const adminToken = await loginAs('avery.sterling@synthetic.medicore.local');

    const incidentReqId = 'inc-01-trace-9981';
    const attempt = await request(app)
      .get('/api/v1/encounters/enc-001')
      .set('Authorization', `Bearer ${carlosToken}`)
      .set('X-Request-Id', incidentReqId);

    expect(attempt.status).toBe(403);
    expect(attempt.headers['x-request-id']).toBe(incidentReqId);

    const audit = await request(app)
      .get('/api/v1/audit-logs?outcome=DENIED')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(
      audit.body.data.auditLogs.some(
        (log: { requestId: string; resourceId: string }) =>
          log.requestId === incidentReqId && log.resourceId === 'enc-001',
      ),
    ).toBe(true);
  });

  it('INC-02: prevents overlapping doctor appointment conflict during double-booking incident', async () => {
    const recToken = await loginAs('samira.patel@synthetic.medicore.local');

    const conflict = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId: 'pat-002',
        providerId: 'prov-001',
        departmentId: 'dept-cardio',
        scheduledStart: '2026-12-01T09:05:00.000Z',
        scheduledEnd: '2026-12-01T09:35:00.000Z',
        reason: 'Double booking incident simulation',
      });

    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('CONFLICT');
  });

  it('INC-03: surfaces delayed/failed sandbox notifications in dead-letter queue and recovers safely without duplicates', async () => {
    const recToken = await loginAs('samira.patel@synthetic.medicore.local');

    const delayed = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        channel: 'EMAIL',
        recipient: 'maya.lin@synthetic.medicore.local',
        subject: 'Appointment Reminder',
        body: 'Delayed gateway simulation',
        idempotencyKey: 'inc-03-notify-01',
        maxAttempts: 2,
        simulateFailures: 5,
      });

    expect(delayed.status).toBe(202);
    expect(delayed.body.data.job.status).toBe('DEAD_LETTER');
    const jobId = delayed.body.data.job.id as string;

    const dlqList = await request(app)
      .get('/api/v1/notifications?status=DEAD_LETTER')
      .set('Authorization', `Bearer ${recToken}`);
    expect(dlqList.body.data.notifications).toHaveLength(1);

    const recovered = await request(app)
      .post(`/api/v1/notifications/${jobId}/retry`)
      .set('Authorization', `Bearer ${recToken}`);
    expect(recovered.status).toBe(200);
    expect(recovered.body.data.job.status).toBe('SENT');
  });

  it('INC-04: handles database outage gracefully with 503 DEPENDENCY_UNAVAILABLE and zero credential leakage', async () => {
    const outage = await request(app).get(
      '/api/v1/ready?checkDb=true&dbProbeMode=simulate-outage',
    );
    expect(outage.status).toBe(503);
    expect(outage.body.success).toBe(false);
    expect(outage.body.error.code).toBe('DEPENDENCY_UNAVAILABLE');
    expect(JSON.stringify(outage.body)).not.toContain('postgresql://');
    expect(JSON.stringify(outage.body)).not.toContain('invalid:invalid');
  });

  it('INC-05: blocks incorrect lab result association (patient/test mismatch and completed overwrite)', async () => {
    const labToken = await loginAs('devon.cho@synthetic.medicore.local');
    const adminToken = await loginAs('avery.sterling@synthetic.medicore.local');

    // Attempt to attach lab-002 (Carlos Vega / LIPID-SYN) with Maya Lin expectedPatientId
    const mismatch = await request(app)
      .patch('/api/v1/lab-orders/lab-002/result')
      .set('Authorization', `Bearer ${labToken}`)
      .send({
        resultValue: '190',
        unit: 'mg/dL',
        referenceRange: '< 200 mg/dL',
        abnormalFlag: 'NORMAL',
        expectedPatientId: 'pat-001',
        expectedTestCode: 'LIPID-SYN',
      });
    expect(mismatch.status).toBe(409);
    expect(mismatch.body.error.code).toBe('CONFLICT');

    // Attempt to overwrite already-completed lab-001
    const overwrite = await request(app)
      .patch('/api/v1/lab-orders/lab-001/result')
      .set('Authorization', `Bearer ${labToken}`)
      .send({
        resultValue: '15.0',
        unit: 'g/dL',
        referenceRange: '12.0 - 15.5 g/dL',
        abnormalFlag: 'NORMAL',
      });
    expect(overwrite.status).toBe(409);

    const denied = await request(app)
      .get('/api/v1/audit-logs?outcome=DENIED&resourceType=LabOrder')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(denied.body.data.auditLogs.length).toBeGreaterThanOrEqual(2);
  });
});
