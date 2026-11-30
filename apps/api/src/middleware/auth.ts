import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { AuthenticatedUser, ROLE_TO_PORTAL, UserRole } from '@medicore/shared';
import { env } from '../config/env';
import { ForbiddenError, UnauthorizedError } from '../lib/errors';
import { recordAuditEvent } from '../services/authorizationService';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  fullName: string;
  role: UserRole;
  departmentId?: string;
  patientProfileId?: string;
  providerProfileId?: string;
  jti: string;
  tokenType: 'access';
  sessionEpoch: number;
}

export interface RefreshTokenPayload {
  sub: string;
  jti: string;
  familyId: string;
  tokenType: 'refresh';
  sessionEpoch: number;
}

interface RefreshRecord {
  userId: string;
  familyId: string;
  used: boolean;
  revoked: boolean;
}

const revokedTokenIds = new Set<string>();
const refreshStore = new Map<string, RefreshRecord>();
const revokedFamilies = new Set<string>();
const userSessionEpoch = new Map<string, number>();

function getUserEpoch(userId: string): number {
  return userSessionEpoch.get(userId) ?? 1;
}

export function issueAccessToken(user: Omit<AuthenticatedUser, 'portal'>): string {
  const payload: AccessTokenPayload = {
    sub: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    departmentId: user.departmentId,
    patientProfileId: user.patientProfileId,
    providerProfileId: user.providerProfileId,
    jti: crypto.randomUUID(),
    tokenType: 'access',
    sessionEpoch: getUserEpoch(user.id),
  };

  return jwt.sign(payload, env.jwtAccessSecret, {
    expiresIn: env.jwtAccessTtl as jwt.SignOptions['expiresIn'],
  });
}

export function issueRefreshToken(
  userId: string,
  familyId: string = crypto.randomUUID(),
): { refreshToken: string; jti: string; familyId: string } {
  const jti = crypto.randomUUID();
  const payload: RefreshTokenPayload = {
    sub: userId,
    jti,
    familyId,
    tokenType: 'refresh',
    sessionEpoch: getUserEpoch(userId),
  };

  refreshStore.set(jti, {
    userId,
    familyId,
    used: false,
    revoked: false,
  });

  const refreshToken = jwt.sign(payload, env.jwtRefreshSecret, {
    expiresIn: env.jwtRefreshTtl as jwt.SignOptions['expiresIn'],
  });

  return { refreshToken, jti, familyId };
}

export function rotateRefreshToken(rawRefreshToken: string): {
  userId: string;
  familyId: string;
  nextRefreshToken: string;
  replayDetected: boolean;
} {
  let decoded: RefreshTokenPayload;
  try {
    decoded = jwt.verify(rawRefreshToken, env.jwtRefreshSecret) as RefreshTokenPayload;
  } catch {
    throw new UnauthorizedError('Invalid or expired refresh token');
  }

  if (decoded.tokenType !== 'refresh' || !decoded.jti || !decoded.familyId) {
    throw new UnauthorizedError('Malformed refresh token');
  }

  if (
    revokedFamilies.has(decoded.familyId) ||
    decoded.sessionEpoch < getUserEpoch(decoded.sub)
  ) {
    throw new UnauthorizedError('Refresh session has been revoked');
  }

  const record = refreshStore.get(decoded.jti);
  if (!record) {
    throw new UnauthorizedError('Unknown refresh session');
  }

  // Reuse / replay detection: revoke the entire token family immediately
  if (record.used || record.revoked) {
    revokedFamilies.add(record.familyId);
    for (const entry of refreshStore.values()) {
      if (entry.familyId === record.familyId) {
        entry.revoked = true;
      }
    }
    return {
      userId: decoded.sub,
      familyId: record.familyId,
      nextRefreshToken: '',
      replayDetected: true,
    };
  }

  record.used = true;
  const next = issueRefreshToken(decoded.sub, record.familyId);
  return {
    userId: decoded.sub,
    familyId: record.familyId,
    nextRefreshToken: next.refreshToken,
    replayDetected: false,
  };
}

export function revokeToken(token: string): void {
  try {
    const decoded = jwt.verify(token, env.jwtAccessSecret) as AccessTokenPayload;
    if (decoded.jti) {
      revokedTokenIds.add(decoded.jti);
    }
  } catch {
    // Ignore expired or malformed tokens during logout
  }
}

export function revokeRefreshToken(rawRefreshToken: string): void {
  try {
    const decoded = jwt.verify(rawRefreshToken, env.jwtRefreshSecret) as RefreshTokenPayload;
    if (decoded.familyId) {
      revokedFamilies.add(decoded.familyId);
    }
    const record = refreshStore.get(decoded.jti);
    if (record) {
      record.revoked = true;
    }
  } catch {
    // Ignore malformed refresh tokens on logout
  }
}

export function revokeAllUserSessions(userId: string): void {
  userSessionEpoch.set(userId, getUserEpoch(userId) + 1);
  for (const record of refreshStore.values()) {
    if (record.userId === userId) {
      record.revoked = true;
      revokedFamilies.add(record.familyId);
    }
  }
}

export function clearRevokedTokens(): void {
  revokedTokenIds.clear();
  refreshStore.clear();
  revokedFamilies.clear();
  userSessionEpoch.clear();
}

export function authenticate(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.header('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new UnauthorizedError('Missing or invalid Authorization header'));
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return next(new UnauthorizedError('Missing bearer token'));
  }

  try {
    const decoded = jwt.verify(token, env.jwtAccessSecret) as AccessTokenPayload;
    if (decoded.tokenType !== 'access') {
      return next(new UnauthorizedError('Invalid access token type'));
    }
    if (decoded.jti && revokedTokenIds.has(decoded.jti)) {
      return next(new UnauthorizedError('Session token has been revoked'));
    }
    if (decoded.sessionEpoch < getUserEpoch(decoded.sub)) {
      return next(new UnauthorizedError('All user sessions were revoked'));
    }

    const user: AuthenticatedUser = {
      id: decoded.sub,
      email: decoded.email,
      fullName: decoded.fullName,
      role: decoded.role,
      portal: ROLE_TO_PORTAL[decoded.role],
      departmentId: decoded.departmentId,
      patientProfileId: decoded.patientProfileId,
      providerProfileId: decoded.providerProfileId,
    };

    res.locals.user = user;
    res.locals.accessToken = token;
    next();
  } catch {
    next(new UnauthorizedError('Invalid or expired session token'));
  }
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = res.locals.user as AuthenticatedUser | undefined;
    if (!user) {
      return next(new UnauthorizedError());
    }
    if (!allowedRoles.includes(user.role)) {
      recordAuditEvent({
        actor: user,
        action: 'RBAC_DENIED',
        resourceType: 'Endpoint',
        resourceId: `${req.method} ${req.path}`,
        outcome: 'DENIED',
        reason: `Role ${user.role} is not in [${allowedRoles.join(', ')}]`,
        requestId: res.locals.requestId ?? 'unknown',
      });
      return next(
        new ForbiddenError(
          `Role ${user.role} is not permitted to perform this action`,
        ),
      );
    }
    next();
  };
}
