import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { loginSchema, ROLE_TO_PORTAL } from '@medicore/shared';
import { db } from '../data/syntheticStore';
import { env } from '../config/env';
import { UnauthorizedError } from '../lib/errors';
import { sendSuccess } from '../lib/response';
import {
  authenticate,
  issueAccessToken,
  issueRefreshToken,
  revokeAllUserSessions,
  revokeRefreshToken,
  revokeToken,
  rotateRefreshToken,
} from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import { recordAuditEvent } from '../services/authorizationService';

export const authRouter = Router();

const loginRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: Number(process.env.AUTH_RATE_LIMIT_MAX ?? 40),
  keyPrefix: 'auth-login',
});

const refreshSchema = z.object({
  refreshToken: z.string().min(10, 'Refresh token is required'),
});

authRouter.post('/login', loginRateLimiter, (req, res, next) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const emailLower = parsed.email.toLowerCase();
    const user = db.users.find((u) => u.email.toLowerCase() === emailLower);

    if (!user || !bcrypt.compareSync(parsed.password, user.passwordHash)) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const authUser = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      portal: ROLE_TO_PORTAL[user.role],
      departmentId: user.departmentId,
      patientProfileId: user.patientProfileId,
      providerProfileId: user.providerProfileId,
    };

    const accessToken = issueAccessToken(authUser);
    const { refreshToken } = issueRefreshToken(authUser.id);

    recordAuditEvent({
      actor: authUser,
      action: 'LOGIN',
      resourceType: 'Session',
      resourceId: authUser.id,
      outcome: 'ALLOWED',
      reason: 'Authenticated synthetic user session',
      requestId: res.locals.requestId,
    });

    sendSuccess(res, { accessToken, refreshToken, user: authUser });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/refresh', (req, res, next) => {
  try {
    const { refreshToken } = refreshSchema.parse(req.body);
    const rotation = rotateRefreshToken(refreshToken);

    const user = db.users.find((u) => u.id === rotation.userId);
    if (!user) {
      throw new UnauthorizedError('Session user not found');
    }

    const authUser = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      portal: ROLE_TO_PORTAL[user.role],
      departmentId: user.departmentId,
      patientProfileId: user.patientProfileId,
      providerProfileId: user.providerProfileId,
    };

    if (rotation.replayDetected) {
      recordAuditEvent({
        actor: authUser,
        action: 'REFRESH_REPLAY_DETECTED',
        resourceType: 'SessionFamily',
        resourceId: rotation.familyId,
        outcome: 'DENIED',
        reason: 'Rotated refresh token reused; revoked entire token family',
        requestId: res.locals.requestId,
      });
      throw new UnauthorizedError(
        'Refresh token reuse detected; session family revoked',
      );
    }

    const accessToken = issueAccessToken(authUser);

    recordAuditEvent({
      actor: authUser,
      action: 'REFRESH_SESSION',
      resourceType: 'SessionFamily',
      resourceId: rotation.familyId,
      outcome: 'ALLOWED',
      reason: 'Rotated refresh token and issued new access token',
      requestId: res.locals.requestId,
    });

    sendSuccess(res, {
      accessToken,
      refreshToken: rotation.nextRefreshToken,
      user: authUser,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', authenticate, (req, res) => {
  const token = res.locals.accessToken as string;
  const user = res.locals.user;
  revokeToken(token);

  if (typeof req.body?.refreshToken === 'string') {
    revokeRefreshToken(req.body.refreshToken);
  }

  recordAuditEvent({
    actor: user,
    action: 'LOGOUT',
    resourceType: 'Session',
    resourceId: user.id,
    outcome: 'ALLOWED',
    reason: 'User ended session and token was revoked',
    requestId: res.locals.requestId,
  });

  sendSuccess(res, { loggedOut: true });
});

authRouter.post('/revoke-all', authenticate, (_req, res) => {
  const user = res.locals.user;
  revokeAllUserSessions(user.id);

  recordAuditEvent({
    actor: user,
    action: 'REVOKE_ALL_SESSIONS',
    resourceType: 'Session',
    resourceId: user.id,
    outcome: 'ALLOWED',
    reason: 'Revoked all active access and refresh tokens for user',
    requestId: res.locals.requestId,
  });

  sendSuccess(res, { revokedAll: true });
});

authRouter.get('/me', authenticate, (_req, res) => {
  sendSuccess(res, { user: res.locals.user });
});

authRouter.get('/demo-directory', (_req, res) => {
  if (env.nodeEnv === 'production') {
    sendSuccess(res, { accounts: [] });
    return;
  }

  const accounts = db.users.map((u) => ({
    email: u.email,
    fullName: u.fullName,
    role: u.role,
    portal: ROLE_TO_PORTAL[u.role],
  }));
  sendSuccess(res, { accounts });
});
