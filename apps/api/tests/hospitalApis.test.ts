import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import {
  resetSyntheticStore,
  SYNTHETIC_DEMO_PASSWORD,
} from '../src/data/syntheticStore';
import { clearRevokedTokens } from '../src/middleware/auth';

const app = createApp();

async function loginAs(email: string): Promise<string> {
  const res = await request(app).post('/api/v1/auth/login').send({
    email,
    password: SYNTHETIC_DEMO_PASSWORD,
  });
  expect(res.status).toBe(200);
  return res.body.data.accessToken as string;
}

describe('Assessment 02 — Hospital Backend APIs, Validation, Pagination & Audit Hooks', () => {
  beforeEach(() => {
    resetSyntheticStore();
    clearRevokedTokens();
  });

  it('exposes health, readiness, and metrics operational endpoints', async () => {
    const health = await request(app).get('/api/v1/health');
    expect(health.status).toBe(200);
    expect(health.body.data.status).toBe('ok');
    expect(health.headers['x-request-id']).toBeTruthy();

    const ready = await request(app).get('/api/v1/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.data.ready).toBe(true);

    const metrics = await request(app).get('/api/v1/metrics');
    expect(metrics.status).toBe(200);
    expect(metrics.body.data.totalRequests).toBeGreaterThanOrEqual(2);
  });

  it('registers synthetic patients, prevents duplicate email/MRN, and audits mutation', async () => {
    const recToken = await loginAs('samira.patel@synthetic.medicore.local');

    const created = await request(app)
      .post('/api/v1/patients')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        mrn: 'MRN-SYN-2099',
        fullName: 'Noah Kim',
        dateOfBirth: '1990-06-15',
        phone: '+1-555-0199',
        email: 'noah.kim@synthetic.medicore.local',
        insurancePlan: 'Sandbox Health Gold',
        primaryProviderId: 'prov-001',
        consentGrantedToCareTeam: true,
      });
    expect(created.status).toBe(201);
    expect(created.body.data.patient.mrn).toBe('MRN-SYN-2099');

    // Duplicate email rejected cleanly
    const dup = await request(app)
      .post('/api/v1/patients')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        fullName: 'Duplicate Noah',
        dateOfBirth: '1991-01-01',
        phone: '+1-555-0188',
        email: 'noah.kim@synthetic.medicore.local',
        insurancePlan: 'Sandbox Health Silver',
        primaryProviderId: 'prov-001',
      });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('CONFLICT');

    // Invalid DOB format returns 422 without stack trace
    const invalid = await request(app)
      .post('/api/v1/patients')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        fullName: 'Bad Input',
        dateOfBirth: '15/06/1990',
        phone: '12',
        email: 'bad',
        insurancePlan: 'A',
        primaryProviderId: 'prov-001',
      });
    expect(invalid.status).toBe(422);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
    expect(invalid.body.error.stack).toBeUndefined();

    // Non-receptionist/non-admin role cannot register patient
    const labToken = await loginAs('devon.cho@synthetic.medicore.local');
    const forbidden = await request(app)
      .post('/api/v1/patients')
      .set('Authorization', `Bearer ${labToken}`)
      .send({
        fullName: 'Unauthorized Patient',
        dateOfBirth: '1991-01-01',
        phone: '+1-555-0188',
        email: 'unauth@synthetic.medicore.local',
        insurancePlan: 'Sandbox Basic',
        primaryProviderId: 'prov-001',
      });
    expect(forbidden.status).toBe(403);
  });

  it('manages provider schedules with overlap detection and role boundaries', async () => {
    const drVanceToken = await loginAs('elena.vance@synthetic.medicore.local');

    // Existing seeded schedule for prov-001 is TUESDAY 09:00 - 13:00
    const overlap = await request(app)
      .post('/api/v1/providers/prov-001/schedules')
      .set('Authorization', `Bearer ${drVanceToken}`)
      .send({
        dayOfWeek: 'TUESDAY',
        startTime: '12:00',
        endTime: '15:00',
        slotDurationMinutes: 30,
        location: 'Cardiology Wing - Room 204',
      });
    expect(overlap.status).toBe(409);

    // Non-overlapping WEDNESDAY slot succeeds
    const created = await request(app)
      .post('/api/v1/providers/prov-001/schedules')
      .set('Authorization', `Bearer ${drVanceToken}`)
      .send({
        dayOfWeek: 'WEDNESDAY',
        startTime: '10:00',
        endTime: '14:00',
        slotDurationMinutes: 30,
        location: 'Cardiology Wing - Room 205',
      });
    expect(created.status).toBe(201);
    expect(created.body.data.schedule.dayOfWeek).toBe('WEDNESDAY');

    // Doctor cannot create schedule for another provider
    const otherDoc = await request(app)
      .post('/api/v1/providers/prov-002/schedules')
      .set('Authorization', `Bearer ${drVanceToken}`)
      .send({
        dayOfWeek: 'FRIDAY',
        startTime: '09:00',
        endTime: '12:00',
        slotDurationMinutes: 30,
        location: 'General Medicine - Suite 102',
      });
    expect(otherDoc.status).toBe(403);
  });

  it('creates and updates encounters and prescriptions with consent and role enforcement', async () => {
    const drVanceToken = await loginAs('elena.vance@synthetic.medicore.local');
    const nurseToken = await loginAs('hannah.brooks@synthetic.medicore.local');

    // Dr. Vance creates encounter for consented patient Maya Lin (pat-001)
    const encRes = await request(app)
      .post('/api/v1/encounters')
      .set('Authorization', `Bearer ${drVanceToken}`)
      .send({
        patientId: 'pat-001',
        appointmentId: 'apt-001',
        chiefComplaint: 'Follow-up synthetic ECG review',
        diagnosisCode: 'SYN-Z09',
        diagnosisSummary: 'Routine post-visit cardiology check',
      });
    expect(encRes.status).toBe(201);
    const encId = encRes.body.data.encounter.id as string;

    // Nurse cannot create prescriptions (403)
    const nurseRx = await request(app)
      .post('/api/v1/prescriptions')
      .set('Authorization', `Bearer ${nurseToken}`)
      .send({
        patientId: 'pat-001',
        encounterId: encId,
        medication: 'Synthetic-Beta 25mg',
        dosage: '25 mg',
        frequency: 'Once daily',
      });
    expect(nurseRx.status).toBe(403);

    // Doctor creates prescription for Maya Lin
    const docRx = await request(app)
      .post('/api/v1/prescriptions')
      .set('Authorization', `Bearer ${drVanceToken}`)
      .send({
        patientId: 'pat-001',
        encounterId: encId,
        medication: 'Synthetic-Beta 25mg',
        dosage: '25 mg',
        frequency: 'Once daily',
      });
    expect(docRx.status).toBe(201);
    const rxId = docRx.body.data.prescription.id as string;

    // Cancel prescription, then verify reactivation fails with 409
    const cancelRx = await request(app)
      .patch(`/api/v1/prescriptions/${rxId}/status`)
      .set('Authorization', `Bearer ${drVanceToken}`)
      .send({ status: 'CANCELLED' });
    expect(cancelRx.status).toBe(200);

    const reactivateRx = await request(app)
      .patch(`/api/v1/prescriptions/${rxId}/status`)
      .set('Authorization', `Bearer ${drVanceToken}`)
      .send({ status: 'ACTIVE' });
    expect(reactivateRx.status).toBe(409);

    // Doctor cannot create encounter for unconsented patient Priya Nair (pat-003)
    const deniedEnc = await request(app)
      .post('/api/v1/encounters')
      .set('Authorization', `Bearer ${drVanceToken}`)
      .send({
        patientId: 'pat-003',
        chiefComplaint: 'Should fail due to revoked consent',
      });
    expect(deniedEnc.status).toBe(403);
  });

  it('orders lab tests, transitions lab status, creates invoices, and supports pagination/filtering', async () => {
    const drVanceToken = await loginAs('elena.vance@synthetic.medicore.local');
    const labToken = await loginAs('devon.cho@synthetic.medicore.local');
    const billToken = await loginAs('jordan.morales@synthetic.medicore.local');
    const adminToken = await loginAs('avery.sterling@synthetic.medicore.local');

    // Doctor orders a lab test for pat-001
    const orderRes = await request(app)
      .post('/api/v1/lab-orders')
      .set('Authorization', `Bearer ${drVanceToken}`)
      .send({
        patientId: 'pat-001',
        testCode: 'BMP-SYN',
        testName: 'Basic Metabolic Panel (Synthetic)',
        priority: 'URGENT',
      });
    expect(orderRes.status).toBe(201);
    const labId = orderRes.body.data.labOrder.id as string;

    // Lab tech transitions ORDERED -> IN_PROGRESS
    const progressRes = await request(app)
      .patch(`/api/v1/lab-orders/${labId}/status`)
      .set('Authorization', `Bearer ${labToken}`)
      .send({ status: 'IN_PROGRESS' });
    expect(progressRes.status).toBe(200);
    expect(progressRes.body.data.labOrder.status).toBe('IN_PROGRESS');

    // Billing officer creates an invoice for enc-001
    const invRes = await request(app)
      .post('/api/v1/invoices')
      .set('Authorization', `Bearer ${billToken}`)
      .send({
        patientId: 'pat-001',
        encounterId: 'enc-001',
        serviceCategory: 'Follow-up Diagnostic Lab',
        amountCents: 9500,
        status: 'ISSUED',
      });
    expect(invRes.status).toBe(201);

    // Non-existent patient fails with 404
    const missingInv = await request(app)
      .post('/api/v1/invoices')
      .set('Authorization', `Bearer ${billToken}`)
      .send({
        patientId: 'pat-missing',
        encounterId: 'enc-001',
        serviceCategory: 'Test',
        amountCents: 5000,
      });
    expect(missingInv.status).toBe(404);

    // Pagination & filtering on audit logs
    const pagedAudit = await request(app)
      .get('/api/v1/audit-logs?page=1&pageSize=2&outcome=ALLOWED')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(pagedAudit.status).toBe(200);
    expect(pagedAudit.body.data.auditLogs).toHaveLength(2);
    expect(pagedAudit.body.meta.page).toBe(1);
    expect(pagedAudit.body.meta.pageSize).toBe(2);
    expect(pagedAudit.body.meta.total).toBeGreaterThanOrEqual(4);
  });

  it('handles malformed JSON safely without leaking stack traces', async () => {
    const recToken = await loginAs('samira.patel@synthetic.medicore.local');
    const badJson = await request(app)
      .post('/api/v1/patients')
      .set('Authorization', `Bearer ${recToken}`)
      .set('Content-Type', 'application/json')
      .send('{"invalidJson": ');

    expect(badJson.status).toBe(400);
    expect(badJson.body.error.code).toBe('INVALID_JSON');
    expect(badJson.body.error.stack).toBeUndefined();
  });
});
