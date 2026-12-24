import crypto from 'node:crypto';
import { Router } from 'express';
import { Database } from '../db/index.js';
import { MatchService } from '../cricket/matchService.js';
import { PREDICTION_BUCKETS, PredictionBucket } from '../cricket/engine.js';
import { AuthedRequest, createAuthMiddleware } from '../middleware/auth.js';

export function createPredictionsRouter(
  db: Database,
  matchService: MatchService,
  jwtSecret: string,
): Router {
  const router = Router();
  const { requireAuth } = createAuthMiddleware(jwtSecret);

  router.get('/:id/predictions/mine', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const matchId = String(req.params.id);
      const match = await matchService.getPublicMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }

      const rows = await db.query<{
        id: string;
        innings: number;
        over_number: number;
        bucket: string;
        actual_runs: number | null;
        actual_bucket: string | null;
        points_awarded: number | null;
        status: string;
        created_at: string;
      }>(
        `SELECT id, innings, over_number, bucket, actual_runs, actual_bucket, points_awarded, status, created_at
         FROM predictions
         WHERE match_id = $1 AND cycle_number = $2 AND user_id = $3
         ORDER BY innings DESC, over_number DESC`,
        [matchId, match.cycleNumber, req.user!.id],
      );

      res.json({
        predictions: rows.rows.map((r) => ({
          id: r.id,
          innings: Number(r.innings),
          over: Number(r.over_number),
          bucket: r.bucket,
          actualRuns: r.actual_runs !== null ? Number(r.actual_runs) : null,
          actualBucket: r.actual_bucket,
          pointsAwarded: r.points_awarded !== null ? Number(r.points_awarded) : null,
          status: r.status,
          createdAt: r.created_at,
        })),
      });
    } catch {
      res.status(500).json({ error: 'Failed to load predictions' });
    }
  });

  router.post('/:id/predictions', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const matchId = String(req.params.id);
      const match = await matchService.getPublicMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }

      const innings = Number(req.body?.innings);
      const over = Number(req.body?.over);
      const bucket = req.body?.bucket as PredictionBucket;

      if (!Number.isInteger(innings) || (innings !== 1 && innings !== 2)) {
        res.status(400).json({ error: 'innings must be 1 or 2' });
        return;
      }
      if (!Number.isInteger(over) || over < 1 || over > match.maxOvers) {
        res.status(400).json({ error: `over must be an integer between 1 and ${match.maxOvers}` });
        return;
      }
      if (!PREDICTION_BUCKETS.includes(bucket)) {
        res.status(400).json({ error: 'bucket must be one of: 0-5, 6-10, 11+' });
        return;
      }

      if (match.status === 'completed') {
        res.status(409).json({ error: 'Match has completed; predictions are closed' });
        return;
      }
      if (innings < match.innings) {
        res.status(409).json({ error: `Innings ${innings} is already finished` });
        return;
      }
      if (innings === match.innings && over <= match.currentOver) {
        res.status(409).json({
          error: `Over ${over} has already started; predictions are locked before the over begins`,
        });
        return;
      }

      // Check existing prediction for (match, cycle, user, innings, over)
      const existing = await db.query<{ id: string }>(
        `SELECT id FROM predictions
         WHERE match_id = $1 AND cycle_number = $2 AND user_id = $3 AND innings = $4 AND over_number = $5`,
        [matchId, match.cycleNumber, req.user!.id, innings, over],
      );
      if (existing.rows.length > 0) {
        res.status(409).json({ error: 'You already submitted a prediction for this over' });
        return;
      }

      const id = crypto.randomUUID();
      await db.query(
        `INSERT INTO predictions (id, match_id, cycle_number, user_id, innings, over_number, bucket, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')`,
        [id, matchId, match.cycleNumber, req.user!.id, innings, over, bucket],
      );

      res.status(201).json({
        prediction: {
          id,
          matchId,
          cycleNumber: match.cycleNumber,
          userId: req.user!.id,
          innings,
          over,
          bucket,
          status: 'pending',
        },
      });
    } catch (err: unknown) {
      const msg = (err as Error)?.message || '';
      if (msg.toLowerCase().includes('unique') || msg.toLowerCase().includes('duplicate')) {
        res.status(409).json({ error: 'You already submitted a prediction for this over' });
        return;
      }
      res.status(500).json({ error: 'Failed to submit prediction' });
    }
  });

  router.get('/:id/leaderboard', async (req, res) => {
    try {
      const matchId = String(req.params.id);
      const match = await matchService.getPublicMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }
      const leaderboard = await matchService.getLeaderboard(matchId);
      res.json({ leaderboard });
    } catch {
      res.status(500).json({ error: 'Failed to load leaderboard' });
    }
  });

  return router;
}
