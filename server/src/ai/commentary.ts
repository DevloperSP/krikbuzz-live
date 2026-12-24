import { AppliedBallResult, InningsCard } from '../cricket/engine.js';
import { LlmClient } from './llm.js';

type BallData = AppliedBallResult['ball'];

export function buildFallbackCommentary(ball: BallData): string {
  const score = `${ball.teamRuns}/${ball.teamWickets} (${ball.oversDisplay} ov)`;

  if (ball.isWicket) {
    const how =
      ball.wicketType === 'bowled'
        ? 'clean bowled!'
        : ball.wicketType === 'lbw'
          ? 'trapped plumb LBW!'
          : ball.wicketType === 'stumped'
            ? 'stumped in a flash!'
            : ball.wicketType === 'run_out'
              ? 'run out after a mix-up!'
              : 'caught in the deep!';
    return `WICKET! ${ball.bowler} gets ${ball.dismissedPlayer}, ${how} Score ${score}.`;
  }

  if (ball.extraType === 'wide') {
    return `${ball.bowler} sprays it down leg for ${ball.runs} wide run${ball.runs > 1 ? 's' : ''}, ${score}.`;
  }
  if (ball.extraType === 'no_ball') {
    return `No ball from ${ball.bowler}! ${ball.batRuns > 0 ? `${ball.striker} takes ${ball.batRuns} off the bat, ` : ''}${ball.runs} added, ${score}.`;
  }
  if (ball.extraType === 'bye' || ball.extraType === 'leg_bye') {
    const label = ball.extraType === 'bye' ? 'bye' : 'leg bye';
    return `${ball.runs} ${label}${ball.runs > 1 ? 's' : ''} as ${ball.striker} misses the sweep off ${ball.bowler}, ${score}.`;
  }

  if (ball.batRuns === 6) {
    return `MAXIMUM! ${ball.striker} launches ${ball.bowler} over the ropes for SIX, ${score}!`;
  }
  if (ball.batRuns === 4) {
    return `FOUR! ${ball.striker} finds the gap off ${ball.bowler} with crisp timing, ${score}.`;
  }
  if (ball.batRuns === 0) {
    return `Dot ball — ${ball.bowler} keeps ${ball.striker} quiet on a disciplined line, ${score}.`;
  }
  return `${ball.striker} works ${ball.bowler} into the gap for ${ball.batRuns} run${ball.batRuns > 1 ? 's' : ''}, ${score}.`;
}

export async function generateAiBallCommentary(
  llm: LlmClient,
  ball: BallData,
): Promise<{ text: string; source: 'ai' | 'fallback' }> {
  if (!llm.isConfigured()) {
    return { text: buildFallbackCommentary(ball), source: 'fallback' };
  }

  const ballFact = {
    over: ball.oversDisplay,
    bowler: ball.bowler,
    striker: ball.striker,
    batRuns: ball.batRuns,
    totalRunsOnBall: ball.runs,
    extraType: ball.extraType,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    dismissedPlayer: ball.dismissedPlayer,
    teamScore: `${ball.teamRuns}/${ball.teamWickets}`,
  };

  const res = await llm.complete(
    [
      {
        role: 'system',
        content:
          'You are a live cricket commentator. Write ONE vivid sentence (max 22 words) describing ONLY the delivery in the JSON. Use ONLY names and numbers from the JSON. Never invent milestones, career stats, streaks, or weather.',
      },
      {
        role: 'user',
        content: `Delivery JSON:\n${JSON.stringify(ballFact)}`,
      },
    ],
    { maxTokens: 70, temperature: 0.35, timeoutMs: 2500 },
  );

  if (!res?.text) {
    return { text: buildFallbackCommentary(ball), source: 'fallback' };
  }

  const singleLine = res.text.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim();
  if (!singleLine || singleLine.length > 220) {
    return { text: buildFallbackCommentary(ball), source: 'fallback' };
  }
  return { text: singleLine, source: 'ai' };
}

export interface InningsSummaryPayload {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  summary: string;
  highlights: string[];
  source: 'ai' | 'fallback';
}

