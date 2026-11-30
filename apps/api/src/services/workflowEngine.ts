import crypto from 'node:crypto';
import {
  AppointmentView,
  AuthenticatedUser,
  DayOfWeek,
  WaitlistEntryView,
} from '@medicore/shared';
import { db } from '../data/syntheticStore';
import { ConflictError, ValidationError } from '../lib/errors';
import { recordAuditEvent } from './authorizationService';

const APPOINTMENT_TRANSITIONS: Record<
  AppointmentView['status'],
  readonly AppointmentView['status'][]
> = {
  SCHEDULED: ['CHECKED_IN', 'CANCELLED'],
  CHECKED_IN: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

const ENCOUNTER_TRANSITIONS: Record<'IN_PROGRESS' | 'COMPLETED', readonly string[]> = {
  IN_PROGRESS: ['COMPLETED'],
  COMPLETED: [],
};

const PRESCRIPTION_TRANSITIONS: Record<
  'ACTIVE' | 'COMPLETED' | 'CANCELLED',
  readonly ('ACTIVE' | 'COMPLETED' | 'CANCELLED')[]
> = {
  ACTIVE: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

const LAB_ORDER_TRANSITIONS: Record<
  'ORDERED' | 'IN_PROGRESS' | 'COMPLETED',
  readonly ('IN_PROGRESS' | 'COMPLETED' | 'CANCELLED')[]
> = {
  ORDERED: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
};

const idempotencyCache = new Map<
  string,
  { requestHash: string; appointment: AppointmentView }
>();

export function clearWorkflowIdempotencyCache(): void {
  idempotencyCache.clear();
}

export function assertValidTimezone(timezone: string): void {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
  } catch {
    throw new ValidationError('Invalid IANA time zone', {
      timezone: [`Unsupported time zone: ${timezone}`],
    });
  }
}

export function getZonedDayAndMinutes(
  isoUtc: string,
  timezone: string,
): { dayOfWeek: DayOfWeek; minutesFromMidnight: number; localDate: string } {
  assertValidTimezone(timezone);
  const date = new Date(isoUtc);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'long',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }

  const weekday = map.weekday.toUpperCase() as DayOfWeek;
  const hour = Number(map.hour === '24' ? '0' : map.hour);
  const minute = Number(map.minute);
  const localDate = `${map.year}-${map.month}-${map.day}`;

  return {
    dayOfWeek: weekday,
    minutesFromMidnight: hour * 60 + minute,
    localDate,
  };
}

