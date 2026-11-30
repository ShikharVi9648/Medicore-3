import crypto from 'node:crypto';
import { Pool } from 'pg';
import { ConflictError, NotFoundError } from '../lib/errors';
import { withTransaction } from './pool';

function isPgError(err: unknown): err is { code: string; constraint?: string } {
  return typeof err === 'object' && err !== null && 'code' in err;
}

export interface BookAppointmentTxInput {
  patientId: string;
  providerId: string;
  departmentId: string;
  scheduledStart: string;
  scheduledEnd: string;
  timezone?: string;
  reason: string;
  actorId: string;
  actorRole: string;
  requestId: string;
  idempotencyKey?: string;
}

/**
 * Books an appointment inside a PostgreSQL transaction backed by:
 * - Idempotency-key deduplication
 * - Row-level / GIST exclusion constraint against concurrent provider overlap (SQLSTATE 23P01)
 * - Atomic audit log insertion
 */
export async function bookAppointmentTransactional(
  pool: Pool,
  input: BookAppointmentTxInput,
): Promise<{
  appointment: {
    id: string;
    patientId: string;
    providerId: string;
    departmentId: string;
    scheduledStart: string;
    scheduledEnd: string;
    status: string;
  };
  replayed: boolean;
}> {
  const scope = 'POST:/api/v1/appointments';
  const requestHash = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        patientId: input.patientId,
        providerId: input.providerId,
        scheduledStart: input.scheduledStart,
        scheduledEnd: input.scheduledEnd,
      }),
    )
    .digest('hex');

  try {
    return await withTransaction(pool, async (client) => {
      if (input.idempotencyKey) {
        const existingKey = await client.query<{
          request_hash: string;
          response_body: {
            appointment: {
              id: string;
              patientId: string;
              providerId: string;
              departmentId: string;
              scheduledStart: string;
              scheduledEnd: string;
              status: string;
            };
          };
        }>(
          `SELECT request_hash, response_body
           FROM idempotency_keys
           WHERE scope = $1 AND idempotency_key = $2
           FOR UPDATE`,
          [scope, input.idempotencyKey],
        );

        if (existingKey.rowCount && existingKey.rowCount > 0) {
          const row = existingKey.rows[0];
          if (row.request_hash !== requestHash) {
            throw new ConflictError(
              'Idempotency key was already used for a different payload',
            );
          }
          return {
            appointment: row.response_body.appointment,
            replayed: true,
          };
        }
      }

      const appointmentId = `apt-${crypto.randomUUID().slice(0, 8)}`;

      const inserted = await client.query<{
        id: string;
        patient_id: string;
        provider_id: string;
        department_id: string;
        scheduled_start: Date;
        scheduled_end: Date;
        status: string;
      }>(
        `INSERT INTO appointments
           (id, patient_id, provider_id, department_id, scheduled_start, scheduled_end, timezone, status, reason)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'SCHEDULED', $8)
         RETURNING id, patient_id, provider_id, department_id, scheduled_start, scheduled_end, status`,
        [
          appointmentId,
          input.patientId,
          input.providerId,
          input.departmentId,
          input.scheduledStart,
          input.scheduledEnd,
          input.timezone ?? 'UTC',
          input.reason,
        ],
      );

      const row = inserted.rows[0];
      const appointment = {
        id: row.id,
        patientId: row.patient_id,
        providerId: row.provider_id,
        departmentId: row.department_id,
        scheduledStart: row.scheduled_start.toISOString(),
        scheduledEnd: row.scheduled_end.toISOString(),
        status: row.status,
      };

      await client.query(
        `INSERT INTO audit_logs
           (id, actor_id, actor_role, action, resource_type, resource_id, outcome, reason, request_id)
         VALUES ($1, $2, $3, 'CREATE_APPOINTMENT', 'Appointment', $4, 'ALLOWED', $5, $6)`,
        [
          `aud-${crypto.randomUUID().slice(0, 8)}`,
          input.actorId,
          input.actorRole,
          appointment.id,
          'Booked appointment inside transactional Postgres boundary',
          input.requestId,
        ],
      );

      if (input.idempotencyKey) {
        await client.query(
          `INSERT INTO idempotency_keys
             (id, scope, idempotency_key, request_hash, response_status, response_body)
           VALUES ($1, $2, $3, $4, 201, $5::jsonb)`,
          [
            `idk-${crypto.randomUUID().slice(0, 8)}`,
            scope,
            input.idempotencyKey,
            requestHash,
            JSON.stringify({ appointment }),
          ],
        );
      }

      return { appointment, replayed: false };
    });
  } catch (err) {
    if (isPgError(err)) {
      if (err.code === '23P01') {
        throw new ConflictError(
          'Provider already has an overlapping active appointment (DB exclusion constraint)',
        );
      }
      if (err.code === '23505') {
        throw new ConflictError('Duplicate unique key violation');
      }
      if (err.code === '23503') {
        throw new NotFoundError('Referenced patient, provider, or department does not exist');
      }
      if (err.code === '23514') {
        throw new ConflictError('Appointment violates time-window check constraint');
      }
    }
    throw err;
  }
}

