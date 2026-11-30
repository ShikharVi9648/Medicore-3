import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import {
  resetSyntheticStore,
  SYNTHETIC_DEMO_PASSWORD,
} from '../src/data/syntheticStore';
import { clearRevokedTokens } from '../src/middleware/auth';
import { clearWorkflowIdempotencyCache } from '../src/services/workflowEngine';

const app = createApp();

async function loginAs(email: string): Promise<string> {
  const res = await request(app).post('/api/v1/auth/login').send({
    email,
    password: SYNTHETIC_DEMO_PASSWORD,
  });
  expect(res.status).toBe(200);
  return res.body.data.accessToken as string;
}

describe('Assessment 12 — Comprehensive Privacy & Clinical Workflow Matrix', () => {
  beforeEach(() => {
    resetSyntheticStore();
    clearRevokedTokens();
    clearWorkflowIdempotencyCache();
  });

  it('prevents appointment collisions including partial overlaps while allowing back-to-back and cancelled slots', async () => {
    const recToken = await loginAs('samira.patel@synthetic.medicore.local');

    // apt-001 occupies prov-001 at 2026-12-01T09:00:00Z - 09:30:00Z
    // Partial tail overlap (08:45 - 09:15) -> 409
    const tailOverlap = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId: 'pat-002',
        providerId: 'prov-001',
        departmentId: 'dept-cardio',
        scheduledStart: '2026-12-01T08:45:00.000Z',
        scheduledEnd: '2026-12-01T09:15:00.000Z',
        reason: 'Tail overlap collision test',
      });
    expect(tailOverlap.status).toBe(409);

    // Back-to-back exact boundary (09:30 - 10:00) -> 201
    const adjacentOk = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId: 'pat-002',
        providerId: 'prov-001',
        departmentId: 'dept-cardio',
        scheduledStart: '2026-12-01T09:30:00.000Z',
        scheduledEnd: '2026-12-01T10:00:00.000Z',
        reason: 'Adjacent slot without overlap',
      });
    expect(adjacentOk.status).toBe(201);

    // Cancel apt-001, then rebook 09:00 - 09:30 -> 201
    await request(app)
      .patch('/api/v1/appointments/apt-001/status')
      .set('Authorization', `Bearer ${recToken}`)
      .send({ status: 'CANCELLED' });

    const rebookFreed = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId: 'pat-002',
        providerId: 'prov-001',
        departmentId: 'dept-cardio',
        scheduledStart: '2026-12-01T09:00:00.000Z',
        scheduledEnd: '2026-12-01T09:30:00.000Z',
        reason: 'Rebooked cancelled slot',
      });
    expect(rebookFreed.status).toBe(201);
  });

  it('enforces immediate access revocation and restoration on patient consent changes', async () => {
    const mayaToken = await loginAs('maya.lin@synthetic.medicore.local');
    const drVanceToken = await loginAs('elena.vance@synthetic.medicore.local');

    // Initially Maya Lin (pat-001) has consent=true -> Dr. Vance can read encounter & labs & FHIR
    expect(
      (
        await request(app)
          .get('/api/v1/encounters/enc-001')
          .set('Authorization', `Bearer ${drVanceToken}`)
      ).status,
    ).toBe(200);

    // Maya revokes consent
    const revoke = await request(app)
      .patch('/api/v1/patients/pat-001/consent')
      .set('Authorization', `Bearer ${mayaToken}`)
      .send({ consentGrantedToCareTeam: false });
    expect(revoke.status).toBe(200);

    // Doctor is immediately blocked from encounter, lab order, and FHIR export
    expect(
      (
        await request(app)
          .get('/api/v1/encounters/enc-001')
          .set('Authorization', `Bearer ${drVanceToken}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/v1/lab-orders/lab-001')
          .set('Authorization', `Bearer ${drVanceToken}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/v1/fhir/export/patient/pat-001')
          .set('Authorization', `Bearer ${drVanceToken}`)
      ).status,
    ).toBe(403);

    // Maya re-grants consent -> access restored
    await request(app)
      .patch('/api/v1/patients/pat-001/consent')
      .set('Authorization', `Bearer ${mayaToken}`)
      .send({ consentGrantedToCareTeam: true });

    expect(
      (
        await request(app)
          .get('/api/v1/encounters/enc-001')
          .set('Authorization', `Bearer ${drVanceToken}`)
      ).status,
    ).toBe(200);
  });

  it('rejects invalid prescriptions, missing lab result fields, and unauthorized cross-role writes', async () => {
    const drVanceToken = await loginAs('elena.vance@synthetic.medicore.local');
    const labToken = await loginAs('devon.cho@synthetic.medicore.local');
    const nurseToken = await loginAs('hannah.brooks@synthetic.medicore.local');

    // Invalid prescription payload -> 422
    const invalidRx = await request(app)
      .post('/api/v1/prescriptions')
      .set('Authorization', `Bearer ${drVanceToken}`)
      .send({
        patientId: 'pat-001',
        encounterId: 'enc-001',
        medication: '',
        dosage: '',
        frequency: 'X',
      });
    expect(invalidRx.status).toBe(422);
    expect(invalidRx.body.error.code).toBe('VALIDATION_ERROR');

    // Prescription for unconsented patient -> 403
    const unconsentedRx = await request(app)
      .post('/api/v1/prescriptions')
      .set('Authorization', `Bearer ${drVanceToken}`)
      .send({
        patientId: 'pat-003',
        encounterId: 'enc-003',
        medication: 'Synthetic-Med 10mg',
        dosage: '10 mg',
        frequency: 'Daily',
      });
    expect(unconsentedRx.status).toBe(403);

    // Nurse cannot prescribe -> 403
    const nurseRx = await request(app)
      .post('/api/v1/prescriptions')
      .set('Authorization', `Bearer ${nurseToken}`)
      .send({
        patientId: 'pat-001',
        encounterId: 'enc-001',
        medication: 'Synthetic-Med 10mg',
        dosage: '10 mg',
        frequency: 'Daily',
      });
    expect(nurseRx.status).toBe(403);

    // Missing lab result data -> 422
    const missingLabData = await request(app)
      .patch('/api/v1/lab-orders/lab-002/result')
      .set('Authorization', `Bearer ${labToken}`)
      .send({
        resultValue: '',
        unit: '',
        abnormalFlag: 'UNKNOWN_FLAG',
      });
    expect(missingLabData.status).toBe(422);
    expect(missingLabData.body.error.stack).toBeUndefined();
  });

  it('audits cross-patient access attempts and enforces strict role matrix across sensitive endpoints', async () => {
    const carlosToken = await loginAs('carlos.vega@synthetic.medicore.local');
    const recToken = await loginAs('samira.patel@synthetic.medicore.local');
    const billToken = await loginAs('jordan.morales@synthetic.medicore.local');
    const adminToken = await loginAs('avery.sterling@synthetic.medicore.local');

    // Cross-patient reads by Carlos (pat-002) against Maya (pat-001)
    expect(
      (
        await request(app)
          .get('/api/v1/patients/pat-001')
          .set('Authorization', `Bearer ${carlosToken}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/v1/encounters/enc-001')
          .set('Authorization', `Bearer ${carlosToken}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/v1/invoices/inv-001')
          .set('Authorization', `Bearer ${carlosToken}`)
      ).status,
    ).toBe(403);

    // Non-clinical roles blocked from clinical notes, labs, and audit logs
    expect(
      (
        await request(app)
          .get('/api/v1/lab-orders')
          .set('Authorization', `Bearer ${recToken}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/v1/audit-logs')
          .set('Authorization', `Bearer ${billToken}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/v1/encounters')
          .set('Authorization', `Bearer ${adminToken}`)
      ).status,
    ).toBe(403);

    // Audit trail captures all DENIED events
    const auditRes = await request(app)
      .get('/api/v1/audit-logs?outcome=DENIED')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data.auditLogs.length).toBeGreaterThanOrEqual(6);
  });
});
