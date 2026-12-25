import { Router } from 'express';
import { MatchService } from '../cricket/matchService.js';
import { BallSimulator, pickRandomDelivery } from '../cricket/simulator.js';
import { BallInput, ExtraType, WicketType } from '../cricket/engine.js';
import { createAuthMiddleware } from '../middleware/auth.js';

export function createMatchesRouter(
  matchService: MatchService,
  simulator: BallSimulator,
  jwtSecret: string,
): Router {
  const router = Router();
  const { requireAuth, requireAdmin } = createAuthMiddleware(jwtSecret);

  router.get('/', async (_req, res) => {
    try {
      const matches = await matchService.listMatches();
      res.json({ matches, simulatorPaused: simulator.isPaused() });
    } catch {
      res.status(500).json({ error: 'Failed to load matches' });
    }
  });

  router.get('/:id', async (req, res) => {
    try {
      const matchId = String(req.params.id);
      const match = await matchService.getPublicMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }
      res.json({ match, simulatorPaused: simulator.isPaused() });
    } catch {
      res.status(500).json({ error: 'Failed to load match' });
    }
  });

  router.get('/:id/balls', async (req, res) => {
    try {
      const matchId = String(req.params.id);
      const match = await matchService.getPublicMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }

      const rawSince = req.query.since;
      const since =
        rawSince !== undefined && String(rawSince).trim() !== ''
          ? Math.floor(Number(rawSince))
          : 0;

      if (!Number.isFinite(since)) {
        res.status(400).json({ error: 'since must be an integer sequence number' });
        return;
      }

      const balls = await matchService.getBallsSince(matchId, since);
      res.json({ balls });
    } catch {
      res.status(500).json({ error: 'Failed to load balls' });
    }
  });

  router.post('/:id/simulate', requireAuth, requireAdmin, async (req, res) => {
    try {
      const matchId = String(req.params.id);
      const match = await matchService.getPublicMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }

      const action = typeof req.body?.action === 'string' ? req.body.action : null;
      if (action === 'pause') {
        simulator.setPaused(true);
        res.json({ ok: true, simulatorPaused: true, match });
        return;
      }
      if (action === 'resume') {
        simulator.setPaused(false);
        res.json({ ok: true, simulatorPaused: false, match });
        return;
      }
      if (action === 'reset') {
        const nextMatch = await matchService.startNextDemoCycle(matchId);
        res.json({ ok: true, match: nextMatch, balls: [] });
        return;
      }

      const count = Math.max(1, Math.min(30, Math.floor(Number(req.body?.count || 1))));
      const hasCustomInput =
        req.body &&
        (req.body.batRuns !== undefined ||
          req.body.extraType !== undefined ||
          req.body.isWicket !== undefined);

      const generatedBalls = [];
      let latestMatch = match;

      for (let i = 0; i < count; i++) {
        let input: BallInput;
        if (hasCustomInput && i === 0) {
          input = {
            batRuns: req.body.batRuns !== undefined ? Number(req.body.batRuns) : 0,
            extraType: (req.body.extraType ?? null) as ExtraType,
            extraRuns: req.body.extraRuns !== undefined ? Number(req.body.extraRuns) : undefined,
            isWicket: Boolean(req.body.isWicket),
            wicketType: (req.body.wicketType ?? 'caught') as WicketType,
          };
        } else {
          input = pickRandomDelivery(latestMatch.legalBalls, latestMatch.maxOvers);
        }
        const out = await matchService.deliverBall(matchId, input, { forceAi: true });
        generatedBalls.push(out.ball);
        latestMatch = out.match;
      }

      res.json({
        ok: true,
        balls: generatedBalls,
        ball: generatedBalls[generatedBalls.length - 1],
        match: latestMatch,
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message || 'Simulation failed' });
    }
  });

  return router;
}
