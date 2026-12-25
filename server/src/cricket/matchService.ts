import crypto from 'node:crypto';
import { Database } from '../db/index.js';
import { PubSubAdapter } from '../realtime/pubsub.js';
import { PushService } from '../realtime/pushService.js';
import { LlmClient } from '../ai/llm.js';
import {
  buildFallbackCommentary,
  generateAiBallCommentary,
  generateInningsSummary,
  InningsSummaryPayload,
} from '../ai/commentary.js';
import {
  applyBall,
  BallInput,
  calculateRunRate,
  createInitialMatchState,
  formatOvers,
  getPredictionBucket,
  MatchInternalState,
  MatchRecordState,
  PredictionBucket,
  scorePrediction,
} from './engine.js';

interface MatchDbRow {
  id: string;
  title: string;
  venue: string;
  format: string;
  max_overs: number;
  team_a: string;
  team_b: string;
  status: 'live' | 'innings_break' | 'completed';
  cycle_number: number;
  innings: number;
  batting_team: string;
  bowling_team: string;
  runs: number;
  wickets: number;
  legal_balls: number;
  started_over: number;
  target: number | null;
  last_seq: number;
  striker: string;
  non_striker: string;
  bowler: string;
  state_json: string;
  innings_summary_json: string;
  updated_at: string;
}

export interface BallDbRow {
  id: string;
  match_id: string;
  seq: number;
  cycle_number: number;
  innings: number;
  over_number: number;
  ball_in_over: number;
  legal_ball_index: number;
  runs: number;
  bat_runs: number;
  extra_runs: number;
  extra_type: string | null;
  is_legal: boolean;
  is_wicket: boolean;
  wicket_type: string | null;
  dismissed_player: string | null;
  striker: string;
  non_striker: string;
  bowler: string;
  team_runs: number;
  team_wickets: number;
  overs_display: string;
  commentary: string;
  commentary_source: string;
  created_at: string;
}

export function serializeBallRow(row: BallDbRow) {
  return {
    id: row.id,
    matchId: row.match_id,
    seq: Number(row.seq),
    cycleNumber: Number(row.cycle_number),
    innings: Number(row.innings),
    over: Number(row.over_number),
    ballInOver: Number(row.ball_in_over),
    legalBallIndex: Number(row.legal_ball_index),
    runs: Number(row.runs),
    batRuns: Number(row.bat_runs),
    extraRuns: Number(row.extra_runs),
    extraType: row.extra_type,
    isLegal: Boolean(row.is_legal),
    isWicket: Boolean(row.is_wicket),
    wicketType: row.wicket_type,
    dismissedPlayer: row.dismissed_player,
    striker: row.striker,
    nonStriker: row.non_striker,
    bowler: row.bowler,
    teamRuns: Number(row.team_runs),
    teamWickets: Number(row.team_wickets),
    oversDisplay: row.overs_display,
    commentary: row.commentary,
    commentarySource: row.commentary_source,
    createdAt: row.created_at,
  };
}

export function toMatchRecordState(row: MatchDbRow): MatchRecordState {
  const internal = JSON.parse(row.state_json) as MatchInternalState;
  return {
    id: row.id,
    title: row.title,
    venue: row.venue,
    format: row.format,
    maxOvers: Number(row.max_overs),
    teamA: row.team_a,
    teamB: row.team_b,
    status: row.status,
    cycleNumber: Number(row.cycle_number),
    innings: Number(row.innings),
    battingTeam: row.batting_team,
    bowlingTeam: row.bowling_team,
    runs: Number(row.runs),
    wickets: Number(row.wickets),
    legalBalls: Number(row.legal_balls),
    startedOver: Number(row.started_over),
    target: row.target !== null ? Number(row.target) : null,
    lastSeq: Number(row.last_seq),
    striker: row.striker,
    nonStriker: row.non_striker,
    bowler: row.bowler,
    internal,
  };
}

export function toPublicMatch(row: MatchDbRow) {
  const state = toMatchRecordState(row);
  const summaries = JSON.parse(row.innings_summary_json || '[]') as InningsSummaryPayload[];
  const card = state.internal.currentInningsCard;
  const activeOver = Math.min(state.maxOvers, Math.floor(state.legalBalls / 6) + 1);
  const nextPredictableOver =
    state.startedOver < activeOver ? activeOver : activeOver + 1;

  return {
    id: state.id,
    title: state.title,
    venue: state.venue,
    format: state.format,
    maxOvers: state.maxOvers,
    teamA: state.teamA,
    teamB: state.teamB,
    status: state.status,
    cycleNumber: state.cycleNumber,
    innings: state.innings,
    battingTeam: state.battingTeam,
    bowlingTeam: state.bowlingTeam,
    runs: state.runs,
    wickets: state.wickets,
    legalBalls: state.legalBalls,
    overs: formatOvers(state.legalBalls),
    currentOver: state.startedOver,
    activeOver,
    nextPredictableOver:
      nextPredictableOver <= state.maxOvers ? nextPredictableOver : null,
    runRate: calculateRunRate(state.runs, state.legalBalls),
    target: state.target,
    lastSeq: state.lastSeq,
    striker: state.striker,
    nonStriker: state.nonStriker,
    bowler: state.bowler,
    resultText: state.internal.resultText,
    inningsSummaries: summaries,
    scorecard: {
      currentInnings: card,
      completedInnings: state.internal.completedInnings,
    },
    updatedAt: row.updated_at,
  };
}