/**
 * Atomic multi-table clinical closeout: creates an encounter + diagnosis + invoice
 * together so partial failure rolls back all inserts.
 */
export async function recordEncounterWithDiagnosisAndInvoice(
  pool: Pool,
  input: {
    patientId: string;
    providerId: string;
    chiefComplaint: string;
    icdCode: string;
    diagnosisSummary: string;
    invoiceNumber: string;
    serviceCategory: string;
    amountCents: number;
  },
): Promise<{ encounterId: string; diagnosisId: string; invoiceId: string }> {
  return withTransaction(pool, async (client) => {
    const encounterId = `enc-${crypto.randomUUID().slice(0, 8)}`;
    const diagnosisId = `diag-${crypto.randomUUID().slice(0, 8)}`;
    const invoiceId = `inv-${crypto.randomUUID().slice(0, 8)}`;

    await client.query(
      `INSERT INTO encounters (id, patient_id, provider_id, status, chief_complaint)
       VALUES ($1, $2, $3, 'COMPLETED', $4)`,
      [encounterId, input.patientId, input.providerId, input.chiefComplaint],
    );

    await client.query(
      `INSERT INTO diagnoses (id, encounter_id, patient_id, icd_code, summary, recorded_by_provider_id)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        diagnosisId,
        encounterId,
        input.patientId,
        input.icdCode,
        input.diagnosisSummary,
        input.providerId,
      ],
    );

    await client.query(
      `INSERT INTO invoices (id, invoice_number, patient_id, encounter_id, service_category, amount_cents, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'ISSUED')`,
      [
        invoiceId,
        input.invoiceNumber,
        input.patientId,
        encounterId,
        input.serviceCategory,
        input.amountCents,
      ],
    );

    return { encounterId, diagnosisId, invoiceId };
  });
}

export async function updateConsentTransactional(
  pool: Pool,
  input: {
    patientId: string;
    actorUserId: string;
    actorRole: string;
    consentGranted: boolean;
    reason: string;
    requestId: string;
  },
): Promise<{ patientId: string; consentGranted: boolean }> {
  return withTransaction(pool, async (client) => {
    const updated = await client.query<{ id: string; consent_granted_to_care_team: boolean }>(
      `UPDATE patients
       SET consent_granted_to_care_team = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING id, consent_granted_to_care_team`,
      [input.consentGranted, input.patientId],
    );

    if (!updated.rowCount) {
      throw new NotFoundError('Patient record not found');
    }

    await client.query(
      `INSERT INTO patient_consents (id, patient_id, consent_granted, changed_by_user_id, reason)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        `con-${crypto.randomUUID().slice(0, 8)}`,
        input.patientId,
        input.consentGranted,
        input.actorUserId,
        input.reason,
      ],
    );

    await client.query(
      `INSERT INTO audit_logs
         (id, actor_id, actor_role, action, resource_type, resource_id, outcome, reason, request_id)
       VALUES ($1, $2, $3, 'UPDATE_CONSENT', 'PatientConsent', $4, 'ALLOWED', $5, $6)`,
      [
        `aud-${crypto.randomUUID().slice(0, 8)}`,
        input.actorUserId,
        input.actorRole,
        input.patientId,
        input.reason,
        input.requestId,
      ],
    );

    return {
      patientId: updated.rows[0].id,
      consentGranted: updated.rows[0].consent_granted_to_care_team,
    };
  });
}
