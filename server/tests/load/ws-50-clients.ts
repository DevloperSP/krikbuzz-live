import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createServerApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';

async function run50ClientStressTest() {
  const targetArg = process.argv.find((a) => a.startsWith('--url='));
  const externalBase = targetArg ? targetArg.slice('--url='.length).replace(/\/$/, '') : null;

  let localServer: Awaited<ReturnType<typeof createServerApp>> | null = null;
  let baseUrl = externalBase || '';

  if (!externalBase) {
    const cfg = {
      ...loadConfig(),
      groqApiKey: '',
      geminiApiKey: '',
      openrouterApiKey: '',
      redisUrl: '',
      databaseUrl: '',
      simulatorEnabled: false,
    };
    localServer = await createServerApp(cfg, {
      pgliteDir: 'memory://',
      startSimulator: false,
      port: 0,
    });
    baseUrl = `http://127.0.0.1:${localServer.port}`;
  }

  const wsUrl = baseUrl.replace(/^http/, 'ws') + '/ws?matchId=demo';
  const CLIENT_COUNT = 50;

  try {
    // Get admin token if running locally to trigger exact timed deliveries
    let adminToken = '';
    if (localServer) {
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin@krikbuzz.live', password: 'AdminPass123!' }),
      });
      const data = (await loginRes.json()) as { token: string };
      adminToken = data.token;
    }

    const matchRes = await fetch(`${baseUrl}/api/matches/demo`);
    const { match } = (await matchRes.json()) as { match: { lastSeq: number } };
    const startSeq = match.lastSeq;

    // Connect 50 concurrent WS clients
    const sockets: WebSocket[] = [];
    const receivedByClient = new Map<number, Map<number, number>>();

    await Promise.all(
      Array.from({ length: CLIENT_COUNT }, (_, idx) => {
        receivedByClient.set(idx, new Map());
        return new Promise<void>((resolve, reject) => {
          const ws = new WebSocket(wsUrl);
          sockets.push(ws);
          ws.on('open', () => resolve());
          ws.on('error', reject);
          ws.on('message', (raw) => {
            const msg = JSON.parse(raw.toString()) as { type: string; seq?: number };
            if (msg.type === 'ball' && typeof msg.seq === 'number') {
              receivedByClient.get(idx)!.set(msg.seq, Date.now());
            }
          });
        });
      }),
    );

    console.log(`[load-test] Connected ${CLIENT_COUNT} concurrent WebSocket clients`);

    const emitTimes = new Map<number, number>();
    const BALLS_TO_TEST = 5;

    if (localServer) {
      for (let i = 0; i < BALLS_TO_TEST; i++) {
        const t0 = Date.now();
        const simRes = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ batRuns: (i % 4) + 1 }),
        });
        const simData = (await simRes.json()) as { ball: { seq: number } };
        emitTimes.set(simData.ball.seq, t0);
        await new Promise((r) => setTimeout(r, 80));
      }
    } else {
      // Wait for at least 3 live simulator ticks on external URL
      await new Promise((r) => setTimeout(r, 10000));
    }

    // Wait briefly for all 50 sockets to drain
    await new Promise((r) => setTimeout(r, 400));

    // Verify every client received all emitted balls within < 1000ms
    const latencies: number[] = [];
    for (const [seq, t0] of emitTimes.entries()) {
      for (let idx = 0; idx < CLIENT_COUNT; idx++) {
        const tRecv = receivedByClient.get(idx)!.get(seq);
        assert.ok(tRecv !== undefined, `Client ${idx} missed ball seq=${seq}`);
        const delta = Math.max(0, tRecv - t0);
        latencies.push(delta);
        assert.ok(delta < 1000, `Client ${idx} latency ${delta}ms exceeded 1000ms`);
      }
    }

    if (latencies.length > 0) {
      latencies.sort((a, b) => a - b);
      const p95 = latencies[Math.floor(latencies.length * 0.95)];
      const max = latencies[latencies.length - 1];
      console.log(
        `[load-test] 50-client fanout verified across ${latencies.length} deliveries: p95=${p95}ms, max=${max}ms (< 1000ms SLA)`,
      );
    }

    // Test reconnect replay: disconnect 10 clients, trigger 3 balls, reconnect with since=lastSeenSeq
    const lastSeenSeq = startSeq + BALLS_TO_TEST;
    for (let idx = 0; idx < 10; idx++) {
      sockets[idx].close();
    }
    await new Promise((r) => setTimeout(r, 100));

    if (localServer) {
      for (let i = 0; i < 3; i++) {
        await fetch(`${baseUrl}/api/matches/demo/simulate`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ batRuns: 2 }),
        });
      }
    }

    const replayedSeqs: number[][] = await Promise.all(
      Array.from({ length: 10 }, () => {
        return new Promise<number[]>((resolve, reject) => {
          const seqs: number[] = [];
          const ws = new WebSocket(`${wsUrl}&since=${lastSeenSeq}`);
          const timer = setTimeout(() => {
            ws.close();
            resolve(seqs);
          }, 800);
          ws.on('message', (raw) => {
            const msg = JSON.parse(raw.toString()) as { type: string; seq?: number };
            if (msg.type === 'ball' && typeof msg.seq === 'number') {
              seqs.push(msg.seq);
              if (seqs.length >= 3) {
                clearTimeout(timer);
                ws.close();
                resolve(seqs);
              }
            }
          });
          ws.on('error', reject);
        });
      }),
    );

    for (let idx = 0; idx < 10; idx++) {
      assert.deepEqual(replayedSeqs[idx], [lastSeenSeq + 1, lastSeenSeq + 2, lastSeenSeq + 3]);
    }
    console.log(`[load-test] Reconnect replay verified for 10 clients (missed balls [1..3] delivered in exact order)`);

    for (let idx = 10; idx < sockets.length; idx++) {
      sockets[idx].close();
    }
  } finally {
    if (localServer) {
      await localServer.close();
    }
  }
}

run50ClientStressTest().catch((err) => {
  console.error('[load-test] FAILED:', err);
  process.exit(1);
});