export async function generateInningsSummary(
  llm: LlmClient,
  card: InningsCard,
): Promise<InningsSummaryPayload> {
  const batters = Object.values(card.batters).sort((a, b) => b.runs - a.runs || a.balls - b.balls);
  const bowlers = Object.values(card.bowlers).sort(
    (a, b) => b.wickets - a.wickets || a.runs - b.runs,
  );

  const topBatter = batters[0];
  const topBowler = bowlers[0];

  const overEntries = Object.entries(card.overRuns).sort((a, b) => b[1] - a[1]);
  const biggestOver = overEntries[0];

  const fallbackHighlights: string[] = [
    topBatter
      ? `${topBatter.name} led ${card.battingTeam} with ${topBatter.runs} off ${topBatter.balls} balls (${topBatter.fours}x4, ${topBatter.sixes}x6).`
      : `${card.battingTeam} finished on ${card.runs}/${card.wickets} in ${card.overs} overs.`,
    topBowler
      ? `${topBowler.name} topped the bowling chart with ${topBowler.wickets}/${topBowler.runs} in ${Math.floor(topBowler.legalBalls / 6)}.${topBowler.legalBalls % 6} overs.`
      : `${card.bowlingTeam} claimed ${card.wickets} wicket${card.wickets === 1 ? '' : 's'}.`,
    biggestOver
      ? `Over ${biggestOver[0]} was the momentum swing with ${biggestOver[1]} runs scored.`
      : `Innings run rate finished at ${card.runRate} runs per over.`,
  ];

  const fallbackSummary = `${card.battingTeam} posted ${card.runs}/${card.wickets} in ${card.overs} overs (RR ${card.runRate}).`;

  if (!llm.isConfigured()) {
    return {
      innings: card.innings,
      battingTeam: card.battingTeam,
      bowlingTeam: card.bowlingTeam,
      runs: card.runs,
      wickets: card.wickets,
      overs: card.overs,
      runRate: card.runRate,
      summary: fallbackSummary,
      highlights: fallbackHighlights,
      source: 'fallback',
    };
  }

  const facts = {
    innings: card.innings,
    battingTeam: card.battingTeam,
    bowlingTeam: card.bowlingTeam,
    totalScore: `${card.runs}/${card.wickets}`,
    overs: card.overs,
    runRate: card.runRate,
    topBatters: batters.slice(0, 3).map((b) => ({
      name: b.name,
      runs: b.runs,
      balls: b.balls,
      fours: b.fours,
      sixes: b.sixes,
    })),
    topBowlers: bowlers.slice(0, 3).map((bw) => ({
      name: bw.name,
      wickets: bw.wickets,
      runs: bw.runs,
      legalBalls: bw.legalBalls,
    })),
    biggestOver: biggestOver ? { over: Number(biggestOver[0]), runs: biggestOver[1] } : null,
  };

  const res = await llm.complete(
    [
      {
        role: 'system',
        content:
          'Summarize this cricket innings strictly from the JSON. Respond ONLY with valid JSON: {"summary": string, "highlights": [string, string, string]}. Use ONLY names and numbers present in the input.',
      },
      {
        role: 'user',
        content: JSON.stringify(facts),
      },
    ],
    { maxTokens: 240, temperature: 0.2, timeoutMs: 3500 },
  );

  if (res?.text) {
    try {
      const jsonText = res.text.replace(/```json|```/gi, '').trim();
      const parsed = JSON.parse(jsonText) as { summary?: string; highlights?: unknown };
      if (
        typeof parsed.summary === 'string' &&
        Array.isArray(parsed.highlights) &&
        parsed.highlights.length === 3 &&
        parsed.highlights.every((h) => typeof h === 'string' && h.trim().length > 0)
      ) {
        return {
          innings: card.innings,
          battingTeam: card.battingTeam,
          bowlingTeam: card.bowlingTeam,
          runs: card.runs,
          wickets: card.wickets,
          overs: card.overs,
          runRate: card.runRate,
          summary: parsed.summary.trim(),
          highlights: parsed.highlights.map((h) => String(h).trim()),
          source: 'ai',
        };
      }
    } catch {
      // Fallback below
    }
  }

  return {
    innings: card.innings,
    battingTeam: card.battingTeam,
    bowlingTeam: card.bowlingTeam,
    runs: card.runs,
    wickets: card.wickets,
    overs: card.overs,
    runRate: card.runRate,
    summary: fallbackSummary,
    highlights: fallbackHighlights,
    source: 'fallback',
  };
}
