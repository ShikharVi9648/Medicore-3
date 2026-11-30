# Assessment 13 — Healthcare API Documentation

## Objective
Document patient, provider, appointment, encounter, prescription, lab, billing, consent, notification, audit, and FHIR exchange endpoints with OpenAPI/Swagger specifications, request/response examples, error schemas, and an importable Postman collection.

## Artifacts Delivered
- **Live OpenAPI 3.1 Spec & HTML Docs (`apps/api/src/docs/openapi.ts`, `apps/api/src/routes/docsRoutes.ts`)**:
  - `GET /api/v1/openapi.json` — OpenAPI 3.1.0 JSON spec with `ErrorEnvelope` and standardized `401`, `403`, `404`, `409`, and `422` response definitions.
  - `GET /api/v1/docs` — Interactive HTML API reference served directly by Express.
  - FastAPI Analytics service also exposes automatic OpenAPI/Swagger at `GET http://localhost:8000/docs` and `GET http://localhost:8000/openapi.json`.
- **Exported Specs & Collection**:
  - [`docs/openapi.json`](../../docs/openapi.json)
  - [`docs/medicore.postman_collection.json`](../../docs/medicore.postman_collection.json)

## Verification

```bash
npm test --workspace=@medicore/api -- tests/apiDocs.test.ts
```

Captured results are saved in [`test-results.txt`](./test-results.txt).
