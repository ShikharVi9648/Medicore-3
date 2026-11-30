import { z } from 'zod';

export const ROLES = [
  'PATIENT',
  'DOCTOR',
  'NURSE',
  'RECEPTIONIST',
  'LAB_TECHNICIAN',
  'BILLING_OFFICER',
  'ADMIN',
] as const;

export type UserRole = (typeof ROLES)[number];

export type PortalExperience =
  | 'patient'
  | 'clinician'
  | 'receptionist'
  | 'lab'
  | 'billing'
  | 'admin';

export const ROLE_TO_PORTAL: Record<UserRole, PortalExperience> = {
  PATIENT: 'patient',
  DOCTOR: 'clinician',
  NURSE: 'clinician',
  RECEPTIONIST: 'receptionist',
  LAB_TECHNICIAN: 'lab',
  BILLING_OFFICER: 'billing',
  ADMIN: 'admin',
};

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const createAppointmentSchema = z.object({
  patientId: z.string().trim().min(1, 'Patient is required'),
  providerId: z.string().trim().min(1, 'Provider is required'),
  departmentId: z.string().trim().min(1, 'Department is required'),
  scheduledStart: z.string().datetime('Valid ISO datetime is required'),
  scheduledEnd: z.string().datetime('Valid ISO datetime is required'),
  timezone: z.string().trim().min(1).max(64).default('UTC'),
  enforceScheduleWindow: z.boolean().optional(),
  reason: z.string().trim().min(3, 'Reason must be at least 3 characters').max(200),
});

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;

export const updateLabResultSchema = z.object({
  resultValue: z.string().trim().min(1, 'Result value is required').max(100),
  unit: z.string().trim().min(1, 'Unit is required').max(30),
  referenceRange: z.string().trim().min(1, 'Reference range is required').max(60),
  abnormalFlag: z.enum(['NORMAL', 'HIGH', 'LOW', 'CRITICAL']),
  technicianNotes: z.string().trim().max(300).optional(),
  expectedPatientId: z.string().trim().min(1).optional(),
  expectedTestCode: z.string().trim().min(1).optional(),
});

export type UpdateLabResultInput = z.infer<typeof updateLabResultSchema>;

export const updateInvoiceStatusSchema = z.object({
  status: z.enum(['ISSUED', 'PAID', 'VOID']),
  paymentMethod: z.enum(['CARD', 'INSURANCE_SANDBOX', 'BANK_TRANSFER']).optional(),
});

export type UpdateInvoiceStatusInput = z.infer<typeof updateInvoiceStatusSchema>;

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  portal: PortalExperience;
  departmentId?: string;
  patientProfileId?: string;
  providerProfileId?: string;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: {
    requestId: string;
    page?: number;
    pageSize?: number;
    total?: number;
    totalPages?: number;
  };
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Record<string, string[]>;
  };
  meta: {
    requestId: string;
  };
}

export interface PatientSummary {
  id: string;
  mrn: string;
  fullName: string;
  dateOfBirth: string;
  phone: string;
  email: string;
  insurancePlan: string;
  primaryProviderId: string;
  primaryProviderName: string;
  consentGrantedToCareTeam: boolean;
}

export interface ClinicalEncounterView {
  id: string;
  patientId: string;
  patientName: string;
  providerId: string;
  providerName: string;
  encounterDate: string;
  status: 'IN_PROGRESS' | 'COMPLETED';
  chiefComplaint: string;
  diagnosisCode?: string;
  diagnosisSummary?: string;
  clinicalNotes?: string;
  prescriptions?: Array<{
    id: string;
    medication: string;
    dosage: string;
    frequency: string;
    status: 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
  }>;
}

export interface AppointmentView {
  id: string;
  patientId: string;
  patientName: string;
  providerId: string;
  providerName: string;
  departmentId: string;
  departmentName: string;
  scheduledStart: string;
  scheduledEnd: string;
  status: 'SCHEDULED' | 'CHECKED_IN' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  reason: string;
}

export interface LabOrderView {
  id: string;
  patientId: string;
  patientName: string;
  orderedByProviderId: string;
  orderedByProviderName: string;
  testCode: string;
  testName: string;
  priority: 'ROUTINE' | 'URGENT';
  status: 'ORDERED' | 'IN_PROGRESS' | 'COMPLETED';
  orderedAt: string;
  result?: {
    value: string;
    unit: string;
    referenceRange: string;
    abnormalFlag: 'NORMAL' | 'HIGH' | 'LOW' | 'CRITICAL';
    verifiedAt: string;
    technicianNotes?: string;
  };
}

export interface InvoiceView {
  id: string;
  invoiceNumber: string;
  patientId: string;
  patientName: string;
  encounterId: string;
  serviceCategory: string;
  amountCents: number;
  currency: 'USD';
  status: 'DRAFT' | 'ISSUED' | 'PAID' | 'VOID';
  issuedAt: string;
  paidAt?: string;
}

export interface AuditLogView {
  id: string;
  timestamp: string;
  actorId: string;
  actorRole: UserRole;
  action: string;
  resourceType: string;
  resourceId: string;
  outcome: 'ALLOWED' | 'DENIED';
  reason?: string;
  requestId: string;
}

// =============================================================================
// Assessment 02 — Extended Hospital API Schemas & Domain Contracts
// =============================================================================

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const registerPatientSchema = z.object({
  mrn: z
    .string()
    .trim()
    .regex(/^MRN-SYN-\d{4,8}$/, 'MRN must follow synthetic format MRN-SYN-XXXX')
    .optional(),
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date of birth must be YYYY-MM-DD'),
  phone: z.string().trim().min(7, 'Valid phone number is required').max(30),
  email: z.string().trim().email('Valid email address is required'),
  insurancePlan: z.string().trim().min(2, 'Insurance plan is required').max(120),
  primaryProviderId: z.string().trim().min(1, 'Primary provider is required'),
  consentGrantedToCareTeam: z.boolean().default(true),
});

