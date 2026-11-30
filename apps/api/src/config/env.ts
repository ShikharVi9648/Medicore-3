import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  JWT_ACCESS_SECRET: z.string().min(16).optional(),
  JWT_REFRESH_SECRET: z.string().min(16).optional(),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('7d'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Invalid API environment configuration: ${parsed.error.message}`);
}

const data = parsed.data;

if (data.NODE_ENV === 'production' && (!data.JWT_ACCESS_SECRET || !data.JWT_REFRESH_SECRET)) {
  throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be configured in production');
}

export const env = {
  nodeEnv: data.NODE_ENV,
  port: data.API_PORT,
  corsOrigin: data.CORS_ORIGIN,
  jwtAccessSecret:
    data.JWT_ACCESS_SECRET ?? 'medicore-dev-only-access-secret-not-for-prod',
  jwtRefreshSecret:
    data.JWT_REFRESH_SECRET ?? 'medicore-dev-only-refresh-secret-not-for-prod',
  jwtAccessTtl: data.JWT_ACCESS_TTL,
  jwtRefreshTtl: data.JWT_REFRESH_TTL,
};
