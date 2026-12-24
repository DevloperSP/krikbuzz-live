import { Router } from 'express';
import { MatchService, toMatchRecordState } from '../cricket/matchService.js';
import { LlmClient } from '../ai/llm.js';
import { askMatchQuestion, BallSummaryRow } from '../ai/askMatch.js';

export function createAskRouter(matchService: MatchService, llm: LlmClient): Router {
  const router = Router();

  router.post('/:id/ask', async (req, res) => {
    try {
      const matchId = String(req.params.id);
      const row = await matchService.getMatchRow(matchId);
      if (!row) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }

      const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
      if (!question) {
        res.status(400).json({ error: 'question is required' });
        return;
      }
      if (question.length > 400) {
        res.status(400).json({ error: 'question must be 400 characters or fewer' });
        return;
      }

      const state = toMatchRecordState(row);
      const recentBalls = (await matchService.getRecentBallSummaryRows(
        matchId,
        12,
      )) as unknown as BallSummaryRow[];

      const result = await askMatchQuestion(llm, state, recentBalls, question);
      res.json({
        answer: result.answer,
        grounded: result.grounded,
        refused: result.refused,
        source: result.source,
      });
    } catch {
      res.status(500).json({ error: 'Failed to answer match question' });
    }
  });

  return router;
}
