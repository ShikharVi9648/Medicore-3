import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import {
  resetSyntheticStore,
  SYNTHETIC_DEMO_PASSWORD,
} from '../src/data/syntheticStore';
import { clearRevokedTokens } from '../src/middleware/auth';
import { clearRateLimits } from '../src/middleware/rateLimit';

const app = createApp();

async function loginPair(email: string): Promise<{
  accessToken: string;
  refreshToken: string;
}> {
  const res = await request(app).post('/api/v1/auth/login').send({
    email,
    password: SYNTHETIC_DEMO_PASSWORD,
  });
  expect(res.status).toBe(200);
  return {
    accessToken: res.body.data.accessToken as string,
    refreshToken: res.body.data.refreshToken as string,
  };
}

describe('Assessment 04 — Clinical Data Security, Refresh Rotation & IDOR Protection', () => {
  beforeEach(() => {
    resetSyntheticStore();
    clearRevokedTokens();
    clearRateLimits();
  });

  it('rotates refresh tokens and revokes entire session family on replay attack', async () => {
    const first = await loginPair('maya.lin@synthetic.medicore.local');

    // Refresh token cannot be used directly as Bearer access token
    const refreshAsAccess = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${first.refreshToken}`);
    expect(refreshAsAccess.status).toBe(401);

    // Legitimate rotation succeeds and yields fresh tokens
    const rotated = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: first.refreshToken });
    expect(rotated.status).toBe(200);
    const secondRefresh = rotated.body.data.refreshToken as string;
    expect(secondRefresh).not.toBe(first.refreshToken);

    // Replay of already-used refresh token triggers family revocation
    const replay = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: first.refreshToken });
    expect(replay.status).toBe(401);

    // Even the newer token in the same family is now revoked
    const victimAfterReplay = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: secondRefresh });
    expect(victimAfterReplay.status).toBe(401);

    // Admin audit trail captured REFRESH_REPLAY_DETECTED
    const admin = await loginPair('avery.sterling@synthetic.medicore.local');
    const logs = await request(app)
      .get('/api/v1/audit-logs?action=REFRESH_REPLAY_DETECTED')
      .set('Authorization', `Bearer ${admin.accessToken}`);
    expect(logs.status).toBe(200);
    expect(logs.body.data.auditLogs.length).toBeGreaterThanOrEqual(1);
  });

  it('revokes all active sessions for a user on /auth/revoke-all', async () => {
    const session1 = await loginPair('elena.vance@synthetic.medicore.local');
    const session2 = await loginPair('elena.vance@synthetic.medicore.local');

    const revoke = await request(app)
      .post('/api/v1/auth/revoke-all')
      .set('Authorization', `Bearer ${session1.accessToken}`);
    expect(revoke.status).toBe(200);

    const checkSession2 = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${session2.accessToken}`);
    expect(checkSession2.status).toBe(401);
  });

  it('blocks IDOR attempts across appointments, lab orders, invoices, and consent endpoints', async () => {
    const maya = await loginPair('maya.lin@synthetic.medicore.local');

    // Cross-patient appointment read denied
    const crossApt = await request(app)
      .get('/api/v1/appointments/apt-002')
      .set('Authorization', `Bearer ${maya.accessToken}`);
    expect(crossApt.status).toBe(403);

    // Cross-patient lab order read denied
    const crossLab = await request(app)
      .get('/api/v1/lab-orders/lab-002')
      .set('Authorization', `Bearer ${maya.accessToken}`);
    expect(crossLab.status).toBe(403);

    // Cross-patient invoice read denied
    const crossInv = await request(app)
      .get('/api/v1/invoices/inv-002')
      .set('Authorization', `Bearer ${maya.accessToken}`);
    expect(crossInv.status).toBe(403);

    // Cross-patient consent update denied
    const crossConsent = await request(app)
      .patch('/api/v1/patients/pat-002/consent')
      .set('Authorization', `Bearer ${maya.accessToken}`)
      .send({ consentGrantedToCareTeam: false });
    expect(crossConsent.status).toBe(403);

    // Admin audit trail recorded all DENIED events
    const admin = await loginPair('avery.sterling@synthetic.medicore.local');
    const denied = await request(app)
      .get('/api/v1/audit-logs?outcome=DENIED')
      .set('Authorization', `Bearer ${admin.accessToken}`);
    expect(denied.status).toBe(200);
    expect(denied.body.data.auditLogs.length).toBeGreaterThanOrEqual(4);
  });

  it('enforces least-privilege RBAC and logs RBAC_DENIED events without leaking sensitive payloads', async () => {
    const billing = await loginPair('jordan.morales@synthetic.medicore.local');
    const res = await request(app)
      .get('/api/v1/prescriptions')
      .set('Authorization', `Bearer ${billing.accessToken}`);
    expect(res.status).toBe(403);
    expect(res.body.error.stack).toBeUndefined();
    expect(res.body.data).toBeUndefined();

    const admin = await loginPair('avery.sterling@synthetic.medicore.local');
    const rbacDenied = await request(app)
      .get('/api/v1/audit-logs?action=RBAC_DENIED')
      .set('Authorization', `Bearer ${admin.accessToken}`);
    expect(rbacDenied.status).toBe(200);
    expect(rbacDenied.body.data.auditLogs.length).toBeGreaterThanOrEqual(1);
  });
});
