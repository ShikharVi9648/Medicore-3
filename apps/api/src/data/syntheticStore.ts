import bcrypt from 'bcryptjs';
import {
  AppointmentView,
  AuditLogView,
  ClinicalEncounterView,
  InvoiceView,
  LabOrderView,
  PatientSummary,
  PrescriptionView,
  ProviderScheduleView,
  UserRole,
  WaitlistEntryView,
} from '@medicore/shared';

export interface StoredUser {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  role: UserRole;
  departmentId?: string;
  patientProfileId?: string;
  providerProfileId?: string;
}

export interface DepartmentRecord {
  id: string;
  code: string;
  name: string;
}

export interface ProviderRecord {
  id: string;
  userId: string;
  fullName: string;
  role: 'DOCTOR' | 'NURSE';
  specialty: string;
  departmentId: string;
  departmentName: string;
}

// Pre-computed bcrypt hash for synthetic demo password "MediCore!Demo2026"
// Keeping a deterministic synthetic password hash avoids slow hashing per test reset.
export const SYNTHETIC_DEMO_PASSWORD = 'MediCore!Demo2026';
const DEMO_PASSWORD_HASH = bcrypt.hashSync(SYNTHETIC_DEMO_PASSWORD, 8);

export interface SyntheticDatabase {
  users: StoredUser[];
  departments: DepartmentRecord[];
  providers: ProviderRecord[];
  providerSchedules: ProviderScheduleView[];
  patients: PatientSummary[];
  appointments: AppointmentView[];
  waitlist: WaitlistEntryView[];
  encounters: ClinicalEncounterView[];
  prescriptions: PrescriptionView[];
  labOrders: LabOrderView[];
  invoices: InvoiceView[];
  auditLogs: AuditLogView[];
}

