import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { AuthenticatedUser, ROLE_TO_PORTAL, UserRole } from '@medicore/shared';
import { env } from '../config/env';
import { ForbiddenError, UnauthorizedError } from '../lib/errors';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  fullName: string;
  role: UserRole;
  departmentId?: string;
  patientProfileId?: string;
  providerProfileId?: string;
  jti: string;
}

const revokedTokenIds = new Set<string>();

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
  };

  return jwt.sign(payload, env.jwtAccessSecret, {
    expiresIn: env.jwtAccessTtl as jwt.SignOptions['expiresIn'],
  });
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

export function clearRevokedTokens(): void {
  revokedTokenIds.clear();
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
    if (decoded.jti && revokedTokenIds.has(decoded.jti)) {
      return next(new UnauthorizedError('Session token has been revoked'));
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
  return (_req: Request, res: Response, next: NextFunction): void => {
    const user = res.locals.user as AuthenticatedUser | undefined;
    if (!user) {
      return next(new UnauthorizedError());
    }
    if (!allowedRoles.includes(user.role)) {
      return next(
        new ForbiddenError(
          `Role ${user.role} is not permitted to perform this action`,
        ),
      );
    }
    next();
  };
}
