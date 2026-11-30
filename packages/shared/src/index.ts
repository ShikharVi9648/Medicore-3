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
  reason: z.string().trim().min(3, 'Reason must be at least 3 characters').max(200),
});

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;

export const updateLabResultSchema = z.object({
  resultValue: z.string().trim().min(1, 'Result value is required').max(100),
  unit: z.string().trim().min(1, 'Unit is required').max(30),
  referenceRange: z.string().trim().min(1, 'Reference range is required').max(60),
  abnormalFlag: z.enum(['NORMAL', 'HIGH', 'LOW', 'CRITICAL']),
  technicianNotes: z.string().trim().max(300).optional(),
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
