import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Database } from './index.js';
import { AppConfig } from '../config/env.js';
import { applyBall, BallInput, createInitialMatchState, MatchRecordState } from '../cricket/engine.js';

export async function seedDatabase(db: Database, cfg: AppConfig): Promise<void> {
  // Seed admin & fan demo accounts idempotently
  const adminHash = await bcrypt.hash(cfg.demoAdminPassword, 10);
  const fanHash = await bcrypt.hash(cfg.demoFanPassword, 10);

  await db.query(
    `INSERT INTO users (id, email, name, password_hash, role)
     VALUES ($1, $2, $3, $4, 'admin')
     ON CONFLICT (email) DO NOTHING`,
    [crypto.randomUUID(), cfg.demoAdminEmail, 'Match Director (Admin)', adminHash],
  );

  await db.query(
    `INSERT INTO users (id, email, name, password_hash, role)
     VALUES ($1, $2, $3, $4, 'fan')
     ON CONFLICT (email) DO NOTHING`,
    [crypto.randomUUID(), cfg.demoFanEmail, 'Aarav (Demo Fan)', fanHash],
  );

  // Seed always-live 'demo' match if missing
  const existing = await db.query<{ id: string }>(`SELECT id FROM matches WHERE id = 'demo'`);
  if (existing.rows.length > 0) {
    return;
  }

  let state: MatchRecordState = createInitialMatchState({
    id: 'demo',
    maxOvers: cfg.matchOvers,
    cycleNumber: 1,
    lastSeq: 0,
  });

  // Seed 3 crisp opening balls so the scorecard & ?since=0 feed are immediately alive
  const openingDeliveries: BallInput[] = [
    { batRuns: 1 },
    { batRuns: 4 },
    { batRuns: 0 },
  ];

  const seededBalls: Array<{
    id: string;
    seq: number;
    cycleNumber: number;
    innings: number;
    overNumber: number;
    ballInOver: number;
    legalBallIndex: number;
    runs: number;
    batRuns: number;
    extraRuns: number;
    extraType: string | null;
    isLegal: boolean;
    isWicket: boolean;
    wicketType: string | null;
    dismissedPlayer: string | null;
    striker: string;
    nonStriker: string;
    bowler: string;
    teamRuns: number;
    teamWickets: number;
    oversDisplay: string;
    commentary: string;
  }> = [];

  for (const delivery of openingDeliveries) {
    const applied = applyBall(state, delivery);
    state = applied.nextMatch;
    const b = applied.ball;
    const comm =
      b.batRuns === 4
        ? `${b.bowler} to ${b.striker}, FOUR! Crisp drive through the covers, ${b.teamRuns}/${b.teamWickets} (${b.oversDisplay}).`
        : b.runs === 0
          ? `${b.bowler} to ${b.striker}, dot ball on a tight off-stump line, ${b.teamRuns}/${b.teamWickets}.`
          : `${b.bowler} to ${b.striker}, ${b.runs} run tucked into the leg side, ${b.teamRuns}/${b.teamWickets}.`;

    seededBalls.push({
      id: crypto.randomUUID(),
      ...b,
      commentary: comm,
    });
  }

  await db.transaction(async (tx) => {
    await tx.query(
      `INSERT INTO matches (
        id, title, venue, format, max_overs, team_a, team_b, status,
        cycle_number, innings, batting_team, bowling_team, runs, wickets,
        legal_balls, started_over, target, last_seq, striker, non_striker,
        bowler, state_json, innings_summary_json
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8,
        $9, $10, $11, $12, $13, $14,
        $15, $16, $17, $18, $19, $20,
        $21, $22, $23
      )`,
      [
        state.id,
        state.title,
        state.venue,
        state.format,
        state.maxOvers,
        state.teamA,
        state.teamB,
        state.status,
        state.cycleNumber,
        state.innings,
        state.battingTeam,
        state.bowlingTeam,
        state.runs,
        state.wickets,
        state.legalBalls,
        state.startedOver,
        state.target,
        state.lastSeq,
        state.striker,
        state.nonStriker,
        state.bowler,
        JSON.stringify(state.internal),
        '[]',
      ],
    );

    for (const b of seededBalls) {
      await tx.query(
        `INSERT INTO balls (
          id, match_id, seq, cycle_number, innings, over_number, ball_in_over,
          legal_ball_index, runs, bat_runs, extra_runs, extra_type, is_legal,
          is_wicket, wicket_type, dismissed_player, striker, non_striker, bowler,
          team_runs, team_wickets, overs_display, commentary, commentary_source
        ) VALUES (
          $1, 'demo', $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11, $12,
          $13, $14, $15, $16, $17, $18,
          $19, $20, $21, $22, 'fallback'
        )`,
        [
          b.id,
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
          b.commentary,
        ],
      );
    }
  });
}
