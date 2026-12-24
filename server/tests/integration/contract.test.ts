import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createServerApp, RunningServer } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';

describe('API & WebSocket Contract Integration Tests', () => {
  let srv: RunningServer;
  let baseUrl: string;
  let wsBaseUrl: string;

  before(async () => {
    const cfg = {
      ...loadConfig(),
      groqApiKey: '',
      geminiApiKey: '',
      openrouterApiKey: '',
      redisUrl: '',
      databaseUrl: '',
      simulatorEnabled: false,
    };
    srv = await createServerApp(cfg, {
      pgliteDir: 'memory://',
      startSimulator: false,
      port: 0,
    });
    baseUrl = `http://127.0.0.1:${srv.port}`;
    wsBaseUrl = `ws://127.0.0.1:${srv.port}`;
  });

  after(async () => {
    await srv.close();
  });

  it('GET /api/health returns exact { status: "ok" }', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body, { status: 'ok' });
  });

  it('enforces auth signup, login, and fan vs admin role on /simulate', async () => {
    // Signup attempts to escalate role -> server must force 'fan'
    const signupRes = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'tester@example.com',
        password: 'Password123!',
        name: 'Contract Tester',
        role: 'admin',
      }),
    });
    assert.equal(signupRes.status, 201);
    const signupBody = (await signupRes.json()) as { token: string; user: { role: string } };
    assert.ok(signupBody.token);
    assert.equal(signupBody.user.role, 'fan');

    // Unauthenticated simulate -> 401
    const unauthSim = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(unauthSim.status, 401);

    // Fan simulate -> 403
    const fanSim = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${signupBody.token}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(fanSim.status, 403);

    // Admin login & simulate -> 200
    const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'admin@krikbuzz.live',
        password: 'AdminPass123!',
      }),
    });
    assert.equal(adminLogin.status, 200);
    const adminBody = (await adminLogin.json()) as { token: string; user: { role: string } };
    assert.equal(adminBody.user.role, 'admin');

    const adminSim = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminBody.token}`,
      },
      body: JSON.stringify({ batRuns: 4 }),
    });
    assert.equal(adminSim.status, 200);
  });

  it('replays missed balls since=<seq> in strict order before live WS balls', async () => {
    const ballsRes = await fetch(`${baseUrl}/api/matches/demo/balls?since=1`);
    assert.equal(ballsRes.status, 200);
    const { balls } = (await ballsRes.json()) as { balls: Array<{ seq: number }> };
    assert.ok(balls.length >= 3);
    assert.equal(balls[0].seq, 2);

    const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@krikbuzz.live', password: 'AdminPass123!' }),
    });
    const { token: adminToken } = (await adminLogin.json()) as { token: string };

    // Connect with since=1 -> expect balls 2,3,4... then live ball
    const receivedSeqs: number[] = [];
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`${wsBaseUrl}/ws?matchId=demo&since=1`);
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error(`Timed out waiting for WS balls; got ${JSON.stringify(receivedSeqs)}`));
      }, 4000);

      let simulatedLive = false;
      ws.on('message', async (raw) => {
        const msg = JSON.parse(raw.toString()) as { type: string; seq?: number };
        if (msg.type === 'ball') {
          assert.equal(typeof msg.seq, 'number');
          receivedSeqs.push(msg.seq!);
          if (!simulatedLive && receivedSeqs.length >= balls.length) {
            simulatedLive = true;
            await fetch(`${baseUrl}/api/matches/demo/simulate`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${adminToken}`,
              },
              body: JSON.stringify({ batRuns: 6 }),
            });
          } else if (simulatedLive) {
            clearTimeout(timer);
            ws.close();
            resolve();
          }
        }
      });
      ws.on('error', reject);
    });

    // Strictly ascending with no gaps or duplicates
    assert.equal(receivedSeqs[0], 2);
    for (let i = 1; i < receivedSeqs.length; i++) {
      assert.equal(receivedSeqs[i], receivedSeqs[i - 1] + 1);
    }
  });

  it('enforces prediction locking, no double prediction, scoring, and leaderboard', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'fan@krikbuzz.live', password: 'FanPass123!' }),
    });
    const { token: fanToken } = (await loginRes.json()) as { token: string };

    const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@krikbuzz.live', password: 'AdminPass123!' }),
    });
    const { token: adminToken } = (await adminLogin.json()) as { token: string };

    // Over 1 has already started -> predicting Over 1 must fail with 409
    const lockedRes = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: 1, over: 1, bucket: '6-10' }),
    });
    assert.equal(lockedRes.status, 409);

    // Predict Over 2 as '6-10' -> 201
    const okPred = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '6-10' }),
    });
    assert.equal(okPred.status, 201);

    // Duplicate prediction for Over 2 -> 409
    const dupPred = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '0-5' }),
    });
    assert.equal(dupPred.status, 409);

    // Finish Over 1 (1 ball remaining) and bowl 6 balls of 1 run each in Over 2 (total 6 runs -> '6-10' exact +10 pts!)
    await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ batRuns: 0 }),
    });
    for (let i = 0; i < 6; i++) {
      await fetch(`${baseUrl}/api/matches/demo/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ batRuns: 1 }),
      });
    }

    const lbRes = await fetch(`${baseUrl}/api/matches/demo/leaderboard`);
    assert.equal(lbRes.status, 200);
    const { leaderboard } = (await lbRes.json()) as {
      leaderboard: Array<{ name: string; points: number; exactHits: number }>;
    };
    assert.ok(leaderboard.length >= 1);
    assert.equal(leaderboard[0].points, 10);
    assert.equal(leaderboard[0].exactHits, 1);
  });

  it('enforces fan chat moderation (422) and rate limit (5 per 10s -> 429)', async () => {
    const signup = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'chatter@example.com',
        password: 'Password123!',
        name: 'Chatter Fan',
      }),
    });
    const { token } = (await signup.json()) as { token: string };

    // Abusive message -> 422
    const badRes = await fetch(`${baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ text: 'You are a fucking idiot' }),
    });
    assert.equal(badRes.status, 422);

    // 5 clean messages succeed (201) -> 6th hits rate limit (429)
    for (let i = 1; i <= 5; i++) {
      const ok = await fetch(`${baseUrl}/api/matches/demo/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ text: `Great shot #${i}!` }),
      });
      assert.equal(ok.status, 201);
    }

    const limited = await fetch(`${baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ text: 'Message 6 too fast' }),
    });
    assert.equal(limited.status, 429);
  });

  it('answers Ask the Match from stored stats and refuses unknown queries', async () => {
    const q1 = await fetch(`${baseUrl}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Who is the top scorer?' }),
    });
    assert.equal(q1.status, 200);
    const a1 = (await q1.json()) as { answer: string; refused: boolean };
    assert.equal(a1.refused, false);
    assert.ok(a1.answer.length > 10);

    const q2 = await fetch(`${baseUrl}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'What is the weather forecast tomorrow?' }),
    });
    assert.equal(q2.status, 200);
    const a2 = (await q2.json()) as { answer: string; refused: boolean };
    assert.equal(a2.refused, true);
  });
});
