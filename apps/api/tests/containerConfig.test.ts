import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(process.cwd(), '../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

describe('Assessment 09 — Docker & Container Security Configuration', () => {
  it('enforces non-root USER and HEALTHCHECK directives across all application Dockerfiles', () => {
    const dockerfiles = [
      'apps/api/Dockerfile',
      'apps/web/Dockerfile',
      'services/analytics/Dockerfile',
    ];

    for (const file of dockerfiles) {
      const content = readRepoFile(file);
      expect(content).toMatch(/^USER\s+medicore/m);
      expect(content).toMatch(/^HEALTHCHECK\s+/m);
      expect(content).not.toMatch(/^USER\s+root/m);
    }
  });

  it('keeps postgres and redis strictly private on internal network with persistent volumes', () => {
    const compose = readRepoFile('docker-compose.yml');

    // Internal network marked internal: true
    expect(compose).toContain('medicore_internal:\n    internal: true');
    expect(compose).toContain('postgres_data:');
    expect(compose).toContain('redis_data:');

    // Ensure no accidental 5432 or 6379 host port bindings exist
    expect(compose).not.toMatch(/["']?5432:5432["']?/);
    expect(compose).not.toMatch(/["']?6379:6379["']?/);
  });

  it('provides staging and production-like overlays without real secrets committed', () => {
    const prodOverlay = readRepoFile('docker-compose.prod.yml');
    expect(prodOverlay).toContain('no-new-privileges:true');

    for (const envFile of ['.env.example', '.env.staging.example', '.env.prod.example']) {
      const content = readRepoFile(envFile);
      expect(content).toContain('replace-with-');
      expect(content).not.toMatch(/sk_live_|AKIA[0-9A-Z]{16}|BEGIN PRIVATE KEY/);
    }
  });
});
