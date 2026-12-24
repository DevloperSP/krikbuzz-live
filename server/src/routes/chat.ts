import crypto from 'node:crypto';
import { Router } from 'express';
import { Database } from '../db/index.js';
import { MatchService } from '../cricket/matchService.js';
import { PubSubAdapter } from '../realtime/pubsub.js';
import { LlmClient } from '../ai/llm.js';
import { moderateChatMessage } from '../ai/moderation.js';
import { AuthedRequest, createAuthMiddleware } from '../middleware/auth.js';
import { SlidingWindowRateLimiter } from '../middleware/rateLimit.js';

export function createChatRouter(
  db: Database,
  matchService: MatchService,
  pubsub: PubSubAdapter,
  llm: LlmClient,
  jwtSecret: string,
): Router {
  const router = Router();
  const { requireAuth } = createAuthMiddleware(jwtSecret);
  // M5 requirement: 5 messages per 10 seconds
  const chatRateLimiter = new SlidingWindowRateLimiter(5, 10_000);

  router.get('/:id/chat', async (req, res) => {
    try {
      const matchId = String(req.params.id);
      const match = await matchService.getPublicMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }
      const rows = await db.query<{
        id: string;
        match_id: string;
        user_id: string;
        user_name: string;
        user_role: string;
        text: string;
        created_at: string;
      }>(
        `SELECT id, match_id, user_id, user_name, user_role, text, created_at
         FROM chat_messages
         WHERE match_id = $1
         ORDER BY created_at DESC
         LIMIT 50`,
        [matchId],
      );

      res.json({
        messages: rows.rows.reverse().map((r) => ({
          id: r.id,
          matchId: r.match_id,
          userId: r.user_id,
          userName: r.user_name,
          userRole: r.user_role,
          text: r.text,
          createdAt: r.created_at,
        })),
      });
    } catch {
      res.status(500).json({ error: 'Failed to load chat' });
    }
  });

  router.post('/:id/chat', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const matchId = String(req.params.id);
      const match = await matchService.getPublicMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }

      const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      if (!rawText) {
        res.status(400).json({ error: 'Chat message text is required' });
        return;
      }
      if (rawText.length > 500) {
        res.status(400).json({ error: 'Message cannot exceed 500 characters' });
        return;
      }

      const user = req.user!;
      const rateKey = `${user.id}:${matchId}`;
      const limitState = chatRateLimiter.isLimited(rateKey);
      if (limitState.limited) {
        res.setHeader('Retry-After', String(limitState.retryAfterSec));
        res.status(429).json({
          error: 'Rate limit exceeded: max 5 messages per 10 seconds',
          retryAfterSec: limitState.retryAfterSec,
        });
        return;
      }

      const mod = await moderateChatMessage(llm, rawText);
      if (!mod.allowed) {
        res.status(422).json({
          error: 'Message blocked by moderation',
          reason: mod.reason,
        });
        return;
      }

      chatRateLimiter.record(rateKey);

      const id = crypto.randomUUID();
      const inserted = await db.query<{ created_at: string }>(
        `INSERT INTO chat_messages (id, match_id, user_id, user_name, user_role, text)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING created_at`,
        [id, matchId, user.id, user.name, user.role, rawText],
      );

      const message = {
        id,
        matchId,
        userId: user.id,
        userName: user.name,
        userRole: user.role,
        text: rawText,
        createdAt: inserted.rows[0]?.created_at ?? new Date().toISOString(),
      };

      await pubsub.publish(`match:${matchId}`, {
        type: 'chat',
        matchId,
        message,
      });

      res.status(201).json({ message });
    } catch {
      res.status(500).json({ error: 'Failed to send chat message' });
    }
  });

  return router;
}