function createInitialData(): SyntheticDatabase {
  return {
    departments: [
      { id: 'dept-cardio', code: 'CARD', name: 'Cardiology' },
      { id: 'dept-genmed', code: 'GMED', name: 'General Medicine' },
    ],
    providers: [
      {
        id: 'prov-001',
        userId: 'usr-doc-1',
        fullName: 'Dr. Elena Vance',
        role: 'DOCTOR',
        specialty: 'Cardiology',
        departmentId: 'dept-cardio',
        departmentName: 'Cardiology',
      },
      {
        id: 'prov-002',
        userId: 'usr-doc-2',
        fullName: 'Dr. Marcus Reed',
        role: 'DOCTOR',
        specialty: 'Internal Medicine',
        departmentId: 'dept-genmed',
        departmentName: 'General Medicine',
      },
      {
        id: 'prov-003',
        userId: 'usr-nurse-1',
        fullName: 'Nurse Hannah Brooks',
        role: 'NURSE',
        specialty: 'Cardiology Care',
        departmentId: 'dept-cardio',
        departmentName: 'Cardiology',
      },
    ],
    providerSchedules: [
      {
        id: 'sch-001',
        providerId: 'prov-001',
        providerName: 'Dr. Elena Vance',
        departmentId: 'dept-cardio',
        dayOfWeek: 'TUESDAY',
        startTime: '09:00',
        endTime: '13:00',
        slotDurationMinutes: 30,
        location: 'Cardiology Wing - Room 204',
        isActive: true,
      },
      {
        id: 'sch-002',
        providerId: 'prov-002',
        providerName: 'Dr. Marcus Reed',
        departmentId: 'dept-genmed',
        dayOfWeek: 'TUESDAY',
        startTime: '10:00',
        endTime: '16:00',
        slotDurationMinutes: 30,
        location: 'General Medicine - Suite 102',
        isActive: true,
      },
    ],
    users: [
      {
        id: 'usr-pat-1',
        email: 'maya.lin@synthetic.medicore.local',
        passwordHash: DEMO_PASSWORD_HASH,
        fullName: 'Maya Lin',
        role: 'PATIENT',
        patientProfileId: 'pat-001',
      },
      {
        id: 'usr-pat-2',
        email: 'carlos.vega@synthetic.medicore.local',
        passwordHash: DEMO_PASSWORD_HASH,
        fullName: 'Carlos Vega',
        role: 'PATIENT',
        patientProfileId: 'pat-002',
      },
      {
        id: 'usr-pat-3',
        email: 'priya.nair@synthetic.medicore.local',
        passwordHash: DEMO_PASSWORD_HASH,
        fullName: 'Priya Nair',
        role: 'PATIENT',
        patientProfileId: 'pat-003',
      },
      {
        id: 'usr-doc-1',
        email: 'elena.vance@synthetic.medicore.local',
        passwordHash: DEMO_PASSWORD_HASH,
        fullName: 'Dr. Elena Vance',
        role: 'DOCTOR',
        departmentId: 'dept-cardio',
        providerProfileId: 'prov-001',
      },
      {
        id: 'usr-doc-2',
        email: 'marcus.reed@synthetic.medicore.local',
        passwordHash: DEMO_PASSWORD_HASH,
        fullName: 'Dr. Marcus Reed',
        role: 'DOCTOR',
        departmentId: 'dept-genmed',
        providerProfileId: 'prov-002',
      },
      {
        id: 'usr-nurse-1',
        email: 'hannah.brooks@synthetic.medicore.local',
        passwordHash: DEMO_PASSWORD_HASH,
        fullName: 'Nurse Hannah Brooks',
        role: 'NURSE',
        departmentId: 'dept-cardio',
        providerProfileId: 'prov-003',
      },
      {
        id: 'usr-rec-1',
        email: 'samira.patel@synthetic.medicore.local',
        passwordHash: DEMO_PASSWORD_HASH,
        fullName: 'Samira Patel',
        role: 'RECEPTIONIST',
      },
      {
        id: 'usr-lab-1',
        email: 'devon.cho@synthetic.medicore.local',
        passwordHash: DEMO_PASSWORD_HASH,
        fullName: 'Devon Cho',
        role: 'LAB_TECHNICIAN',
      },
      {
        id: 'usr-bill-1',
        email: 'jordan.morales@synthetic.medicore.local',
        passwordHash: DEMO_PASSWORD_HASH,
        fullName: 'Jordan Morales',
        role: 'BILLING_OFFICER',
      },
      {
        id: 'usr-admin-1',
        email: 'avery.sterling@synthetic.medicore.local',
        passwordHash: DEMO_PASSWORD_HASH,
        fullName: 'Avery Sterling',
        role: 'ADMIN',
      },
    ],
    patients: [
      {
        id: 'pat-001',
        mrn: 'MRN-SYN-1001',
        fullName: 'Maya Lin',
        dateOfBirth: '1988-04-12',
        phone: '+1-555-0101',
        email: 'maya.lin@synthetic.medicore.local',
        insurancePlan: 'Sandbox Health Silver PPO',
        primaryProviderId: 'prov-001',
        primaryProviderName: 'Dr. Elena Vance',
        consentGrantedToCareTeam: true,
      },
      {
        id: 'pat-002',
        mrn: 'MRN-SYN-1002',
        fullName: 'Carlos Vega',
        dateOfBirth: '1976-09-23',
        phone: '+1-555-0102',
        email: 'carlos.vega@synthetic.medicore.local',
        insurancePlan: 'Sandbox Care Gold HMO',
        primaryProviderId: 'prov-002',
        primaryProviderName: 'Dr. Marcus Reed',
        consentGrantedToCareTeam: true,
      },
      {
        id: 'pat-003',
        mrn: 'MRN-SYN-1003',
        fullName: 'Priya Nair',
        dateOfBirth: '1993-11-05',
        phone: '+1-555-0103',
        email: 'priya.nair@synthetic.medicore.local',
        insurancePlan: 'Sandbox Mutual Basic',
        primaryProviderId: 'prov-001',
        primaryProviderName: 'Dr. Elena Vance',
        consentGrantedToCareTeam: false,
      },
    ],
    appointments: [
      {
        id: 'apt-001',
        patientId: 'pat-001',
        patientName: 'Maya Lin',
        providerId: 'prov-001',
        providerName: 'Dr. Elena Vance',
        departmentId: 'dept-cardio',
        departmentName: 'Cardiology',
        scheduledStart: '2026-12-01T09:00:00.000Z',
        scheduledEnd: '2026-12-01T09:30:00.000Z',
        status: 'CHECKED_IN',
        reason: 'Synthetic cardiology follow-up and blood pressure review',
      },
      {
        id: 'apt-002',
        patientId: 'pat-002',
        patientName: 'Carlos Vega',
        providerId: 'prov-002',
        providerName: 'Dr. Marcus Reed',
        departmentId: 'dept-genmed',
        departmentName: 'General Medicine',
        scheduledStart: '2026-12-01T10:00:00.000Z',
        scheduledEnd: '2026-12-01T10:30:00.000Z',
        status: 'SCHEDULED',
        reason: 'Synthetic annual wellness screening',
      },
      {
        id: 'apt-003',
        patientId: 'pat-003',
        patientName: 'Priya Nair',
        providerId: 'prov-001',
        providerName: 'Dr. Elena Vance',
        departmentId: 'dept-cardio',
        departmentName: 'Cardiology',
        scheduledStart: '2026-12-01T11:00:00.000Z',
        scheduledEnd: '2026-12-01T11:30:00.000Z',
        status: 'SCHEDULED',
        reason: 'Synthetic outpatient consultation',
      },
    ],
    waitlist: [],
    encounters: [
      {
        id: 'enc-001',
        patientId: 'pat-001',
        patientName: 'Maya Lin',
        providerId: 'prov-001',
        providerName: 'Dr. Elena Vance',
        encounterDate: '2026-11-20T14:00:00.000Z',
        status: 'COMPLETED',
        chiefComplaint: 'Mild seasonal palpitations (synthetic case)',
        diagnosisCode: 'SYN-I49.9',
        diagnosisSummary: 'Benign synthetic palpitation observation',
        clinicalNotes:
          'Patient stable on synthetic lifestyle guidance; follow-up ECG normal.',
        prescriptions: [
          {
            id: 'rx-001',
            medication: 'Synthetic-Mag 200mg',
            dosage: '200 mg',
            frequency: 'Once daily with meal',
            status: 'ACTIVE',
          },
        ],
      },
      {
        id: 'enc-002',
        patientId: 'pat-002',
        patientName: 'Carlos Vega',
        providerId: 'prov-002',
        providerName: 'Dr. Marcus Reed',
        encounterDate: '2026-11-22T15:30:00.000Z',
        status: 'COMPLETED',
        chiefComplaint: 'Routine metabolic panel check (synthetic case)',
        diagnosisCode: 'SYN-Z00.0',
        diagnosisSummary: 'General synthetic adult medical examination',
        clinicalNotes:
          'Vitals within synthetic baseline; ordered fasting lipid panel.',
        prescriptions: [
          {
            id: 'rx-002',
            medication: 'Synthetic-Stat 10mg',
            dosage: '10 mg',
            frequency: 'Every evening',
            status: 'ACTIVE',
          },
        ],
      },
      {
        id: 'enc-003',
        patientId: 'pat-003',
        patientName: 'Priya Nair',
        providerId: 'prov-001',
        providerName: 'Dr. Elena Vance',
        encounterDate: '2026-11-25T11:00:00.000Z',
        status: 'COMPLETED',
        chiefComplaint: 'Restricted record (consent revoked by synthetic patient)',
        diagnosisCode: 'SYN-R51',
        diagnosisSummary: 'Confidential synthetic tension headache note',
        clinicalNotes:
          'Sensitive synthetic clinical note hidden when patient care-team consent is disabled.',
        prescriptions: [],
      },
    ],
    prescriptions: [
      {
        id: 'rx-001',
        patientId: 'pat-001',
        patientName: 'Maya Lin',
        encounterId: 'enc-001',
        prescribedByProviderId: 'prov-001',
        prescribedByProviderName: 'Dr. Elena Vance',
        medication: 'Synthetic-Mag 200mg',
        dosage: '200 mg',
        frequency: 'Once daily with meal',
        status: 'ACTIVE',
        prescribedAt: '2026-11-20T14:15:00.000Z',
      },
      {
        id: 'rx-002',
        patientId: 'pat-002',
        patientName: 'Carlos Vega',
        encounterId: 'enc-002',
        prescribedByProviderId: 'prov-002',
        prescribedByProviderName: 'Dr. Marcus Reed',
        medication: 'Synthetic-Stat 10mg',
        dosage: '10 mg',
        frequency: 'Every evening',
        status: 'ACTIVE',
        prescribedAt: '2026-11-22T15:45:00.000Z',
      },
    ],
    labOrders: [
      {
        id: 'lab-001',
        patientId: 'pat-001',
        patientName: 'Maya Lin',
        orderedByProviderId: 'prov-001',
        orderedByProviderName: 'Dr. Elena Vance',
        testCode: 'CBC-SYN',
        testName: 'Complete Blood Count (Synthetic)',
        priority: 'ROUTINE',
        status: 'COMPLETED',
        orderedAt: '2026-11-20T14:20:00.000Z',
        result: {
          value: '13.8',
          unit: 'g/dL',
          referenceRange: '12.0 - 15.5 g/dL',
          abnormalFlag: 'NORMAL',
          verifiedAt: '2026-11-20T16:10:00.000Z',
          technicianNotes: 'Synthetic sample verified on analyzer #2',
        },
      },
      {
        id: 'lab-002',
        patientId: 'pat-002',
        patientName: 'Carlos Vega',
        orderedByProviderId: 'prov-002',
        orderedByProviderName: 'Dr. Marcus Reed',
        testCode: 'LIPID-SYN',
        testName: 'Fasting Lipid Panel (Synthetic)',
        priority: 'URGENT',
        status: 'ORDERED',
        orderedAt: '2026-11-29T09:00:00.000Z',
      },
      {
        id: 'lab-003',
        patientId: 'pat-003',
        patientName: 'Priya Nair',
        orderedByProviderId: 'prov-001',
        orderedByProviderName: 'Dr. Elena Vance',
        testCode: 'TSH-SYN',
        testName: 'Thyroid Stimulating Hormone (Synthetic)',
        priority: 'ROUTINE',
        status: 'IN_PROGRESS',
        orderedAt: '2026-11-29T10:15:00.000Z',
      },
    ],
    invoices: [
      {
        id: 'inv-001',
        invoiceNumber: 'INV-SYN-2026-001',
        patientId: 'pat-001',
        patientName: 'Maya Lin',
        encounterId: 'enc-001',
        serviceCategory: 'Outpatient Cardiology Visit',
        amountCents: 18500,
        currency: 'USD',
        status: 'ISSUED',
        issuedAt: '2026-11-21T08:00:00.000Z',
      },
      {
        id: 'inv-002',
        invoiceNumber: 'INV-SYN-2026-002',
        patientId: 'pat-002',
        patientName: 'Carlos Vega',
        encounterId: 'enc-002',
        serviceCategory: 'General Wellness & Lab Panel',
        amountCents: 24000,
        currency: 'USD',
        status: 'PAID',
        issuedAt: '2026-11-23T08:00:00.000Z',
        paidAt: '2026-11-24T12:30:00.000Z',
      },
    ],
    auditLogs: [
      {
        id: 'aud-001',
        timestamp: '2026-11-29T08:00:00.000Z',
        actorId: 'usr-doc-1',
        actorRole: 'DOCTOR',
        action: 'READ_ENCOUNTER',
        resourceType: 'ClinicalEncounter',
        resourceId: 'enc-001',
        outcome: 'ALLOWED',
        reason: 'Assigned primary provider with active patient consent',
        requestId: 'seed-req-001',
      },
    ],
  };
}

export const db: SyntheticDatabase = createInitialData();

export function resetSyntheticStore(): void {
  const fresh = createInitialData();
  db.departments = fresh.departments;
  db.providers = fresh.providers;
  db.providerSchedules = fresh.providerSchedules;
  db.users = fresh.users;
  db.patients = fresh.patients;
  db.appointments = fresh.appointments;
  db.waitlist = fresh.waitlist;
  db.encounters = fresh.encounters;
  db.prescriptions = fresh.prescriptions;
  db.labOrders = fresh.labOrders;
  db.invoices = fresh.invoices;
  db.auditLogs = fresh.auditLogs;
}