export class MatchService {
  private readonly locks = new Map<string, Promise<unknown>>();
  private hasViewersFn: (matchId: string) => boolean = () => true;

  constructor(
    private readonly db: Database,
    private readonly pubsub: PubSubAdapter,
    private readonly llm: LlmClient,
    private readonly push: PushService,
  ) {}

  public setHasViewersCheck(fn: (matchId: string) => boolean): void {
    this.hasViewersFn = fn;
  }

  private withMatchLock<T>(matchId: string, task: () => Promise<T>): Promise<T> {
    const prev = this.locks.get(matchId) ?? Promise.resolve();
    const next = prev.then(task, task);
    const cleanup = next.then(
      () => undefined,
      () => undefined,
    );
    this.locks.set(matchId, cleanup);
    return next;
  }

  public async listMatches() {
    const res = await this.db.query<MatchDbRow>(`SELECT * FROM matches ORDER BY id ASC`);
    return res.rows.map(toPublicMatch);
  }

  public async getMatchRow(matchId: string): Promise<MatchDbRow | null> {
    const res = await this.db.query<MatchDbRow>(`SELECT * FROM matches WHERE id = $1`, [matchId]);
    return res.rows[0] ?? null;
  }

  public async getPublicMatch(matchId: string) {
    const row = await this.getMatchRow(matchId);
    return row ? toPublicMatch(row) : null;
  }

  public async getBallsSince(matchId: string, sinceSeq: number) {
    const res = await this.db.query<BallDbRow>(
      `SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC`,
      [matchId, sinceSeq],
    );
    return res.rows.map(serializeBallRow);
  }

  public async getRecentBallSummaryRows(matchId: string, limit = 12) {
    const res = await this.db.query<BallDbRow>(
      `SELECT * FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT $2`,
      [matchId, limit],
    );
    return res.rows.reverse();
  }

  public async getLeaderboard(matchId: string) {
    const res = await this.db.query<{
      user_id: string;
      name: string;
      points: string | number;
      exact_hits: string | number;
      close_hits: string | number;
      total_predictions: string | number;
    }>(
      `SELECT
         u.id AS user_id,
         u.name AS name,
         COALESCE(SUM(p.points_awarded), 0) AS points,
         COALESCE(SUM(CASE WHEN p.points_awarded = 10 THEN 1 ELSE 0 END), 0) AS exact_hits,
         COALESCE(SUM(CASE WHEN p.points_awarded = 3 THEN 1 ELSE 0 END), 0) AS close_hits,
         COUNT(p.id) AS total_predictions
       FROM predictions p
       JOIN users u ON u.id = p.user_id
       WHERE p.match_id = $1
       GROUP BY u.id, u.name
       ORDER BY points DESC, exact_hits DESC, total_predictions DESC, u.name ASC
       LIMIT 50`,
      [matchId],
    );

    return res.rows.map((r, idx) => ({
      rank: idx + 1,
      userId: r.user_id,
      name: r.name,
      points: Number(r.points),
      exactHits: Number(r.exact_hits),
      closeHits: Number(r.close_hits),
      totalPredictions: Number(r.total_predictions),
    }));
  }