function hhmmToMinutes(value: string): number {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

export function isWithinProviderSchedule(
  providerId: string,
  scheduledStartIso: string,
  scheduledEndIso: string,
  timezone: string,
): boolean {
  const startLocal = getZonedDayAndMinutes(scheduledStartIso, timezone);
  const endLocal = getZonedDayAndMinutes(scheduledEndIso, timezone);

  if (startLocal.localDate !== endLocal.localDate) {
    return false;
  }

  const schedules = db.providerSchedules.filter(
    (s) => s.providerId === providerId && s.isActive && s.dayOfWeek === startLocal.dayOfWeek,
  );

  return schedules.some((s) => {
    const winStart = hhmmToMinutes(s.startTime);
    const winEnd = hhmmToMinutes(s.endTime);
    return (
      startLocal.minutesFromMidnight >= winStart &&
      endLocal.minutesFromMidnight <= winEnd
    );
  });
}

export function getBookableSlotsForDate(
  providerId: string,
  dateStr: string,
  timezone: string,
): Array<{ startUtc: string; endUtc: string; location: string; available: boolean }> {
  assertValidTimezone(timezone);
  const probeUtc = `${dateStr}T12:00:00.000Z`;
  const { dayOfWeek } = getZonedDayAndMinutes(probeUtc, timezone);

  const schedules = db.providerSchedules.filter(
    (s) => s.providerId === providerId && s.isActive && s.dayOfWeek === dayOfWeek,
  );

  const slots: Array<{
    startUtc: string;
    endUtc: string;
    location: string;
    available: boolean;
  }> = [];

  for (const sch of schedules) {
    const startMins = hhmmToMinutes(sch.startTime);
    const endMins = hhmmToMinutes(sch.endTime);

    for (
      let cursor = startMins;
      cursor + sch.slotDurationMinutes <= endMins;
      cursor += sch.slotDurationMinutes
    ) {
      const sh = String(Math.floor(cursor / 60)).padStart(2, '0');
      const sm = String(cursor % 60).padStart(2, '0');
      const eh = String(Math.floor((cursor + sch.slotDurationMinutes) / 60)).padStart(2, '0');
      const em = String((cursor + sch.slotDurationMinutes) % 60).padStart(2, '0');

      const startUtc = `${dateStr}T${sh}:${sm}:00.000Z`;
      const endUtc = `${dateStr}T${eh}:${em}:00.000Z`;
      const sMs = Date.parse(startUtc);
      const eMs = Date.parse(endUtc);

      const busy = db.appointments.some((a) => {
        if (a.providerId !== providerId || a.status === 'CANCELLED') return false;
        return sMs < Date.parse(a.scheduledEnd) && eMs > Date.parse(a.scheduledStart);
      });

      slots.push({
        startUtc,
        endUtc,
        location: sch.location,
        available: !busy,
      });
    }
  }

  return slots;
}

export function assertAppointmentTransition(
  current: AppointmentView['status'],
  next: AppointmentView['status'],
): void {
  if (current === next) return;
  if (!APPOINTMENT_TRANSITIONS[current].includes(next)) {
    throw new ConflictError(
      `Invalid appointment transition from ${current} to ${next}`,
    );
  }
}

export function assertEncounterTransition(
  current: 'IN_PROGRESS' | 'COMPLETED',
  next: 'IN_PROGRESS' | 'COMPLETED',
): void {
  if (current === next) return;
  if (!ENCOUNTER_TRANSITIONS[current].includes(next)) {
    throw new ConflictError(
      `Invalid encounter transition from ${current} to ${next}`,
    );
  }
}

export function assertPrescriptionTransition(
  current: 'ACTIVE' | 'COMPLETED' | 'CANCELLED',
  next: 'ACTIVE' | 'COMPLETED' | 'CANCELLED',
): void {
  if (current === next) return;
  if (!PRESCRIPTION_TRANSITIONS[current].includes(next)) {
    throw new ConflictError(
      `Invalid prescription transition from ${current} to ${next}`,
    );
  }
}

export function assertLabOrderTransition(
  current: 'ORDERED' | 'IN_PROGRESS' | 'COMPLETED',
  next: 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED',
): void {
  if (!LAB_ORDER_TRANSITIONS[current].includes(next)) {
    throw new ConflictError(
      `Invalid lab order transition from ${current} to ${next}`,
    );
  }
}

export function checkOrStoreAppointmentIdempotency(
  key: string | undefined,
  payload: unknown,
): { cached?: AppointmentView; store: (apt: AppointmentView) => void } {
  if (!key) {
    return { store: () => undefined };
  }

  const hash = crypto
    .createHash('sha256')
    .update(JSON.stringify(payload))
    .digest('hex');

  const existing = idempotencyCache.get(key);
  if (existing) {
    if (existing.requestHash !== hash) {
      throw new ConflictError(
        'Idempotency-Key was already used for a different booking payload',
      );
    }
    return {
      cached: existing.appointment,
      store: () => undefined,
    };
  }

  return {
    store: (appointment: AppointmentView) => {
      idempotencyCache.set(key, { requestHash: hash, appointment });
    },
  };
}

/**
 * Promotes the highest-priority WAITING entry for the cancelled appointment's provider.
 */
export function promoteWaitlistOnCancellation(
  cancelled: AppointmentView,
  actor: AuthenticatedUser,
  requestId: string,
): { promotedWaitlist?: WaitlistEntryView; newAppointment?: AppointmentView } {
  const slotDate = cancelled.scheduledStart.slice(0, 10);

  const candidates = db.waitlist
    .filter(
      (w) =>
        w.status === 'WAITING' &&
        w.providerId === cancelled.providerId &&
        w.preferredDate === slotDate,
    )
    .sort((a, b) => {
      if (a.priority !== b.priority) {
        return a.priority === 'URGENT' ? -1 : 1;
      }
      return a.createdAt.localeCompare(b.createdAt);
    });

  const nextEntry = candidates[0];
  if (!nextEntry) {
    return {};
  }

  const patient = db.patients.find((p) => p.id === nextEntry.patientId);
  const provider = db.providers.find((p) => p.id === nextEntry.providerId);
  const department = db.departments.find((d) => d.id === nextEntry.departmentId);
  if (!patient || !provider || !department) {
    return {};
  }

  const promotedApt: AppointmentView = {
    id: `apt-${crypto.randomUUID().slice(0, 8)}`,
    patientId: patient.id,
    patientName: patient.fullName,
    providerId: provider.id,
    providerName: provider.fullName,
    departmentId: department.id,
    departmentName: department.name,
    scheduledStart: cancelled.scheduledStart,
    scheduledEnd: cancelled.scheduledEnd,
    status: 'SCHEDULED',
    reason: `[Waitlist Promoted] ${nextEntry.reason}`,
  };

  db.appointments.push(promotedApt);
  nextEntry.status = 'PROMOTED';
  nextEntry.promotedAppointmentId = promotedApt.id;

  recordAuditEvent({
    actor,
    action: 'PROMOTE_WAITLIST_ON_CANCELLATION',
    resourceType: 'WaitlistEntry',
    resourceId: nextEntry.id,
    outcome: 'ALLOWED',
    reason: `Promoted ${nextEntry.priority} waitlist entry into freed slot ${promotedApt.id}`,
    requestId,
  });

  return { promotedWaitlist: nextEntry, newAppointment: promotedApt };
}
