import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(process.cwd(), '../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

describe('Assessment 10 — Git & Clinical Change Review Governance', () => {
  it('defines CODEOWNERS covering access control, migrations, and shared clinical schemas', () => {
    const codeowners = readRepoFile('.github/CODEOWNERS');
    expect(codeowners).toContain('/apps/api/src/middleware/');
    expect(codeowners).toContain('/apps/api/src/services/authorizationService.ts');
    expect(codeowners).toContain('/apps/api/db/migrations/');
    expect(codeowners).toContain('/packages/shared/src/');
  });

  it('enforces PR template checklists for access control, migrations, and synthetic-only data', () => {
    const prTemplate = readRepoFile('.github/pull_request_template.md');
    expect(prTemplate).toContain('Related Issue: Closes #');
    expect(prTemplate).toContain('Access Control / Authentication / RBAC / Consent');
    expect(prTemplate).toContain('Database Schema / SQL Migrations');
    expect(prTemplate).toContain('Explicit Migration Reviewer');
    expect(prTemplate).toContain('Explicit Access Control / Clinical Data Reviewer');
  });

  it('provides structured issue templates for clinical features and security incidents', () => {
    expect(
      fs.existsSync(path.join(REPO_ROOT, '.github/ISSUE_TEMPLATE/clinical_feature.yml')),
    ).toBe(true);
    expect(
      fs.existsSync(path.join(REPO_ROOT, '.github/ISSUE_TEMPLATE/security_incident.yml')),
    ).toBe(true);
  });
});