  public async startNextDemoCycle(matchId: string) {
    return this.withMatchLock(matchId, async () => {
      const updatedRow = await this.db.transaction(async (tx) => {
        const res = await tx.query<MatchDbRow>(`SELECT * FROM matches WHERE id = $1`, [matchId]);
        const row = res.rows[0];
        if (!row) return null;

        const nextCycle = Number(row.cycle_number) + 1;
        const fresh = createInitialMatchState({
          id: row.id,
          title: row.title,
          venue: row.venue,
          maxOvers: Number(row.max_overs),
          cycleNumber: nextCycle,
          lastSeq: Number(row.last_seq), // Keep seq strictly monotonic!
        });

        const upd = await tx.query<MatchDbRow>(
          `UPDATE matches SET
             status = $2, cycle_number = $3, innings = $4,
             batting_team = $5, bowling_team = $6, runs = $7, wickets = $8,
             legal_balls = $9, started_over = $10, target = $11, last_seq = $12,
             striker = $13, non_striker = $14, bowler = $15,
             state_json = $16, innings_summary_json = '[]', updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [
            fresh.id,
            fresh.status,
            fresh.cycleNumber,
            fresh.innings,
            fresh.battingTeam,
            fresh.bowlingTeam,
            fresh.runs,
            fresh.wickets,
            fresh.legalBalls,
            fresh.startedOver,
            fresh.target,
            fresh.lastSeq,
            fresh.striker,
            fresh.nonStriker,
            fresh.bowler,
            JSON.stringify(fresh.internal),
          ],
        );

        // Prune very old balls to bound storage while keeping plenty of recent replay history
        await tx.query(
          `DELETE FROM balls WHERE match_id = $1 AND seq <= $2`,
          [matchId, Math.max(0, fresh.lastSeq - 400)],
        );

        return upd.rows[0];
      });

      if (!updatedRow) return null;
      const pubMatch = toPublicMatch(updatedRow);
      await this.pubsub.publish(`match:${matchId}`, {
        type: 'match_reset',
        matchId,
        match: pubMatch,
      });
      return pubMatch;
    });
  }

  public async deliverBall(
    matchId: string,
    input: BallInput,
    options?: { forceAi?: boolean },
  ) {
    return this.withMatchLock(matchId, async () => {
      const result = await this.db.transaction(async (tx) => {
        const res = await tx.query<MatchDbRow>(`SELECT * FROM matches WHERE id = $1`, [matchId]);
        const row = res.rows[0];
        if (!row) {
          throw new Error('MATCH_NOT_FOUND');
        }

        let currentState = toMatchRecordState(row);
        if (currentState.status === 'completed') {
          // Automatically begin next cycle if simulated after completion
          currentState = createInitialMatchState({
            id: currentState.id,
            title: currentState.title,
            venue: currentState.venue,
            maxOvers: currentState.maxOvers,
            cycleNumber: currentState.cycleNumber + 1,
            lastSeq: currentState.lastSeq,
          });
        }

        const applied = applyBall(currentState, input);
        const b = applied.ball;
        const nextMatch = applied.nextMatch;
        const fallbackCommentary = buildFallbackCommentary(b);
        const ballId = crypto.randomUUID();

        const insertedBall = await tx.query<BallDbRow>(
          `INSERT INTO balls (
            id, match_id, seq, cycle_number, innings, over_number, ball_in_over,
            legal_ball_index, runs, bat_runs, extra_runs, extra_type, is_legal,
            is_wicket, wicket_type, dismissed_player, striker, non_striker, bowler,
            team_runs, team_wickets, overs_display, commentary, commentary_source
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7,
            $8, $9, $10, $11, $12, $13,
            $14, $15, $16, $17, $18, $19,
            $20, $21, $22, $23, 'fallback'
          ) RETURNING *`,
          [
            ballId,
            matchId,
            b.seq,
            b.cycleNumber,
            b.innings,
            b.overNumber,
            b.ballInOver,
            b.legalBallIndex,
            b.runs,
            b.batRuns,
            b.extraRuns,
            b.extraType,
            b.isLegal,
            b.isWicket,
            b.wicketType,
            b.dismissedPlayer,
            b.striker,
            b.nonStriker,
            b.bowler,
            b.teamRuns,
            b.teamWickets,
            b.oversDisplay,
            fallbackCommentary,
          ],
        );

        const updatedMatchRes = await tx.query<MatchDbRow>(
          `UPDATE matches SET
             status = $2, cycle_number = $3, innings = $4,
             batting_team = $5, bowling_team = $6, runs = $7, wickets = $8,
             legal_balls = $9, started_over = $10, target = $11, last_seq = $12,
             striker = $13, non_striker = $14, bowler = $15,
             state_json = $16, updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [
            nextMatch.id,
            nextMatch.status,
            nextMatch.cycleNumber,
            nextMatch.innings,
            nextMatch.battingTeam,
            nextMatch.bowlingTeam,
            nextMatch.runs,
            nextMatch.wickets,
            nextMatch.legalBalls,
            nextMatch.startedOver,
            nextMatch.target,
            nextMatch.lastSeq,
            nextMatch.striker,
            nextMatch.nonStriker,
            nextMatch.bowler,
            JSON.stringify(nextMatch.internal),
          ],
        );

        // Score any pending predictions when an over completes
        let scoredOverInfo: {
          innings: number;
          over: number;
          actualRuns: number;
          actualBucket: PredictionBucket;
          updatedCount: number;
        } | null = null;

        if (applied.completedOver) {
          const { innings, overNumber, totalRuns } = applied.completedOver;
          const actualBucket = getPredictionBucket(totalRuns);
          const pending = await tx.query<{ id: string; bucket: PredictionBucket }>(
            `SELECT id, bucket FROM predictions
             WHERE match_id = $1 AND cycle_number = $2 AND innings = $3 AND over_number = $4 AND status = 'pending'`,
            [matchId, nextMatch.cycleNumber, innings, overNumber],
          );

          for (const pred of pending.rows) {
            const pts = scorePrediction(pred.bucket, totalRuns);
            await tx.query(
              `UPDATE predictions
               SET actual_runs = $2, actual_bucket = $3, points_awarded = $4, status = 'scored', scored_at = NOW()
               WHERE id = $1`,
              [pred.id, totalRuns, actualBucket, pts],
            );
          }

          scoredOverInfo = {
            innings,
            over: overNumber,
            actualRuns: totalRuns,
            actualBucket,
            updatedCount: pending.rows.length,
          };
        }

        return {
          ballRow: insertedBall.rows[0],
          matchRow: updatedMatchRes.rows[0],
          applied,
          scoredOverInfo,
        };
      });

      const serializedBall = serializeBallRow(result.ballRow);
      const pubMatch = toPublicMatch(result.matchRow);

      // 1. Immediate non-blocking WebSocket fanout (<50ms)
      await this.pubsub.publish(`match:${matchId}`, {
        type: 'ball',
        matchId,
        seq: serializedBall.seq,
        ball: serializedBall,
        match: pubMatch,
      });

      // 2. Leaderboard fanout if over completed
      if (result.scoredOverInfo) {
        const leaderboard = await this.getLeaderboard(matchId);
        await this.pubsub.publish(`match:${matchId}`, {
          type: 'leaderboard',
          matchId,
          innings: result.scoredOverInfo.innings,
          over: result.scoredOverInfo.over,
          actualRuns: result.scoredOverInfo.actualRuns,
          actualBucket: result.scoredOverInfo.actualBucket,
          leaderboard,
        });
      }

      // 3. Non-blocking async AI ball commentary enrichment (skip on empty rooms to preserve free LLM quota)
      if (options?.forceAi || this.hasViewersFn(matchId)) {
        void this.enrichBallCommentaryAsync(matchId, result.applied.ball);
      }

      // 4. Non-blocking async G2 AI Innings Summary (3 highlights)
      if (result.applied.completedInnings) {
        void this.generateAndPublishInningsSummaryAsync(
          matchId,
          result.applied.completedInnings,
        );
      }

      // 5. Non-blocking Bonus Web Push for Wickets
      if (serializedBall.isWicket) {
        void this.push.notifyWicket(matchId, {
          title: `WICKET! ${serializedBall.dismissedPlayer} OUT`,
          body: `${pubMatch.battingTeam} ${serializedBall.teamRuns}/${serializedBall.teamWickets} (${serializedBall.oversDisplay} ov) — ${serializedBall.bowler} strikes!`,
          seq: serializedBall.seq,
        });
      }

      return { ball: serializedBall, match: pubMatch };
    });
  }

