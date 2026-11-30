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

describe('MediCore API — Role-Based & Record-Scoped Access Control', () => {
  beforeEach(() => {
    resetSyntheticStore();
    clearRevokedTokens();
  });

  it('authenticates synthetic users and revokes token on logout (main success + failure path)', async () => {
    const token = await loginAs('maya.lin@synthetic.medicore.local');

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.role).toBe('PATIENT');

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    expect(logoutRes.status).toBe(200);

    // Revoked token must fail on subsequent calls
    const afterLogout = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(afterLogout.status).toBe(401);
    expect(afterLogout.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects invalid login input safely without stack traces', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'not-an-email',
      password: '123',
    });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.stack).toBeUndefined();
  });

  it('enforces strict patient self-only access and audits cross-patient attempts', async () => {
    const mayaToken = await loginAs('maya.lin@synthetic.medicore.local');

    // Own record succeeds
    const ownEncounters = await request(app)
      .get('/api/v1/encounters')
      .set('Authorization', `Bearer ${mayaToken}`);
    expect(ownEncounters.status).toBe(200);
    expect(ownEncounters.body.data.encounters).toHaveLength(1);
    expect(ownEncounters.body.data.encounters[0].patientId).toBe('pat-001');

    // Cross-patient IDOR attempt is blocked
    const crossPatient = await request(app)
      .get('/api/v1/patients/pat-002')
      .set('Authorization', `Bearer ${mayaToken}`);
    expect(crossPatient.status).toBe(403);
    expect(crossPatient.body.error.code).toBe('FORBIDDEN');

    // Verify Admin sees the DENIED audit event
    const adminToken = await loginAs('avery.sterling@synthetic.medicore.local');
    const auditRes = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(auditRes.status).toBe(200);
    expect(
      auditRes.body.data.auditLogs.some(
        (l: { outcome: string; resourceId: string }) =>
          l.outcome === 'DENIED' && l.resourceId === 'pat-002',
      ),
    ).toBe(true);
  });

  it('enforces clinician relationship and patient consent boundaries', async () => {
    const drVanceToken = await loginAs('elena.vance@synthetic.medicore.local');

    // Dr. Vance sees Maya Lin (assigned + consent=true), NOT Carlos (unassigned) or Priya (consent=false)
    const patientsRes = await request(app)
      .get('/api/v1/patients')
      .set('Authorization', `Bearer ${drVanceToken}`);
    expect(patientsRes.status).toBe(200);
    expect(patientsRes.body.data.patients.map((p: { id: string }) => p.id)).toEqual([
      'pat-001',
    ]);

    // Unassigned encounter blocked
    const unassignedEnc = await request(app)
      .get('/api/v1/encounters/enc-002')
      .set('Authorization', `Bearer ${drVanceToken}`);
    expect(unassignedEnc.status).toBe(403);

    // Consent-revoked encounter blocked even though Dr. Vance is primary provider
    const revokedEnc = await request(app)
      .get('/api/v1/encounters/enc-003')
      .set('Authorization', `Bearer ${drVanceToken}`);
    expect(revokedEnc.status).toBe(403);

    // If Priya grants consent, Dr. Vance immediately gains access
    const priyaToken = await loginAs('priya.nair@synthetic.medicore.local');
    const consentRes = await request(app)
      .patch('/api/v1/patients/pat-003/consent')
      .set('Authorization', `Bearer ${priyaToken}`)
      .send({ consentGrantedToCareTeam: true });
    expect(consentRes.status).toBe(200);

    const allowedNow = await request(app)
      .get('/api/v1/encounters/enc-003')
      .set('Authorization', `Bearer ${drVanceToken}`);
    expect(allowedNow.status).toBe(200);
  });

  it('prevents non-clinical roles from accessing clinical encounters and separates nurse scope', async () => {
    const nurseToken = await loginAs('hannah.brooks@synthetic.medicore.local');
    const nurseEnc = await request(app)
      .get('/api/v1/encounters/enc-001')
      .set('Authorization', `Bearer ${nurseToken}`);
    expect(nurseEnc.status).toBe(200);
    expect(nurseEnc.body.data.encounter.prescriptions).toBeUndefined();

    for (const email of [
      'samira.patel@synthetic.medicore.local',
      'devon.cho@synthetic.medicore.local',
      'jordan.morales@synthetic.medicore.local',
      'avery.sterling@synthetic.medicore.local',
    ]) {
      const token = await loginAs(email);
      const res = await request(app)
        .get('/api/v1/encounters')
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(403);
    }
  });

  it('prevents overlapping provider appointments on receptionist scheduling', async () => {
    const recToken = await loginAs('samira.patel@synthetic.medicore.local');

    // Overlaps apt-001 (prov-001 at 2026-12-01T09:00:00Z - 09:30:00Z)
    const conflictRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId: 'pat-002',
        providerId: 'prov-001',
        departmentId: 'dept-cardio',
        scheduledStart: '2026-12-01T09:15:00.000Z',
        scheduledEnd: '2026-12-01T09:45:00.000Z',
        reason: 'Overlapping slot test',
      });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.error.code).toBe('CONFLICT');

    // Non-overlapping slot succeeds
    const okRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId: 'pat-002',
        providerId: 'prov-001',
        departmentId: 'dept-cardio',
        scheduledStart: '2026-12-02T09:00:00.000Z',
        scheduledEnd: '2026-12-02T09:30:00.000Z',
        reason: 'Valid follow-up appointment',
      });
    expect(okRes.status).toBe(201);
  });

  it('allows lab technicians to record verified results and billing officers to settle invoices', async () => {
    const labToken = await loginAs('devon.cho@synthetic.medicore.local');
    const labRes = await request(app)
      .patch('/api/v1/lab-orders/lab-002/result')
      .set('Authorization', `Bearer ${labToken}`)
      .send({
        resultValue: '188',
        unit: 'mg/dL',
        referenceRange: '< 200 mg/dL',
        abnormalFlag: 'NORMAL',
      });
    expect(labRes.status).toBe(200);
    expect(labRes.body.data.labOrder.status).toBe('COMPLETED');

    const billToken = await loginAs('jordan.morales@synthetic.medicore.local');
    const invRes = await request(app)
      .patch('/api/v1/invoices/inv-001/status')
      .set('Authorization', `Bearer ${billToken}`)
      .send({ status: 'PAID', paymentMethod: 'INSURANCE_SANDBOX' });
    expect(invRes.status).toBe(200);
    expect(invRes.body.data.invoice.status).toBe('PAID');
  });
});
