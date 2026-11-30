import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';

const app = createApp();
const REPO_ROOT = path.resolve(process.cwd(), '../..');

describe('Assessment 13 — Healthcare API Documentation & Contracts', () => {
  it('serves OpenAPI 3.1.0 specification covering all healthcare domains and error schemas', async () => {
    const res = await request(app).get('/api/v1/openapi.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.1.0');

    const paths = Object.keys(res.body.paths);
    for (const required of [
      '/patients',
      '/patients/{id}/consent',
      '/providers/{id}/schedules',
      '/appointments',
      '/encounters',
      '/prescriptions',
      '/lab-orders',
      '/invoices',
      '/fhir/export/patient/{id}',
      '/fhir/sync',
      '/audit-logs',
    ]) {
      expect(paths).toContain(required);
    }

    expect(res.body.components.responses.UnauthorizedError).toBeDefined();
    expect(res.body.components.responses.ForbiddenError).toBeDefined();
    expect(res.body.components.responses.ValidationError).toBeDefined();
    expect(res.body.components.responses.ConflictError).toBeDefined();
  });

  it('serves HTML API reference at /api/v1/docs and maintains valid exported OpenAPI + Postman files', async () => {
    const docsRes = await request(app).get('/api/v1/docs');
    expect(docsRes.status).toBe(200);
    expect(docsRes.headers['content-type']).toContain('text/html');
    expect(docsRes.text).toContain('MediCore Healthcare API Reference');

    const postmanRaw = fs.readFileSync(
      path.join(REPO_ROOT, 'docs/medicore.postman_collection.json'),
      'utf8',
    );
    const postman = JSON.parse(postmanRaw) as { item: unknown[] };
    expect(postman.item.length).toBeGreaterThanOrEqual(5);

    const exportedSpec = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'docs/openapi.json'), 'utf8'),
    ) as { openapi: string };
    expect(exportedSpec.openapi).toBe('3.1.0');
  });
});
