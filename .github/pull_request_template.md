## Summary
- Related Issue: Closes #
- Assessment / Module:

## Change Classification (Check all that apply)
- [ ] Access Control / Authentication / RBAC / Consent (`apps/api/src/middleware`, `authorizationService.ts`)
- [ ] Clinical Data Structures / Shared Contracts (`packages/shared/src`)
- [ ] Database Schema / SQL Migrations (`apps/api/db/migrations`)
- [ ] Operational / Analytics / Interoperability / Infrastructure

## Clinical & Security Review Checklist
- [ ] Uses **synthetic data only**; no real patient records, credentials, or secrets committed.
- [ ] Server-side authorization and consent checks remain enforced on all touched routes.
- [ ] If touching `db/migrations/`, migration is idempotent, backward-safe, and transaction-wrapped.
- [ ] Automated tests added/updated for success, invalid input, authorization boundary, and failure paths.
- [ ] `npm run typecheck`, `npm test`, and `npm run build` pass locally.

## Reviewer Sign-Off Notes
- Explicit Migration Reviewer:
- Explicit Access Control / Clinical Data Reviewer:
