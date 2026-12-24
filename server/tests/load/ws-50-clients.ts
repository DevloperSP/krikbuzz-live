import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createServerApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';

async function wait(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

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

    const matchesRes = await fetch(`${baseUrl}/api/matches`);
    assert.equal(matchesRes.status, 200, `GET ${baseUrl}/api/matches failed`);
    const matchesData = (await matchesRes.json()) as {
      matches: Array<{ id: string; lastSeq?: number }>;
    };
    const demoMatch = matchesData.matches.find((m) => m.id === 'demo') ?? matchesData.matches[0];
    assert.ok(demoMatch, 'No demo match found');

    const startSeq = Number(demoMatch.lastSeq ?? 0);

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

    console.log(`[load-test] Connected ${CLIENT_COUNT} concurrent WebSocket clients to ${baseUrl}`);

    const emitTimes = new Map<number, number>();
    let observedLiveSeqs: number[] = [];

    if (localServer) {
      const BALLS_TO_TEST = 5;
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
        observedLiveSeqs.push(simData.ball.seq);
        await wait(80);
      }
    } else {
      // Wait for at least 2 live simulator ticks on the deployed server (max 15s)
      const deadline = Date.now() + 15000;
      while (Date.now() < deadline) {
        const client0Seqs = Array.from(receivedByClient.get(0)!.keys()).filter((s) => s > startSeq);
        if (client0Seqs.length >= 2) {
          observedLiveSeqs = client0Seqs.sort((a, b) => a - b);
          break;
        }
        await wait(300);
      }
      assert.ok(
        observedLiveSeqs.length >= 2,
        `Expected >= 2 live simulator balls within 15s on ${baseUrl}, got ${observedLiveSeqs.length}`,
      );
    }

    await wait(500);

    // Verify every client received all observed live balls, and within < 1000ms spread
    const latencies: number[] = [];
    for (const seq of observedLiveSeqs) {
      const recvTimes: number[] = [];
      for (let idx = 0; idx < CLIENT_COUNT; idx++) {
        const tRecv = receivedByClient.get(idx)!.get(seq);
        assert.ok(tRecv !== undefined, `Client ${idx} missed live ball seq=${seq}`);
        recvTimes.push(tRecv);
      }
      const baseline = emitTimes.get(seq) ?? Math.min(...recvTimes);
      for (const tRecv of recvTimes) {
        const delta = Math.max(0, tRecv - baseline);
        latencies.push(delta);
        assert.ok(delta < 1000, `Fanout spread/latency ${delta}ms exceeded 1000ms for seq=${seq}`);
      }
    }

    latencies.sort((a, b) => a - b);
    const p95 = latencies[Math.floor(latencies.length * 0.95)];
    const max = latencies[latencies.length - 1];
    console.log(
      `[load-test] 50-client fanout verified across ${observedLiveSeqs.length} balls (${latencies.length} deliveries): p95=${p95}ms, max=${max}ms (< 1000ms SLA)`,
    );

    // Reconnect replay test: disconnect 10 clients, wait/trigger missed balls, reconnect with since=lastSeenSeq
    const lastSeenSeq = observedLiveSeqs[observedLiveSeqs.length - 1];
    for (let idx = 0; idx < 10; idx++) {
      sockets[idx].close();
    }
    await wait(150);

    let expectedMissedCount = 0;
    if (localServer) {
      expectedMissedCount = 3;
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
    } else {
      // Wait up to 12s for >= 2 new live balls while 10 clients are offline
      const deadline = Date.now() + 12000;
      while (Date.now() < deadline) {
        const res = await fetch(`${baseUrl}/api/matches/demo/balls?since=${lastSeenSeq}`);
        const data = (await res.json()) as { balls: Array<{ seq: number }> };
        if (data.balls.length >= 2) {
          expectedMissedCount = data.balls.length;
          break;
        }
        await wait(500);
      }
      assert.ok(expectedMissedCount >= 2, 'Expected >= 2 missed balls during offline window');
    }

    const expectedRes = await fetch(`${baseUrl}/api/matches/demo/balls?since=${lastSeenSeq}`);
    const expectedData = (await expectedRes.json()) as { balls: Array<{ seq: number }> };
    const expectedSeqs = expectedData.balls.map((b) => b.seq);
    assert.ok(expectedSeqs.length >= 2);

    const replayedSeqs: number[][] = await Promise.all(
      Array.from({ length: 10 }, () => {
        return new Promise<number[]>((resolve, reject) => {
          const seqs: number[] = [];
          const ws = new WebSocket(`${wsUrl}&since=${lastSeenSeq}`);
          const timer = setTimeout(() => {
            ws.close();
            resolve(seqs);
          }, 1500);
          ws.on('message', (raw) => {
            const msg = JSON.parse(raw.toString()) as { type: string; seq?: number };
            if (msg.type === 'ball' && typeof msg.seq === 'number') {
              seqs.push(msg.seq);
              if (seqs.length >= expectedSeqs.length) {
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
      assert.deepEqual(
        replayedSeqs[idx].slice(0, expectedSeqs.length),
        expectedSeqs,
        `Client ${idx} replay mismatch`,
      );
    }
    console.log(
      `[load-test] Reconnect replay verified for 10 clients (missed seqs [${expectedSeqs.join(', ')}] delivered in exact order)`,
    );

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
