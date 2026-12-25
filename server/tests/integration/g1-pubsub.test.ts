import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createServerApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';

describe('G1 Multi-Instance Redis Pub/Sub Scaling', () => {
  it('fans out balls across 2 server instances via Redis and enforces single simulator leader lock', async (t) => {
    const cfg = loadConfig();
    if (!cfg.redisUrl) {
      t.skip('REDIS_URL not configured in environment');
      return;
    }

    // Use isolated memory PGlite per instance while sharing live Redis Pub/Sub channel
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

    try {
      // 1. Verify distributed leader lock: only 1 instance acquires lock for the window
      const lockKey = `test:sim:lock:${Date.now()}`;
      const gotA = await instA.pubsub.tryAcquireLock(lockKey, 5000);
      const gotB = await instB.pubsub.tryAcquireLock(lockKey, 5000);
      assert.equal(gotA, true);
      assert.equal(gotB, false);

      // 2. Connect WS client 1 to Instance A and WS client 2 to Instance B
      const receivedB: number[] = [];
      const wsA = new WebSocket(`ws://127.0.0.1:${instA.port}/ws?matchId=demo`);
      const wsB = new WebSocket(`ws://127.0.0.1:${instB.port}/ws?matchId=demo`);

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

      // Wait for snapshot handshake to finish on both
      await new Promise((r) => setTimeout(r, 150));

      const receivedPromise = new Promise<number>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Instance B did not receive ball via Redis')), 3000);
        wsB.on('message', (raw) => {
          const msg = JSON.parse(raw.toString()) as { type: string; seq?: number };
          if (msg.type === 'ball' && typeof msg.seq === 'number') {
            receivedB.push(msg.seq);
            clearTimeout(timer);
            resolve(msg.seq);
          }
        });
      });

      // Deliver a ball ONLY on Instance A -> must fan out via Redis to Instance B's WS client!
      const out = await instA.matchService.deliverBall('demo', { batRuns: 6 }, { forceAi: false });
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
