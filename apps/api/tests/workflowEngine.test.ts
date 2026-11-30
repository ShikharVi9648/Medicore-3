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

describe('Assessment 07 — Appointment & Care Workflow Engine', () => {
  beforeEach(() => {
    resetSyntheticStore();
    clearRevokedTokens();
    clearWorkflowIdempotencyCache();
  });

  it('computes provider availability slots, validates IANA timezones, and enforces clinic schedule windows', async () => {
    const recToken = await loginAs('samira.patel@synthetic.medicore.local');

    // TUESDAY 2026-12-01 has prov-001 schedule 09:00-13:00 (30m slots)
    const availRes = await request(app)
      .get('/api/v1/providers/prov-001/availability?date=2026-12-01&timezone=America/New_York')
      .set('Authorization', `Bearer ${recToken}`);
    expect(availRes.status).toBe(200);
    expect(availRes.body.data.slots.length).toBeGreaterThanOrEqual(4);
    expect(availRes.body.data.slots[0].available).toBe(false); // apt-001 occupies 09:00-09:30

    // Invalid IANA timezone rejected with 422
    const badTz = await request(app)
      .get('/api/v1/providers/prov-001/availability?date=2026-12-01&timezone=Mars/Olympus')
      .set('Authorization', `Bearer ${recToken}`);
    expect(badTz.status).toBe(422);

    // Booking outside prov-001 clinic hours when enforceScheduleWindow=true fails with 409
    const outsideWindow = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId: 'pat-002',
        providerId: 'prov-001',
        departmentId: 'dept-cardio',
        scheduledStart: '2026-12-01T18:00:00.000Z',
        scheduledEnd: '2026-12-01T18:30:00.000Z',
        timezone: 'UTC',
        enforceScheduleWindow: true,
        reason: 'After hours request',
      });
    expect(outsideWindow.status).toBe(409);

    // Booking inside clinic hours with Idempotency-Key succeeds and replays safely
    const validPayload = {
      patientId: 'pat-002',
      providerId: 'prov-001',
      departmentId: 'dept-cardio',
      scheduledStart: '2026-12-01T10:00:00.000Z',
      scheduledEnd: '2026-12-01T10:30:00.000Z',
      timezone: 'UTC',
      enforceScheduleWindow: true,
      reason: 'In-window clinic follow-up',
    };

    const first = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .set('Idempotency-Key', 'wf-book-001')
      .send(validPayload);
    expect(first.status).toBe(201);

    const replay = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${recToken}`)
      .set('Idempotency-Key', 'wf-book-001')
      .send(validPayload);
    expect(replay.status).toBe(200);
    expect(replay.body.data.replayed).toBe(true);
    expect(replay.body.data.appointment.id).toBe(first.body.data.appointment.id);
  });

  it('promotes highest-priority waitlist entry automatically when an appointment is cancelled', async () => {
    const recToken = await loginAs('samira.patel@synthetic.medicore.local');

    // Add ROUTINE then URGENT waitlist entries for prov-001 on 2026-12-01
    await request(app)
      .post('/api/v1/waitlist')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId: 'pat-002',
        providerId: 'prov-001',
        departmentId: 'dept-cardio',
        preferredDate: '2026-12-01',
        priority: 'ROUTINE',
        reason: 'Routine checkup waitlist',
      });

    const urgentRes = await request(app)
      .post('/api/v1/waitlist')
      .set('Authorization', `Bearer ${recToken}`)
      .send({
        patientId: 'pat-003',
        providerId: 'prov-001',
        departmentId: 'dept-cardio',
        preferredDate: '2026-12-01',
        priority: 'URGENT',
        reason: 'Urgent palpitation follow-up',
      });
    expect(urgentRes.status).toBe(201);

    // Cancel apt-001 (2026-12-01T09:00Z - 09:30Z for prov-001) -> URGENT entry promoted
    const cancelRes = await request(app)
      .patch('/api/v1/appointments/apt-001/status')
      .set('Authorization', `Bearer ${recToken}`)
      .send({ status: 'CANCELLED' });

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.promotedWaitlist.id).toBe(
      urgentRes.body.data.waitlistEntry.id,
    );
    expect(cancelRes.body.data.promotedWaitlist.status).toBe('PROMOTED');
    expect(cancelRes.body.data.promotedAppointment.patientId).toBe('pat-003');
  });

  it('enforces controlled encounter, prescription, and appointment state-machine transitions', async () => {
    const recToken = await loginAs('samira.patel@synthetic.medicore.local');
    const drToken = await loginAs('elena.vance@synthetic.medicore.local');

    // Appointment cannot jump SCHEDULED -> COMPLETED directly
    const invalidAptJump = await request(app)
      .patch('/api/v1/appointments/apt-003/status')
      .set('Authorization', `Bearer ${recToken}`)
      .send({ status: 'COMPLETED' });
    expect(invalidAptJump.status).toBe(409);

    // Completed encounter (enc-001) cannot revert to IN_PROGRESS
    const invalidEncRevert = await request(app)
      .patch('/api/v1/encounters/enc-001')
      .set('Authorization', `Bearer ${drToken}`)
      .send({ status: 'IN_PROGRESS' });
    expect(invalidEncRevert.status).toBe(409);
  });
});
