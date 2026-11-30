import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(process.cwd(), '../..');

describe('Assessment 11 — Healthcare CI/CD Pipeline Verification', () => {
  it('defines static analysis, dependency audit, migrations, multi-runtime tests, container builds, staging, and approval-gated production release', () => {
    const workflow = fs.readFileSync(
      path.join(REPO_ROOT, '.github/workflows/ci-cd.yml'),
      'utf8',
    );

    expect(workflow).toContain('npm run typecheck');
    expect(workflow).toContain('npm audit');
    expect(workflow).toContain('db:migrate');
    expect(workflow).toContain('npm test');
    expect(workflow).toContain('pytest -v services/analytics/tests');
    expect(workflow).toContain('docker build -f apps/api/Dockerfile');
    expect(workflow).toContain('docker build -f apps/web/Dockerfile');
    expect(workflow).toContain('docker build -f services/analytics/Dockerfile');
    expect(workflow).toContain('name: staging');
    expect(workflow).toContain('name: production');
  });
});