  private async enrichBallCommentaryAsync(
    matchId: string,
    ball: ReturnType<typeof applyBall>['ball'],
  ): Promise<void> {
    if (!this.llm.isConfigured()) return;
    try {
      const ai = await generateAiBallCommentary(this.llm, ball);
      if (ai.source !== 'ai') return;

      await this.db.query(
        `UPDATE balls SET commentary = $1, commentary_source = 'ai' WHERE match_id = $2 AND seq = $3`,
        [ai.text, matchId, ball.seq],
      );

      await this.pubsub.publish(`match:${matchId}`, {
        type: 'commentary',
        matchId,
        seq: ball.seq,
        commentary: ai.text,
        commentarySource: 'ai',
      });
    } catch {
      // Never disturb live feed if AI enrichment fails
    }
  }

  private async generateAndPublishInningsSummaryAsync(
    matchId: string,
    card: NonNullable<ReturnType<typeof applyBall>['completedInnings']>,
  ): Promise<void> {
    try {
      const summary = await generateInningsSummary(this.llm, card);
      await this.withMatchLock(matchId, async () => {
        const row = await this.getMatchRow(matchId);
        if (!row) return;
        const existing = JSON.parse(row.innings_summary_json || '[]') as InningsSummaryPayload[];
        const nextList = [
          ...existing.filter((s) => s.innings !== summary.innings),
          summary,
        ];
        await this.db.query(
          `UPDATE matches SET innings_summary_json = $2 WHERE id = $1`,
          [matchId, JSON.stringify(nextList)],
        );
      });

      await this.pubsub.publish(`match:${matchId}`, {
        type: 'innings_summary',
        matchId,
        summary: summary as unknown as Record<string, unknown>,
      });
    } catch {
      // Ignore summary errors
    }
  }
}
