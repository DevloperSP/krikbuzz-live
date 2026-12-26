import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createServerApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { createInitialMatchState } from '../../src/cricket/engine.js';

describe('G1 Multi-Instance Redis Pub/Sub Scaling', () => {
  it('fans out balls across 2 server instances via Redis and enforces single simulator leader lock', async (t) => {
    const cfg = loadConfig();
    if (!cfg.redisUrl) {
      t.skip('REDIS_URL not configured in environment');
      return;
    }

    const baseCfg = {
      ...cfg,
      databaseUrl: '',
      groqApiKey: '',
      geminiApiKey: '',
      openrouterApiKey: '',
      simulatorEnabled: false,
    };

    const instA = await createServerApp(baseCfg, {
      pgliteDir: 'memory://',
      startSimulator: false,
      port: 0,
    });
    const instB = await createServerApp(baseCfg, {
      pgliteDir: 'memory://',
      startSimulator: false,
      port: 0,
    });

    const testMatchId = `g1-test-${Date.now()}`;

    try {
      // Seed isolated test match in both instances so live production 'demo' traffic on Redis never interferes
      const initMatch = createInitialMatchState({ id: testMatchId, maxOvers: 10 });
      for (const inst of [instA, instB]) {
        await inst.db.query(
          `INSERT INTO matches (
            id, title, venue, format, max_overs, team_a, team_b, status,
            cycle_number, innings, batting_team, bowling_team, runs, wickets,
            legal_balls, started_over, target, last_seq, striker, non_striker,
            bowler, state_json, innings_summary_json
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8,
            $9, $10, $11, $12, $13, $14,
            $15, $16, $17, $18, $19, $20,
            $21, $22, '[]'
          )`,
          [
            initMatch.id,
            initMatch.title,
            initMatch.venue,
            initMatch.format,
            initMatch.maxOvers,
            initMatch.teamA,
            initMatch.teamB,
            initMatch.status,
            initMatch.cycleNumber,
            initMatch.innings,
            initMatch.battingTeam,
            initMatch.bowlingTeam,
            initMatch.runs,
            initMatch.wickets,
            initMatch.legalBalls,
            initMatch.startedOver,
            initMatch.target,
            initMatch.lastSeq,
            initMatch.striker,
            initMatch.nonStriker,
            initMatch.bowler,
            JSON.stringify(initMatch.internal),
          ],
        );
      }

      // 1. Verify distributed leader lock: only 1 instance acquires lock for the window
      const lockKey = `test:sim:lock:${Date.now()}`;
      const gotA = await instA.pubsub.tryAcquireLock(lockKey, 5000);
      const gotB = await instB.pubsub.tryAcquireLock(lockKey, 5000);
      assert.equal(gotA, true);
      assert.equal(gotB, false);

      // 2. Connect WS client 1 to Instance A and WS client 2 to Instance B
      const wsA = new WebSocket(`ws://127.0.0.1:${instA.port}/ws?matchId=${testMatchId}`);
      const wsB = new WebSocket(`ws://127.0.0.1:${instB.port}/ws?matchId=${testMatchId}`);

      await Promise.all([
        new Promise<void>((res, rej) => {
          wsA.once('open', () => res());
          wsA.once('error', rej);
        }),
        new Promise<void>((res, rej) => {
          wsB.once('open', () => res());
          wsB.once('error', rej);
        }),
      ]);

      await new Promise((r) => setTimeout(r, 150));

      const receivedPromise = new Promise<number>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error('Instance B did not receive ball via Redis')),
          4000,
        );
        wsB.on('message', (raw) => {
          const msg = JSON.parse(raw.toString()) as { type: string; seq?: number };
          if (msg.type === 'ball' && typeof msg.seq === 'number') {
            clearTimeout(timer);
            resolve(msg.seq);
          }
        });
      });

      // Deliver a ball ONLY on Instance A -> must fan out via Redis to Instance B's WS client!
      const out = await instA.matchService.deliverBall(
        testMatchId,
        { batRuns: 6 },
        { forceAi: false },
      );
      const seqOnB = await receivedPromise;

      assert.equal(seqOnB, out.ball.seq);
      assert.equal(instA.pubsub.kind, 'redis');
      assert.equal(instB.pubsub.kind, 'redis');

      wsA.close();
      wsB.close();
    } finally {
      await instA.close();
      await instB.close();
    }
  });
});
