# MediCore System Architecture & Data-Flow Diagrams

## 1. Container & Service Architecture

```mermaid
flowchart LR
    Browser["Browser (6 Role Portals)"] -->|HTTPS 443| Proxy["Reverse Proxy (Caddy / Nginx TLS 1.3)"]
    Proxy -->|"/"| Web["Next.js App Router (apps/web :3000)"]
    Proxy -->|"/api/v1/*"| Api["Express Business API (apps/api :4000)"]

    subgraph Internal["Private Network (medicore_internal)"]
        Api -->|SQL + GIST Constraints| Postgres[("PostgreSQL 16 :5432")]
        Api -->|Cache / Queues| Redis[("Redis 7 :6379")]
        Api -->|X-Internal-Token| Analytics["FastAPI Analytics (services/analytics :8000)"]
        Worker["Background Worker (apps/api/src/worker.ts)"] --> Postgres
        Worker --> Redis
        Api -->|FHIR R4 / Sandbox SMTP & SMS| Sandboxes["Local FHIR Mock & Notification Queue"]
    end
```

## 2. Sensitive Record Request & Audit Flow

```mermaid
sequenceDiagram
    participant Client as Portal UI (Next.js)
    participant API as Express API (/api/v1)
    participant Auth as JWT + RBAC + Consent Guard
    participant DB as PostgreSQL / Store
    participant Audit as Audit Log Trail

    Client->>API: GET /api/v1/encounters/:id (Bearer JWT + X-Request-Id)
    API->>Auth: Verify signature, jti revocation, sessionEpoch
    Auth->>DB: Load patient consent & care-team assignment
    alt Consent OFF or Unassigned/IDOR
        Auth->>Audit: Record DENIED event + requestId
        Auth-->>Client: 403 FORBIDDEN (no stack trace)
    else Authorized & Consented
        Auth->>Audit: Record ALLOWED event + requestId
        Auth-->>Client: 200 OK (Nurse prescription redaction applied if NURSE)
    end
```
