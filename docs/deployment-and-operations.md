# MediCore Secure Hospital Deployment & Operations Runbook

> Educational / synthetic-data deployment architecture. Never store real patient records or real secrets in source control.

## 1. Network Segmentation & Least-Privilege Access
- **Public Edge (`443/tcp` HTTPS only)**: Caddy (`infra/caddy/Caddyfile`) or Nginx (`infra/nginx/medicore.conf`) terminates TLS 1.2/1.3 with HSTS and redirects HTTP (`80/tcp`) to HTTPS (`443/tcp`).
- **Application Tier**: `web` (`:3000`) and `api` (`:4000`) run as non-root `medicore` users with `no-new-privileges:true`.
- **Internal Tier (`medicore_internal`)**: `postgres`, `redis`, `worker`, and `analytics` are unreachable from the public internet.
- **Database Role Privilege**: Application runtime uses `medicore_app` (CRUD only); schema migrations run via CI/CD deployment step.

## 2. Secret Management
- Secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `DATABASE_URL`, `ANALYTICS_INTERNAL_TOKEN`, `WEBHOOK_SECRET`) are injected at runtime from a cloud Secret Manager / GitHub Environment Secrets—never committed to Git.

## 3. Backups, Restore Validation & Audit Retention
- Automated daily backups: `scripts/backup-postgres.sh` (gzipped `pg_dump` + SHA-256 checksum).
- Restore drill verification: `scripts/restore-validate.sh` restores into an isolated scratch DB and asserts table row integrity.
- **Audit Retention Policy**: Hot PostgreSQL `audit_logs` retained for 365 days; encrypted daily snapshots retained in cold object storage for 7 years (simulated policy for synthetic data).

## 4. Monitoring & Documented Incident Contacts
- Health & Readiness: `GET /api/v1/health`, `GET /api/v1/ready`, `GET /api/v1/metrics`, `GET http://analytics:8000/health`.
- Alerting rules: `infra/monitoring/alerts.yml`.

| Role | Synthetic Contact | Escalation SLA |
|---|---|---|
| Primary On-Call Engineer | `oncall-platform@synthetic.medicore.local` | 15 minutes |
| Security & Privacy Officer | `security-privacy@synthetic.medicore.local` | 15 minutes |
| Database / SRE Lead | `dba-sre@synthetic.medicore.local` | 30 minutes |
| Clinical Operations Liaison | `clinical-ops@synthetic.medicore.local` | 30 minutes |
