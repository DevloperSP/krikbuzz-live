import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { Database } from '../db/index.js';
import { AuthedRequest, AuthUser, createAuthMiddleware, signAuthToken } from '../middleware/auth.js';

interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: 'fan' | 'admin';
}

export function createAuthRouter(db: Database, jwtSecret: string): Router {
  const router = Router();
  const { requireAuth } = createAuthMiddleware(jwtSecret);

  router.post('/signup', async (req, res) => {
    try {
      const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';
      const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';

      if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
        res.status(400).json({ error: 'Valid email is required' });
        return;
      }
      if (rawPassword.length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters' });
        return;
      }
      if (rawName.length < 2 || rawName.length > 60) {
        res.status(400).json({ error: 'Name must be between 2 and 60 characters' });
        return;
      }

      const existing = await db.query<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [
        rawEmail,
      ]);
      if (existing.rows.length > 0) {
        res.status(409).json({ error: 'An account with this email already exists' });
        return;
      }

      const passwordHash = await bcrypt.hash(rawPassword, 10);
      const userId = crypto.randomUUID();

      // Always enforce 'fan' role on public signup regardless of request payload
      await db.query(
        `INSERT INTO users (id, email, name, password_hash, role) VALUES ($1, $2, $3, $4, 'fan')`,
        [userId, rawEmail, rawName, passwordHash],
      );

      const user: AuthUser = {
        id: userId,
        email: rawEmail,
        name: rawName,
        role: 'fan',
      };
      const token = signAuthToken(user, jwtSecret);
      res.status(201).json({ token, user });
    } catch (err) {
      res.status(500).json({ error: 'Failed to create account' });
    }
  });

  router.post('/login', async (req, res) => {
    try {
      const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!rawEmail || !rawPassword) {
        res.status(400).json({ error: 'Email and password are required' });
        return;
      }

      const result = await db.query<UserRow>(
        `SELECT id, email, name, password_hash, role FROM users WHERE email = $1`,
        [rawEmail],
      );
      const row = result.rows[0];
      if (!row) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }

      const ok = await bcrypt.compare(rawPassword, row.password_hash);
      if (!ok) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }

      const user: AuthUser = {
        id: row.id,
        email: row.email,
        name: row.name,
        role: row.role === 'admin' ? 'admin' : 'fan',
      };
      const token = signAuthToken(user, jwtSecret);
      res.json({ token, user });
    } catch {
      res.status(500).json({ error: 'Login failed' });
    }
  });

  router.get('/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.user });
  });

  return router;
}
