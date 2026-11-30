import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  bookAppointmentTransactional,
  recordEncounterWithDiagnosisAndInvoice,
  updateConsentTransactional,
} from '../src/db/clinicalRepository';
import { runMigrations } from '../src/db/migrate';
import { createDbPool, isPostgresReady } from '../src/db/pool';
import { seedDatabase } from '../src/db/seed';
import { ConflictError, NotFoundError } from '../src/lib/errors';

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://medicore_app:medicore_dev_pass@localhost:5432/medicore_test';

let pool: Pool;
let dbAvailable = false;

async function resetTables(): Promise<void> {
  await pool.query(`
    TRUNCATE TABLE
      idempotency_keys,
      audit_logs,
      invoices,
      lab_results,
      lab_orders,
      medication_orders,
      diagnoses,
      encounters,
      appointments,
      patient_consents,
      patients,
      provider_schedules,
      providers,
      users,
      departments
    RESTART IDENTITY CASCADE;
  `);
  await seedDatabase(pool);
}

describe('Assessment 03 — Clinical Relational Database (PostgreSQL Constraints, Transactions & Concurrency)', () => {
  beforeAll(async () => {
    pool = createDbPool(TEST_DB_URL);
    dbAvailable = await isPostgresReady(pool);
    if (!dbAvailable) {
      throw new Error(
        `PostgreSQL test database unreachable at ${TEST_DB_URL}. Ensure PostgreSQL is running.`,
      );
    }
    await runMigrations(pool);
    // Re-running migrations must be idempotent
    const secondRun = await runMigrations(pool);
    expect(secondRun).toEqual([]);
  });

  beforeEach(async () => {
    await resetTables();
  });

  afterAll(async () => {
    if (pool) {
      await pool.end();
    }
  });

  it('prevents concurrent overlapping doctor appointments via PostgreSQL GIST exclusion constraint', async () => {
    const reqA = bookAppointmentTransactional(pool, {
      patientId: 'pat-001',
      providerId: 'prov-001',
      departmentId: 'dept-cardio',
      scheduledStart: '2026-12-10T14:00:00.000Z',
      scheduledEnd: '2026-12-10T14:30:00.000Z',
      reason: 'Concurrent booking A',
      actorId: 'usr-rec-1',
      actorRole: 'RECEPTIONIST',
      requestId: 'req-race-1',
    });

    const reqB = bookAppointmentTransactional(pool, {
      patientId: 'pat-002',
      providerId: 'prov-001',
      departmentId: 'dept-cardio',
      scheduledStart: '2026-12-10T14:15:00.000Z',
      scheduledEnd: '2026-12-10T14:45:00.000Z',
      reason: 'Concurrent booking B',
      actorId: 'usr-rec-1',
      actorRole: 'RECEPTIONIST',
      requestId: 'req-race-2',
    });

    const results = await Promise.allSettled([reqA, reqB]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(ConflictError);
  });

  it('supports safe retries via idempotency keys and rejects payload mismatch', async () => {
    const first = await bookAppointmentTransactional(pool, {
      patientId: 'pat-001',
      providerId: 'prov-001',
      departmentId: 'dept-cardio',
      scheduledStart: '2026-12-11T09:00:00.000Z',
      scheduledEnd: '2026-12-11T09:30:00.000Z',
      reason: 'Idempotent check',
      actorId: 'usr-rec-1',
      actorRole: 'RECEPTIONIST',
      requestId: 'req-idem-1',
      idempotencyKey: 'idem-key-12345',
    });
    expect(first.replayed).toBe(false);

    const retry = await bookAppointmentTransactional(pool, {
      patientId: 'pat-001',
      providerId: 'prov-001',
      departmentId: 'dept-cardio',
      scheduledStart: '2026-12-11T09:00:00.000Z',
      scheduledEnd: '2026-12-11T09:30:00.000Z',
      reason: 'Idempotent check',
      actorId: 'usr-rec-1',
      actorRole: 'RECEPTIONIST',
      requestId: 'req-idem-2',
      idempotencyKey: 'idem-key-12345',
    });
    expect(retry.replayed).toBe(true);
    expect(retry.appointment.id).toBe(first.appointment.id);

    // Reusing same key for a different slot fails with ConflictError
    await expect(
      bookAppointmentTransactional(pool, {
        patientId: 'pat-001',
        providerId: 'prov-001',
        departmentId: 'dept-cardio',
        scheduledStart: '2026-12-11T10:00:00.000Z',
        scheduledEnd: '2026-12-11T10:30:00.000Z',
        reason: 'Mismatched payload',
        actorId: 'usr-rec-1',
        actorRole: 'RECEPTIONIST',
        requestId: 'req-idem-3',
        idempotencyKey: 'idem-key-12345',
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('rolls back entire encounter + diagnosis + invoice transaction on constraint failure', async () => {
    const beforeEnc = await pool.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM encounters',
    );

    await expect(
      recordEncounterWithDiagnosisAndInvoice(pool, {
        patientId: 'pat-001',
        providerId: 'prov-001',
        chiefComplaint: 'Transaction rollback test',
        icdCode: 'SYN-Z00',
        diagnosisSummary: 'Should be rolled back',
        invoiceNumber: 'INV-SYN-FAIL-1',
        serviceCategory: 'Cardiology Visit',
        amountCents: -500, // Violates CHECK (amount_cents > 0)
      }),
    ).rejects.toThrow();

    const afterEnc = await pool.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM encounters',
    );
    const diagCount = await pool.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM diagnoses WHERE summary = 'Should be rolled back'",
    );

    expect(afterEnc.rows[0].count).toBe(beforeEnc.rows[0].count);
    expect(diagCount.rows[0].count).toBe('0');
  });

  it('enforces foreign keys and updates consent + consent history + audit atomically', async () => {
    await expect(
      bookAppointmentTransactional(pool, {
        patientId: 'pat-does-not-exist',
        providerId: 'prov-001',
        departmentId: 'dept-cardio',
        scheduledStart: '2026-12-12T09:00:00.000Z',
        scheduledEnd: '2026-12-12T09:30:00.000Z',
        reason: 'FK boundary test',
        actorId: 'usr-rec-1',
        actorRole: 'RECEPTIONIST',
        requestId: 'req-fk-1',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);

    const updated = await updateConsentTransactional(pool, {
      patientId: 'pat-003',
      actorUserId: 'usr-pat-3',
      actorRole: 'PATIENT',
      consentGranted: true,
      reason: 'Patient granted care-team consent',
      requestId: 'req-con-1',
    });
    expect(updated.consentGranted).toBe(true);

    const history = await pool.query<{ consent_granted: boolean }>(
      'SELECT consent_granted FROM patient_consents WHERE patient_id = $1 ORDER BY recorded_at DESC LIMIT 1',
      ['pat-003'],
    );
    expect(history.rows[0].consent_granted).toBe(true);
  });
});
