import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBall,
  calculateRunRate,
  createInitialMatchState,
  formatOvers,
  getPredictionBucket,
  scorePrediction,
} from '../../src/cricket/engine.js';
import { moderateChatMessage } from '../../src/ai/moderation.js';
import { askMatchQuestion } from '../../src/ai/askMatch.js';
import { LlmClient } from '../../src/ai/llm.js';
import { loadConfig } from '../../src/config/env.js';

describe('Cricket Engine Unit Tests', () => {
  it('formats overs and run rate accurately for legal balls only', () => {
    assert.equal(formatOvers(0), '0.0');
    assert.equal(formatOvers(5), '0.5');
    assert.equal(formatOvers(6), '1.0');
    assert.equal(formatOvers(13), '2.1');
    assert.equal(calculateRunRate(0, 0), 0);
    assert.equal(calculateRunRate(24, 12), 12);
    assert.equal(calculateRunRate(15, 9), 10);
  });

  it('does not increment legal balls on wides or no-balls, while charging runs', () => {
    let state = createInitialMatchState({ maxOvers: 10 });
    const openers = [state.striker, state.nonStriker];

    // Wide ball (+1)
    let res = applyBall(state, { extraType: 'wide', extraRuns: 1 });
    state = res.nextMatch;
    assert.equal(state.runs, 1);
    assert.equal(state.legalBalls, 0);
    assert.equal(res.ball.oversDisplay, '0.0');
    assert.equal(res.ball.isLegal, false);
    assert.equal(state.startedOver, 1);
    assert.equal(state.striker, openers[0]);

    // No-ball with boundary 4 off bat (+5 total, legalBalls still 0)
    res = applyBall(state, { extraType: 'no_ball', batRuns: 4 });
    state = res.nextMatch;
    assert.equal(state.runs, 6);
    assert.equal(state.legalBalls, 0);
    assert.equal(res.ball.isLegal, false);
    assert.equal(state.internal.currentInningsCard.batters[openers[0]].runs, 4);
  });

  it('counts byes as legal balls without charging bowler runs', () => {
    let state = createInitialMatchState({ maxOvers: 10 });
    const bowlerName = state.bowler;
    const res = applyBall(state, { extraType: 'bye', extraRuns: 2 });
    state = res.nextMatch;
    assert.equal(state.runs, 2);
    assert.equal(state.legalBalls, 1);
    assert.equal(res.ball.isLegal, true);
    assert.equal(state.internal.currentInningsCard.bowlers[bowlerName].runs, 0);
  });

  it('rotates strike on odd runs and swaps at over completion', () => {
    let state = createInitialMatchState({ maxOvers: 10 });
    const opener1 = state.striker;
    const opener2 = state.nonStriker;

    // Ball 1: 1 run -> swap strike
    state = applyBall(state, { batRuns: 1 }).nextMatch;
    assert.equal(state.striker, opener2);
    assert.equal(state.nonStriker, opener1);

    // Balls 2..6: dots -> over ends -> swap strike back to opener1
    for (let i = 0; i < 4; i++) {
      state = applyBall(state, { batRuns: 0 }).nextMatch;
    }
    const endOver = applyBall(state, { batRuns: 0 });
    state = endOver.nextMatch;
    assert.ok(endOver.completedOver);
    assert.equal(endOver.completedOver.overNumber, 1);
    assert.equal(endOver.completedOver.totalRuns, 1);
    assert.equal(state.legalBalls, 6);
    assert.equal(state.striker, opener1);
  });

  it('transitions from innings 1 to innings 2 with target = runs + 1', () => {
    let state = createInitialMatchState({ maxOvers: 2 });
    // Bowl 12 legal balls (2 overs) scoring 24 runs
    for (let i = 0; i < 11; i++) {
      state = applyBall(state, { batRuns: 2 }).nextMatch;
    }
    const finalBall = applyBall(state, { batRuns: 2 });
    assert.ok(finalBall.completedInnings);
    assert.equal(finalBall.completedInnings.runs, 24);
    assert.equal(finalBall.nextMatch.innings, 2);
    assert.equal(finalBall.nextMatch.target, 25);
    assert.equal(finalBall.nextMatch.runs, 0);
    assert.equal(finalBall.nextMatch.startedOver, 0);
  });

  it('scores over run bucket predictions accurately (10 exact, 3 adjacent, 0 miss)', () => {
    assert.equal(getPredictionBucket(0), '0-5');
    assert.equal(getPredictionBucket(5), '0-5');
    assert.equal(getPredictionBucket(6), '6-10');
    assert.equal(getPredictionBucket(10), '6-10');
    assert.equal(getPredictionBucket(11), '11+');

    assert.equal(scorePrediction('0-5', 4), 10);
    assert.equal(scorePrediction('6-10', 4), 3);
    assert.equal(scorePrediction('11+', 4), 0);

    assert.equal(scorePrediction('6-10', 8), 10);
    assert.equal(scorePrediction('0-5', 8), 3);
    assert.equal(scorePrediction('11+', 8), 3);

    assert.equal(scorePrediction('11+', 16), 10);
    assert.equal(scorePrediction('6-10', 16), 3);
    assert.equal(scorePrediction('0-5', 16), 0);
  });
});

describe('AI Moderation & Grounding Unit Tests', () => {
  const noKeyCfg = { ...loadConfig(), groqApiKey: '', geminiApiKey: '', openrouterApiKey: '' };
  const llm = new LlmClient(noKeyCfg);

  it('allows normal cricket cheering and blocks abusive chat', async () => {
    const ok = await moderateChatMessage(llm, 'What a six! Come on Bumrah!');
    assert.equal(ok.allowed, true);

    const bad = await moderateChatMessage(llm, 'You are a fucking idiot');
    assert.equal(bad.allowed, false);
  });

  it('answers grounded match stats and refuses unrecorded questions', async () => {
    let state = createInitialMatchState({ maxOvers: 10 });
    const striker = state.striker;
    state = applyBall(state, { batRuns: 6 }).nextMatch;

    const topRes = await askMatchQuestion(llm, state, [], 'Who is the top scorer?');
    assert.equal(topRes.refused, false);
    assert.ok(topRes.answer.includes(striker));
    assert.ok(topRes.answer.includes('6'));

    const weatherRes = await askMatchQuestion(llm, state, [], 'What will the weather be tomorrow?');
    assert.equal(weatherRes.refused, true);

    const trophiesRes = await askMatchQuestion(
      llm,
      state,
      [],
      `How many IPL trophies has ${striker} won?`,
    );
    assert.equal(trophiesRes.refused, true);
  });
});
