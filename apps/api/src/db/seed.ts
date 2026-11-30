import { Pool } from 'pg';
import { db as syntheticSeed } from '../data/syntheticStore';
import { createDbPool, withTransaction } from './pool';

export async function seedDatabase(pool: Pool): Promise<void> {
  await withTransaction(pool, async (client) => {
    for (const dept of syntheticSeed.departments) {
      await client.query(
        `INSERT INTO departments (id, code, name)
         VALUES ($1, $2, $3)
         ON CONFLICT (id) DO NOTHING`,
        [dept.id, dept.code, dept.name],
      );
    }

    for (const u of syntheticSeed.users) {
      await client.query(
        `INSERT INTO users (id, email, password_hash, full_name, role, department_id)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO NOTHING`,
        [u.id, u.email, u.passwordHash, u.fullName, u.role, u.departmentId ?? null],
      );
    }

    for (const prov of syntheticSeed.providers) {
      await client.query(
        `INSERT INTO providers (id, user_id, department_id, full_name, role, specialty)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO NOTHING`,
        [
          prov.id,
          prov.userId,
          prov.departmentId,
          prov.fullName,
          prov.role,
          prov.specialty,
        ],
      );
    }

    for (const sch of syntheticSeed.providerSchedules) {
      await client.query(
        `INSERT INTO provider_schedules
           (id, provider_id, department_id, day_of_week, start_time, end_time, slot_duration_minutes, location, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO NOTHING`,
        [
          sch.id,
          sch.providerId,
          sch.departmentId,
          sch.dayOfWeek,
          sch.startTime,
          sch.endTime,
          sch.slotDurationMinutes,
          sch.location,
          sch.isActive,
        ],
      );
    }

    for (const pat of syntheticSeed.patients) {
      const user = syntheticSeed.users.find((u) => u.patientProfileId === pat.id);
      await client.query(
        `INSERT INTO patients
           (id, user_id, mrn, full_name, date_of_birth, phone, email, insurance_plan, primary_provider_id, consent_granted_to_care_team)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO NOTHING`,
        [
          pat.id,
          user?.id ?? null,
          pat.mrn,
          pat.fullName,
          pat.dateOfBirth,
          pat.phone,
          pat.email,
          pat.insurancePlan,
          pat.primaryProviderId,
          pat.consentGrantedToCareTeam,
        ],
      );

      if (user) {
        await client.query(
          `INSERT INTO patient_consents (id, patient_id, consent_granted, changed_by_user_id, reason)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (id) DO NOTHING`,
          [
            `con-seed-${pat.id}`,
            pat.id,
            pat.consentGrantedToCareTeam,
            user.id,
            'Initial synthetic seed consent preference',
          ],
        );
      }
    }

    for (const apt of syntheticSeed.appointments) {
      await client.query(
        `INSERT INTO appointments
           (id, patient_id, provider_id, department_id, scheduled_start, scheduled_end, status, reason)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO NOTHING`,
        [
          apt.id,
          apt.patientId,
          apt.providerId,
          apt.departmentId,
          apt.scheduledStart,
          apt.scheduledEnd,
          apt.status,
          apt.reason,
        ],
      );
    }

    for (const enc of syntheticSeed.encounters) {
      await client.query(
        `INSERT INTO encounters
           (id, patient_id, provider_id, encounter_date, status, chief_complaint, clinical_notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [
          enc.id,
          enc.patientId,
          enc.providerId,
          enc.encounterDate,
          enc.status,
          enc.chiefComplaint,
          enc.clinicalNotes ?? null,
        ],
      );

      if (enc.diagnosisCode && enc.diagnosisSummary) {
        await client.query(
          `INSERT INTO diagnoses
             (id, encounter_id, patient_id, icd_code, summary, recorded_by_provider_id)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (id) DO NOTHING`,
          [
            `diag-seed-${enc.id}`,
            enc.id,
            enc.patientId,
            enc.diagnosisCode,
            enc.diagnosisSummary,
            enc.providerId,
          ],
        );
      }
    }

    for (const rx of syntheticSeed.prescriptions) {
      await client.query(
        `INSERT INTO medication_orders
           (id, encounter_id, patient_id, prescribed_by_provider_id, medication, dosage, frequency, status, prescribed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO NOTHING`,
        [
          rx.id,
          rx.encounterId,
          rx.patientId,
          rx.prescribedByProviderId,
          rx.medication,
          rx.dosage,
          rx.frequency,
          rx.status,
          rx.prescribedAt,
        ],
      );
    }

    for (const lab of syntheticSeed.labOrders) {
      await client.query(
        `INSERT INTO lab_orders
           (id, patient_id, ordered_by_provider_id, test_code, test_name, priority, status, ordered_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO NOTHING`,
        [
          lab.id,
          lab.patientId,
          lab.orderedByProviderId,
          lab.testCode,
          lab.testName,
          lab.priority,
          lab.status,
          lab.orderedAt,
        ],
      );

      if (lab.result) {
        await client.query(
          `INSERT INTO lab_results
             (id, lab_order_id, result_value, unit, reference_range, abnormal_flag, technician_user_id, technician_notes, verified_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (id) DO NOTHING`,
          [
            `res-seed-${lab.id}`,
            lab.id,
            lab.result.value,
            lab.result.unit,
            lab.result.referenceRange,
            lab.result.abnormalFlag,
            'usr-lab-1',
            lab.result.technicianNotes ?? null,
            lab.result.verifiedAt,
          ],
        );
      }
    }

    for (const inv of syntheticSeed.invoices) {
      await client.query(
        `INSERT INTO invoices
           (id, invoice_number, patient_id, encounter_id, service_category, amount_cents, currency, status, issued_at, paid_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO NOTHING`,
        [
          inv.id,
          inv.invoiceNumber,
          inv.patientId,
          inv.encounterId,
          inv.serviceCategory,
          inv.amountCents,
          inv.currency,
          inv.status,
          inv.issuedAt,
          inv.paidAt ?? null,
        ],
      );
    }

    for (const aud of syntheticSeed.auditLogs) {
      await client.query(
        `INSERT INTO audit_logs
           (id, actor_id, actor_role, action, resource_type, resource_id, outcome, reason, request_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO NOTHING`,
        [
          aud.id,
          aud.actorId,
          aud.actorRole,
          aud.action,
          aud.resourceType,
          aud.resourceId,
          aud.outcome,
          aud.reason ?? null,
          aud.requestId,
          aud.timestamp,
        ],
      );
    }
  });
}

if (require.main === module) {
  const pool = createDbPool();
  seedDatabase(pool)
    .then(() => {
      console.info(JSON.stringify({ level: 'info', action: 'db_seed', status: 'ok' }));
      return pool.end();
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await pool.end();
      process.exit(1);
    });
}
