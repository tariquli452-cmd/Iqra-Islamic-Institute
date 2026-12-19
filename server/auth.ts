import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getOrCreateSystemSecret } from './db.ts';

export type UserRole = 'admin' | 'teacher' | 'student';

export interface AuthSessionUser {
  role: UserRole;
  id: number;
  code: string;
  name: string;
  class_name?: string;
}

let cachedSecret: string | null = null;

function getSigningSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length > 0) {
    return process.env.SESSION_SECRET.trim();
  }
  if (!cachedSecret) {
    cachedSecret = getOrCreateSystemSecret();
  }
  return cachedSecret;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) {
    return false;
  }
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const originalBuf = Buffer.from(originalHex, 'hex');
  if (derivedBuf.length !== originalBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, originalBuf);
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function signToken(user: AuthSessionUser): string {
  const payloadObj = {
    ...user,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 30,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifyToken(token: string): AuthSessionUser | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payloadB64, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(payloadB64)
      .digest('base64url');
    if (!timingSafeEqualStr(sig, expectedSig)) return null;
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as AuthSessionUser & {
      exp?: number;
      scope?: string;
    };
    if (!decoded.exp || decoded.exp < Date.now()) return null;
    if (decoded.scope === 'public_applicant') return null;
    return {
      role: decoded.role,
      id: decoded.id,
      code: decoded.code,
      name: decoded.name,
      class_name: decoded.class_name,
    };
  } catch {
    return null;
  }
}

export interface ApplicantSessionUser {
  id: number;
  name: string;
  phone: string;
  email: string;
}

export function signApplicantToken(applicant: ApplicantSessionUser): string {
  const payloadObj = {
    ...applicant,
    scope: 'public_applicant',
    exp: Date.now() + 1000 * 60 * 60 * 24 * 14,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifyApplicantToken(token: string): ApplicantSessionUser | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payloadB64, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(payloadB64)
      .digest('base64url');
    if (!timingSafeEqualStr(sig, expectedSig)) return null;
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as ApplicantSessionUser & {
      exp?: number;
      scope?: string;
    };
    if (!decoded.exp || decoded.exp < Date.now()) return null;
    if (decoded.scope !== 'public_applicant' || !Number.isInteger(decoded.id) || decoded.id <= 0) {
      return null;
    }
    return {
      id: decoded.id,
      name: decoded.name,
      phone: decoded.phone,
      email: decoded.email || '',
    };
  } catch {
    return null;
  }
}

export interface ApplicantAuthenticatedRequest extends Request {
  applicantUser?: ApplicantSessionUser;
}

export function requireApplicantAuth(
  req: ApplicantAuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Please sign in to your applicant account first.' });
    return;
  }
  const token = header.slice(7).trim();
  const applicant = verifyApplicantToken(token);
  if (!applicant) {
    res.status(401).json({ error: 'Applicant session expired or invalid. Please sign in again.' });
    return;
  }
  req.applicantUser = applicant;
  next();
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthSessionUser;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = header.slice(7).trim();
  const user = verifyToken(token);
  if (!user) {
    res.status(401).json({ error: 'Session expired or invalid' });
    return;
  }
  req.authUser = user;
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!roles.includes(req.authUser.role)) {
      res.status(403).json({ error: 'Permission denied for this role' });
      return;
    }
    next();
  };
}
