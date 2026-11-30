# Assessment 09 — Docker Healthcare Environment

## Objective
Containerize UI (`apps/web`), API (`apps/api`), background worker (`apps/api/src/worker.ts`), Python analytics (`services/analytics`), PostgreSQL 16, and Redis 7 using non-root containers, private database networking, health checks, persistent volumes, and reproducible environment overlays.

## Security & Operational Design
1. **Private Database & Cache**: `postgres` and `redis` attach only to `medicore_internal` (`internal: true`) with zero host `ports:` published.
2. **Non-Root Containers**: Every application `Dockerfile` runs under an unprivileged `medicore` user.
3. **Health Checks & Startup Ordering**: `api`, `worker`, and `web` depend on `condition: service_healthy` for upstream services.
4. **Persistent Storage**: Named volumes `postgres_data` and `redis_data` preserve database and Redis state across container restarts.
5. **Reproducible Environment Overlays**:
   - Local: `docker-compose.yml` + `.env.example`
   - Staging: `docker-compose.yml` + `docker-compose.staging.yml` + `.env.staging.example`
   - Production-like: `docker-compose.yml` + `docker-compose.prod.yml` + `.env.prod.example` (`no-new-privileges:true`, read-only rootfs on API/analytics)

## Running & Validating

```bash
# Validate merged compose configuration
docker compose -f docker-compose.yml -f docker-compose.staging.yml config --quiet
docker compose -f docker-compose.yml -f docker-compose.prod.yml config --quiet

# Build and start full stack (requires Docker daemon running)
docker compose up --build -d
docker compose ps

# Verify non-root container user and private DB
docker compose exec api whoami   # -> medicore

# Run automated Dockerfile/Compose security tests
npm test --workspace=@medicore/api -- tests/containerConfig.test.ts
```

> **Local Environment Note**: Automated config validation tests (`containerConfig.test.ts`) and `docker compose config` syntax validation ran cleanly; live `docker compose up --build` was not executed in this local session because Docker Desktop daemon is stopped (`docker_not_ok`).

Captured test results are saved in [`test-results.txt`](./test-results.txt).
