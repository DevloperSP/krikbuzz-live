import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: 'fan' | 'admin';
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
}

export function signAuthToken(user: AuthUser, secret: string): string {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    },
    secret,
    { expiresIn: '7d' },
  );
}

export function verifyAuthToken(token: string, secret: string): AuthUser | null {
  try {
    const decoded = jwt.verify(token, secret) as {
      sub?: string;
      email?: string;
      name?: string;
      role?: string;
    };
    if (!decoded.sub || !decoded.email || !decoded.name) return null;
    const role = decoded.role === 'admin' ? 'admin' : 'fan';
    return {
      id: decoded.sub,
      email: decoded.email,
      name: decoded.name,
      role,
    };
  } catch {
    return null;
  }
}

export function createAuthMiddleware(secret: string) {
  function extractBearer(req: Request): string | null {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) return null;
    return header.slice('Bearer '.length).trim() || null;
  }

  function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
    const token = extractBearer(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const user = verifyAuthToken(token, secret);
    if (!user) {
      res.status(401).json({ error: 'Invalid or expired token' });
      return;
    }
    req.user = user;
    next();
  }

  function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (req.user.role !== 'admin') {
      res.status(403).json({ error: 'Admin role required' });
      return;
    }
    next();
  }

  return { requireAuth, requireAdmin };
}
