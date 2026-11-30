import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(process.cwd(), '../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

describe('Assessment 14 — Secure Deployment, HTTPS, Backups & Incident Contacts', () => {
  it('enforces HTTPS redirect, TLS 1.2/1.3, and HSTS headers in reverse-proxy configs', () => {
    const nginx = readRepoFile('infra/nginx/medicore.conf');
    expect(nginx).toContain('return 301 https://$host$request_uri;');
    expect(nginx).toContain('TLSv1.2 TLSv1.3');
    expect(nginx).toContain('Strict-Transport-Security');

    const caddy = readRepoFile('infra/caddy/Caddyfile');
    expect(caddy).toContain('Strict-Transport-Security');
    expect(caddy).toContain('X-Frame-Options "DENY"');
  });

  it('defines backup/restore scripts, monitoring alerts, audit retention, and incident contacts', () => {
    const backup = readRepoFile('scripts/backup-postgres.sh');
    const restore = readRepoFile('scripts/restore-validate.sh');
    expect(backup).toContain('pg_dump');
    expect(backup).toContain('shasum -a 256');
    expect(restore).toContain('shasum -a 256 -c');
    expect(restore).toContain('audit_logs');

    const alerts = readRepoFile('infra/monitoring/alerts.yml');
    expect(alerts).toContain('MediCoreApiReadinessDown');
    expect(alerts).toContain('MediCoreDeniedAccessSpike');

    const runbook = readRepoFile('docs/deployment-and-operations.md');
    expect(runbook).toContain('Audit Retention Policy');
    expect(runbook).toContain('oncall-platform@synthetic.medicore.local');
    expect(runbook).toContain('security-privacy@synthetic.medicore.local');
  });
});
