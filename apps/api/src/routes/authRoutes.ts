import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { loginSchema, ROLE_TO_PORTAL } from '@medicore/shared';
import { db } from '../data/syntheticStore';
import { env } from '../config/env';
import { UnauthorizedError } from '../lib/errors';
import { sendSuccess } from '../lib/response';
import { authenticate, issueAccessToken, revokeToken } from '../middleware/auth';
import { recordAuditEvent } from '../services/authorizationService';

export const authRouter = Router();

authRouter.post('/login', (req, res, next) => {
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

    recordAuditEvent({
      actor: authUser,
      action: 'LOGIN',
      resourceType: 'Session',
      resourceId: authUser.id,
      outcome: 'ALLOWED',
      reason: 'Authenticated synthetic user session',
      requestId: res.locals.requestId,
    });

    sendSuccess(res, { accessToken, user: authUser });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', authenticate, (req, res) => {
  const token = res.locals.accessToken as string;
  const user = res.locals.user;
  revokeToken(token);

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
