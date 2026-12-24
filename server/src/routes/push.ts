import { Router } from 'express';
import { PushService } from '../realtime/pushService.js';

export function createPushRouter(pushService: PushService): Router {
  const router = Router();

  router.get('/vapid-key', (_req, res) => {
    res.json({ publicKey: pushService.getPublicKey() });
  });

  router.post('/subscribe', async (req, res) => {
    try {
      const matchId = typeof req.body?.matchId === 'string' ? req.body.matchId : 'demo';
      const subscription = req.body?.subscription;
      if (!subscription || typeof subscription.endpoint !== 'string') {
        res.status(400).json({ error: 'Valid push subscription required' });
        return;
      }
      await pushService.saveSubscription(matchId, subscription);
      res.status(201).json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to save push subscription' });
    }
  });

  return router;
}
