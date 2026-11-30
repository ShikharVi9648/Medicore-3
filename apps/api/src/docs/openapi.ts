export const openApiSpec = {
  openapi: '3.1.0',
  info: {
    title: 'MediCore Hospital, Appointment & Patient Care API',
    version: '1.0.0',
    description:
      'Modular healthcare operations REST API for synthetic patient data. Enforces server-side RBAC, care-team relationship + consent checks, concurrency-safe scheduling, and immutable audit logging.',
  },
  servers: [
    { url: 'http://localhost:4000/api/v1', description: 'Local Development API' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
    schemas: {
      ErrorEnvelope: {
        type: 'object',
        required: ['success', 'error', 'meta'],
        properties: {
          success: { type: 'boolean', example: false },
          error: {
            type: 'object',
            required: ['code', 'message'],
            properties: {
              code: {
                type: 'string',
                enum: [
                  'INVALID_JSON',
                  'UNAUTHORIZED',
                  'FORBIDDEN',
                  'NOT_FOUND',
                  'CONFLICT',
                  'VALIDATION_ERROR',
                  'RATE_LIMIT_EXCEEDED',
                  'INTERNAL_SERVER_ERROR',
                ],
              },
              message: { type: 'string' },
              details: {
                type: 'object',
                additionalProperties: { type: 'array', items: { type: 'string' } },
              },
            },
          },
          meta: {
            type: 'object',
            properties: { requestId: { type: 'string', format: 'uuid' } },
          },
        },
      },
    },
    responses: {
      UnauthorizedError: {
        description: 'Missing, expired, or revoked Bearer JWT',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorEnvelope' },
            example: {
              success: false,
              error: { code: 'UNAUTHORIZED', message: 'Invalid or expired session token' },
              meta: { requestId: '9f8e7d6c-1234-4abc-9def-0123456789ab' },
            },
          },
        },
      },
      ForbiddenError: {
        description: 'Role privilege, care relationship, or patient consent denied',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorEnvelope' },
            example: {
              success: false,
              error: {
                code: 'FORBIDDEN',
                message: 'Patient has revoked care-team clinical data consent',
              },
              meta: { requestId: '9f8e7d6c-1234-4abc-9def-0123456789ab' },
            },
          },
        },
      },
      ValidationError: {
        description: 'Schema validation error (422)',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorEnvelope' },
            example: {
              success: false,
              error: {
                code: 'VALIDATION_ERROR',
                message: 'Input validation failed',
                details: { email: ['Valid email is required'] },
              },
              meta: { requestId: '9f8e7d6c-1234-4abc-9def-0123456789ab' },
            },
          },
        },
      },
      ConflictError: {
        description: 'Business rule, overlap, or state transition conflict (409)',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorEnvelope' },
            example: {
              success: false,
              error: {
                code: 'CONFLICT',
                message: 'Selected provider already has an overlapping appointment in this time slot',
              },
              meta: { requestId: '9f8e7d6c-1234-4abc-9def-0123456789ab' },
            },
          },
        },
      },
      NotFoundError: {
        description: 'Target record not found (404)',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorEnvelope' },
          },
        },
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/health': {
      get: { tags: ['Observability'], summary: 'Liveness check', security: [], responses: { '200': { description: 'Healthy' } } },
    },
    '/ready': {
      get: { tags: ['Observability'], summary: 'Readiness check', security: [], responses: { '200': { description: 'Ready' } } },
    },
    '/metrics': {
      get: { tags: ['Observability'], summary: 'API HTTP metrics snapshot', security: [], responses: { '200': { description: 'Metrics' } } },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Authenticate synthetic user and issue access + refresh tokens',
        security: [],
        responses: {
          '200': { description: 'Authenticated' },
          '401': { $ref: '#/components/responses/UnauthorizedError' },
          '422': { $ref: '#/components/responses/ValidationError' },
        },
      },
    },
    '/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Rotate refresh token with replay detection',
        security: [],
        responses: {
          '200': { description: 'Rotated' },
          '401': { $ref: '#/components/responses/UnauthorizedError' },
        },
      },
    },
    '/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Revoke current access token and optional refresh family',
        responses: { '200': { description: 'Logged out' } },
      },
    },
    '/patients': {
      get: {
        tags: ['Patients'],
        summary: 'List role- and consent-scoped synthetic patients (paginated)',
        responses: { '200': { description: 'Paginated patients' }, '403': { $ref: '#/components/responses/ForbiddenError' } },
      },
      post: {
        tags: ['Patients'],
        summary: 'Register new synthetic patient (Receptionist / Admin)',
        responses: {
          '201': { description: 'Registered' },
          '409': { $ref: '#/components/responses/ConflictError' },
          '422': { $ref: '#/components/responses/ValidationError' },
        },
      },
    },
    '/patients/{id}': {
      get: {
        tags: ['Patients'],
        summary: 'Read patient record (IDOR & consent enforced)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: 'Patient details' },
          '403': { $ref: '#/components/responses/ForbiddenError' },
          '404': { $ref: '#/components/responses/NotFoundError' },
        },
      },
    },
    '/patients/{id}/consent': {
      get: {
        tags: ['Consent'],
        summary: 'Read patient care-team consent state',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Consent state' }, '403': { $ref: '#/components/responses/ForbiddenError' } },
      },
      patch: {
        tags: ['Consent'],
        summary: 'Toggle patient care-team consent (Patient self only)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Consent updated' }, '403': { $ref: '#/components/responses/ForbiddenError' } },
      },
    },
    '/providers': {
      get: { tags: ['Providers'], summary: 'List providers', responses: { '200': { description: 'Providers list' } } },
    },
    '/providers/{id}/schedules': {
      get: {
        tags: ['Providers'],
        summary: 'List provider clinic schedules',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Schedules' } },
      },
      post: {
        tags: ['Providers'],
        summary: 'Add non-overlapping provider schedule',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '201': { description: 'Created' }, '409': { $ref: '#/components/responses/ConflictError' } },
      },
    },
    '/providers/{id}/availability': {
      get: {
        tags: ['Providers'],
        summary: 'Compute timezone-aware bookable appointment slots',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'date', in: 'query', schema: { type: 'string', example: '2026-12-01' } },
          { name: 'timezone', in: 'query', schema: { type: 'string', example: 'America/New_York' } },
        ],
        responses: { '200': { description: 'Slots list' }, '422': { $ref: '#/components/responses/ValidationError' } },
      },
    },
    '/appointments': {
      get: { tags: ['Appointments'], summary: 'List role-scoped appointments', responses: { '200': { description: 'Appointments' } } },
      post: {
        tags: ['Appointments'],
        summary: 'Schedule appointment with overlap prevention and Idempotency-Key support',
        responses: {
          '201': { description: 'Created' },
          '409': { $ref: '#/components/responses/ConflictError' },
          '422': { $ref: '#/components/responses/ValidationError' },
        },
      },
    },
    '/appointments/{id}/status': {
      patch: {
        tags: ['Appointments'],
        summary: 'Transition appointment status (cancelling promotes waitlist)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Updated' }, '409': { $ref: '#/components/responses/ConflictError' } },
      },
    },
    '/waitlist': {
      get: { tags: ['Appointments'], summary: 'List waiting list entries', responses: { '200': { description: 'Waitlist' } } },
      post: { tags: ['Appointments'], summary: 'Join provider waiting list', responses: { '201': { description: 'Added' } } },
    },
    '/encounters': {
      get: { tags: ['Encounters'], summary: 'List clinical encounters (patient/assigned clinician with consent)', responses: { '200': { description: 'Encounters' } } },
      post: { tags: ['Encounters'], summary: 'Create clinical encounter', responses: { '201': { description: 'Created' }, '403': { $ref: '#/components/responses/ForbiddenError' } } },
    },
    '/encounters/{id}': {
      get: {
        tags: ['Encounters'],
        summary: 'Read encounter by ID (nurse prescription redaction applied)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Encounter' }, '403': { $ref: '#/components/responses/ForbiddenError' } },
      },
      patch: {
        tags: ['Encounters'],
        summary: 'Update encounter diagnosis, notes, or lifecycle status',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Updated' }, '409': { $ref: '#/components/responses/ConflictError' } },
      },
    },
    '/prescriptions': {
      get: { tags: ['Prescriptions'], summary: 'List prescriptions (Patient self / Doctor)', responses: { '200': { description: 'Prescriptions' } } },
      post: { tags: ['Prescriptions'], summary: 'Author medication prescription (Doctor only)', responses: { '201': { description: 'Created' }, '403': { $ref: '#/components/responses/ForbiddenError' } } },
    },
    '/lab-orders': {
      get: { tags: ['Labs'], summary: 'List lab orders', responses: { '200': { description: 'Lab orders' } } },
      post: { tags: ['Labs'], summary: 'Create lab order (Doctor only)', responses: { '201': { description: 'Created' } } },
    },
    '/lab-orders/{id}/result': {
      patch: {
        tags: ['Labs'],
        summary: 'Submit verified synthetic lab result (Lab Technician only)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Verified' }, '422': { $ref: '#/components/responses/ValidationError' } },
      },
    },
    '/invoices': {
      get: { tags: ['Billing'], summary: 'List patient/billing invoices', responses: { '200': { description: 'Invoices' } } },
      post: { tags: ['Billing'], summary: 'Create synthetic invoice (Billing Officer only)', responses: { '201': { description: 'Created' } } },
    },
    '/invoices/{id}/status': {
      patch: {
        tags: ['Billing'],
        summary: 'Update invoice status (ISSUED/PAID/VOID)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Updated' }, '409': { $ref: '#/components/responses/ConflictError' } },
      },
    },
    '/fhir/export/patient/{id}': {
      get: {
        tags: ['FHIR Interoperability'],
        summary: 'Export consent-checked synthetic FHIR R4 Bundle',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'FHIR Bundle' }, '403': { $ref: '#/components/responses/ForbiddenError' } },
      },
    },
    '/fhir/sync': {
      post: {
        tags: ['FHIR Interoperability'],
        summary: 'Retry-safe idempotent FHIR resource sync to sandbox endpoint',
        responses: { '201': { description: 'Synced' }, '202': { description: 'Moved to dead-letter queue' } },
      },
    },
    '/webhooks/fhir-events': {
      post: {
        tags: ['FHIR Interoperability'],
        summary: 'HMAC-SHA256 signed webhook receiver with delivery deduplication',
        security: [],
        responses: { '200': { description: 'Accepted' }, '401': { $ref: '#/components/responses/UnauthorizedError' } },
      },
    },
    '/notifications/send': {
      post: {
        tags: ['Sandbox Notifications'],
        summary: 'Dispatch retry-safe sandbox Email/SMS notification',
        responses: { '201': { description: 'Sent' }, '202': { description: 'Dead-lettered' } },
      },
    },
    '/audit-logs': {
      get: {
        tags: ['Admin & Audit'],
        summary: 'Query paginated security audit trail (Admin only)',
        responses: { '200': { description: 'Audit logs' }, '403': { $ref: '#/components/responses/ForbiddenError' } },
      },
    },
  },
} as const;