export type RegisterPatientInput = z.infer<typeof registerPatientSchema>;

export const updatePatientSchema = z.object({
  phone: z.string().trim().min(7).max(30).optional(),
  email: z.string().trim().email().optional(),
  insurancePlan: z.string().trim().min(2).max(120).optional(),
});

export type UpdatePatientInput = z.infer<typeof updatePatientSchema>;

export const DAY_OF_WEEK = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
] as const;

export type DayOfWeek = (typeof DAY_OF_WEEK)[number];

const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const createProviderScheduleSchema = z.object({
  dayOfWeek: z.enum(DAY_OF_WEEK),
  startTime: z.string().regex(hhmmRegex, 'startTime must be HH:MM (24-hour)'),
  endTime: z.string().regex(hhmmRegex, 'endTime must be HH:MM (24-hour)'),
  slotDurationMinutes: z.coerce.number().int().min(10).max(120).default(30),
  location: z.string().trim().min(2).max(100),
});

export type CreateProviderScheduleInput = z.infer<typeof createProviderScheduleSchema>;

export const updateProviderScheduleSchema = z.object({
  isActive: z.boolean().optional(),
  location: z.string().trim().min(2).max(100).optional(),
});

export interface ProviderScheduleView {
  id: string;
  providerId: string;
  providerName: string;
  departmentId: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
  slotDurationMinutes: number;
  location: string;
  isActive: boolean;
}

export const createEncounterSchema = z.object({
  patientId: z.string().trim().min(1, 'Patient ID is required'),
  appointmentId: z.string().trim().min(1).optional(),
  chiefComplaint: z.string().trim().min(3).max(300),
  diagnosisCode: z.string().trim().min(2).max(30).optional(),
  diagnosisSummary: z.string().trim().min(3).max(300).optional(),
  clinicalNotes: z.string().trim().min(3).max(2000).optional(),
});

export type CreateEncounterInput = z.infer<typeof createEncounterSchema>;

export const updateEncounterSchema = z.object({
  status: z.enum(['IN_PROGRESS', 'COMPLETED']).optional(),
  diagnosisCode: z.string().trim().min(2).max(30).optional(),
  diagnosisSummary: z.string().trim().min(3).max(300).optional(),
  clinicalNotes: z.string().trim().min(3).max(2000).optional(),
});

export type UpdateEncounterInput = z.infer<typeof updateEncounterSchema>;

export const createPrescriptionSchema = z.object({
  patientId: z.string().trim().min(1, 'Patient ID is required'),
  encounterId: z.string().trim().min(1, 'Encounter ID is required'),
  medication: z.string().trim().min(2).max(120),
  dosage: z.string().trim().min(1).max(60),
  frequency: z.string().trim().min(2).max(120),
});

export type CreatePrescriptionInput = z.infer<typeof createPrescriptionSchema>;

export const updatePrescriptionStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'COMPLETED', 'CANCELLED']),
});

export interface PrescriptionView {
  id: string;
  patientId: string;
  patientName: string;
  encounterId: string;
  prescribedByProviderId: string;
  prescribedByProviderName: string;
  medication: string;
  dosage: string;
  frequency: string;
  status: 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
  prescribedAt: string;
}

export const createLabOrderSchema = z.object({
  patientId: z.string().trim().min(1, 'Patient ID is required'),
  testCode: z.string().trim().min(2).max(30),
  testName: z.string().trim().min(3).max(150),
  priority: z.enum(['ROUTINE', 'URGENT']).default('ROUTINE'),
});

export type CreateLabOrderInput = z.infer<typeof createLabOrderSchema>;

export const updateLabOrderStatusSchema = z.object({
  status: z.enum(['IN_PROGRESS', 'CANCELLED']),
});

export const createInvoiceSchema = z.object({
  patientId: z.string().trim().min(1, 'Patient ID is required'),
  encounterId: z.string().trim().min(1, 'Encounter ID is required'),
  serviceCategory: z.string().trim().min(3).max(150),
  amountCents: z.coerce.number().int().positive('Amount must be greater than zero'),
  status: z.enum(['DRAFT', 'ISSUED']).default('ISSUED'),
});

export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;

// =============================================================================
// Assessment 07 — Appointment & Care Workflow Engine Contracts
// =============================================================================

export const createWaitlistEntrySchema = z.object({
  patientId: z.string().trim().min(1, 'Patient ID is required'),
  providerId: z.string().trim().min(1, 'Provider ID is required'),
  departmentId: z.string().trim().min(1, 'Department ID is required'),
  preferredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'preferredDate must be YYYY-MM-DD'),
  priority: z.enum(['ROUTINE', 'URGENT']).default('ROUTINE'),
  reason: z.string().trim().min(3).max(200),
});

export type CreateWaitlistEntryInput = z.infer<typeof createWaitlistEntrySchema>;

export interface WaitlistEntryView {
  id: string;
  patientId: string;
  patientName: string;
  providerId: string;
  providerName: string;
  departmentId: string;
  preferredDate: string;
  priority: 'ROUTINE' | 'URGENT';
  reason: string;
  status: 'WAITING' | 'PROMOTED' | 'CANCELLED';
  promotedAppointmentId?: string;
  createdAt: string;
}
