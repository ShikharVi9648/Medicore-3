# Assessment 14 — Secure Hospital Deployment

## Objective
Provide HTTPS reverse-proxy termination, least-privilege infrastructure boundaries, secret-management discipline, automated PostgreSQL backups with verified restore validation, audit retention policy, monitoring/alerting rules, and documented incident contacts.

## Delivered Configuration & Scripts
- **HTTPS Reverse Proxy (`infra/caddy/Caddyfile`, `infra/nginx/medicore.conf`, `docker-compose.prod.yml`)**: Terminates TLS 1.2/1.3, enforces HSTS and security headers, redirects HTTP→HTTPS, and isolates `postgres`, `redis`, `worker`, and `analytics` from external ingress.
- **Backup & Restore Validation (`scripts/backup-postgres.sh`, `scripts/restore-validate.sh`)**: Creates SHA-256 verified `pg_dump` backups and validates restoration into an isolated verification database (`medicore_restore_verify`).
- **Monitoring & Operations (`infra/monitoring/alerts.yml`, `docs/deployment-and-operations.md`)**: Alert rules for readiness, 5xx spikes, dead-letter backlog, and denied-access spikes; documented incident contacts and 7-year audit retention policy.

> **Deployment Note**: Production DNS/cloud VM hosting is represented via reproducible deployment manifests, TLS configs, and a live local PostgreSQL backup/restore drill executed against PostgreSQL 16.

## Verification
- Backup & restore drill evidence: [`backup-restore-evidence.txt`](./backup-restore-evidence.txt)
- Automated test results: [`test-results.txt`](./test-results.txt)
