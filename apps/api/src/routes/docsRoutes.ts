import { Router } from 'express';
import { openApiSpec } from '../docs/openapi';

export const docsRouter = Router();

docsRouter.get('/openapi.json', (_req, res) => {
  res.json(openApiSpec);
});

docsRouter.get('/docs', (_req, res) => {
  const endpoints = Object.entries(openApiSpec.paths)
    .map(([routePath, methods]) => {
      const items = Object.entries(methods)
        .map(
          ([method, meta]) =>
            `<tr><td><code>${method.toUpperCase()}</code></td><td><code>/api/v1${routePath}</code></td><td>${(meta as { tags?: string[] }).tags?.join(', ') ?? ''}</td><td>${(meta as { summary?: string }).summary ?? ''}</td></tr>`,
        )
        .join('');
      return items;
    })
    .join('');

  res.type('html').send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>MediCore API Documentation (OpenAPI 3.1)</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 2rem auto; max-width: 1000px; color: #0f172a; padding: 0 1rem; }
    h1 { color: #0f766e; }
    table { width: 100%; border-collapse: collapse; margin-top: 1.5rem; font-size: 0.9rem; }
    th, td { border: 1px solid #cbd5e1; padding: 0.6rem; text-align: left; }
    th { background: #f1f5f9; }
    code { background: #f8fafc; padding: 0.15rem 0.35rem; border-radius: 4px; }
  </style>
</head>
<body>
  <h1>MediCore Healthcare API Reference (OpenAPI ${openApiSpec.openapi})</h1>
  <p>${openApiSpec.info.description}</p>
  <p>Raw OpenAPI Specification: <a href="/api/v1/openapi.json">/api/v1/openapi.json</a></p>
  <table>
    <thead><tr><th>Method</th><th>Endpoint</th><th>Domain</th><th>Summary</th></tr></thead>
    <tbody>${endpoints}</tbody>
  </table>
</body>
</html>`);
});
