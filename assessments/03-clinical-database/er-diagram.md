# MediCore Clinical Relational ER Diagram

```mermaid
erDiagram
    DEPARTMENTS ||--o{ USERS : "employs"
    DEPARTMENTS ||--o{ PROVIDERS : "houses"
    DEPARTMENTS ||--o{ APPOINTMENTS : "schedules"
    USERS ||--o| PROVIDERS : "maps_to"
    USERS ||--o| PATIENTS : "owns_profile"
    PROVIDERS ||--o{ PROVIDER_SCHEDULES : "defines"
    PROVIDERS ||--o{ PATIENTS : "primary_provider"
    PATIENTS ||--o{ PATIENT_CONSENTS : "tracks"
    PATIENTS ||--o{ APPOINTMENTS : "books"
    PROVIDERS ||--o{ APPOINTMENTS : "attends"
    PATIENTS ||--o{ ENCOUNTERS : "has"
    PROVIDERS ||--o{ ENCOUNTERS : "conducts"
    APPOINTMENTS ||--o| ENCOUNTERS : "initiates"
    ENCOUNTERS ||--o{ DIAGNOSES : "records"
    ENCOUNTERS ||--o{ MEDICATION_ORDERS : "prescribes"
    PATIENTS ||--o{ LAB_ORDERS : "receives"
    PROVIDERS ||--o{ LAB_ORDERS : "orders"
    LAB_ORDERS ||--o| LAB_RESULTS : "produces"
    ENCOUNTERS ||--o{ INVOICES : "bills"
    PATIENTS ||--o{ INVOICES : "owes"
```
