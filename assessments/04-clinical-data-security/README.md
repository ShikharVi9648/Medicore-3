# Assessment 04 — Clinical Data Security

## Objective
Enforce least-privilege RBAC, record-level authorization, consent checks, secure token rotation and revocation, comprehensive audit logging, and IDOR protection across all clinical, laboratory, scheduling, and financial endpoints.

## Security Controls Implemented
1. **Separate Access & Refresh Secrets + Token Family Rotation (`apps/api/src/middleware/auth.ts`)**:
   - Access tokens (`15m` default) and refresh tokens (`7d` default) are signed with separate keys (`JWT_ACCESS_SECRET` vs `JWT_REFRESH_SECRET`) and typed (`tokenType: 'access' | 'refresh'`).
   - `POST /api/v1/auth/refresh` rotates refresh `jti` values and detects reuse/replay attacks—immediately revoking the entire session family (`REFRESH_REPLAY_DETECTED`) and rejecting further refreshes with `401 UNAUTHORIZED`.
   - `POST /api/v1/auth/logout` revokes access `jti` and associated refresh family; `POST /api/v1/auth/revoke-all` increments per-user `sessionEpoch` to invalidate all active sessions immediately.
2. **IDOR & Record-Scoped Authorization**:
   - Every `:id` endpoint (`/patients/:id`, `/encounters/:id`, `/appointments/:id`, `/lab-orders/:id`, `/invoices/:id`, `/patients/:id/consent`) validates both role privilege and ownership/care-team relationship + active patient consent.
3. **Authentication Rate Limiting (`apps/api/src/middleware/rateLimit.ts`)**:
   - Sliding-window limiter on `POST /api/v1/auth/login` returning `429 RATE_LIMIT_EXCEEDED` on excessive bursts.
4. **Immutable Audit Hooks & Safe Errors**:
   - Both `ALLOWED` and `DENIED` decisions (including `RBAC_DENIED`, IDOR rejections, and `REFRESH_REPLAY_DETECTED`) emit audit records queryable by Administrators (`GET /api/v1/audit-logs`).
   - Error envelopes redact stack traces, internal SQL/driver errors, and credentials.

## Verification

```bash
npm run typecheck
npm test
```

Captured results are saved in [`test-results.txt`](./test-results.txt).
