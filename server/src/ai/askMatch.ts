import { BatterStats, BowlerStats, InningsCard, MatchRecordState } from '../cricket/engine.js';
import { LlmClient } from './llm.js';

export interface BallSummaryRow {
  seq: number;
  innings: number;
  over_number: number;
  ball_in_over: number;
  runs: number;
  bat_runs: number;
  extra_type: string | null;
  is_wicket: boolean;
  wicket_type: string | null;
  dismissed_player: string | null;
  striker: string;
  bowler: string;
  overs_display: string;
  team_runs: number;
  team_wickets: number;
}

export interface AskResult {
  answer: string;
  grounded: boolean;
  refused: boolean;
  source: 'ai' | 'deterministic';
}

const OUT_OF_SCOPE_PATTERNS = [
  /\b(weather|rain|temperature|forecast|humidity|wind)\b/i,
  /\b(career|ipl|troph(y|ies)|titles?|championships?|awards?|medals?|auction|salary|price|international|odi|test\s*match|world\s*cup|icc\s*ranking|all[- ]time|centur(y|ies)|half[- ]?centur(y|ies))\b/i,
  /\b(age|birthday|born|wife|family|net\s*worth|instagram|jersey\s*number|height|coach|captain\s+of\s+india|sponsor|broadcast)\b/i,
  /\b(next\s*match|tomorrow|schedule|tickets|ticket\s*price|tv\s*channel|umpire|referee|toss|pitch\s*report)\b/i,
  /\b(predict|will\s+(win|score|chase|lose)|chance\s+of\s+winning|probability|betting|odds|dream11|fantasy\s*price|bitcoin|stock|prime\s*minister|president|capital\s*of)\b/i,
];

function collectAllBatters(match: MatchRecordState): Array<BatterStats & { team: string; innings: number }> {
  const cards: InningsCard[] = [
    ...match.internal.completedInnings,
    match.internal.currentInningsCard,
  ];
  const seen = new Set<number>();
  const list: Array<BatterStats & { team: string; innings: number }> = [];
  for (const card of cards) {
    if (seen.has(card.innings)) continue;
    seen.add(card.innings);
    for (const b of Object.values(card.batters)) {
      if (b.balls > 0 || !b.isOut) {
        list.push({ ...b, team: card.battingTeam, innings: card.innings });
      }
    }
  }
  return list;
}

function collectAllBowlers(match: MatchRecordState): Array<BowlerStats & { team: string; innings: number }> {
  const cards: InningsCard[] = [
    ...match.internal.completedInnings,
    match.internal.currentInningsCard,
  ];
  const seen = new Set<number>();
  const list: Array<BowlerStats & { team: string; innings: number }> = [];
  for (const card of cards) {
    if (seen.has(card.innings)) continue;
    seen.add(card.innings);
    for (const bw of Object.values(card.bowlers)) {
      if (bw.legalBalls > 0 || bw.wides > 0 || bw.noBalls > 0) {
        list.push({ ...bw, team: card.bowlingTeam, innings: card.innings });
      }
    }
  }
  return list;
}

function buildMatchFactsPacket(match: MatchRecordState, recentBalls: BallSummaryRow[]) {
  const allBatters = collectAllBatters(match);
  const allBowlers = collectAllBowlers(match);

  return {
    matchId: match.id,
    title: match.title,
    venue: match.venue,
    format: match.format,
    maxOvers: match.maxOvers,
    status: match.status,
    resultText: match.internal.resultText,
    currentInnings: match.innings,
    battingTeam: match.battingTeam,
    bowlingTeam: match.bowlingTeam,
    score: `${match.runs}/${match.wickets}`,
    runs: match.runs,
    wickets: match.wickets,
    overs: match.internal.currentInningsCard.overs,
    runRate: match.internal.currentInningsCard.runRate,
    target: match.target,
    runsNeeded:
      match.target !== null ? Math.max(0, match.target - match.runs) : null,
    striker: match.striker,
    nonStriker: match.nonStriker,
    currentBowler: match.bowler,
    batters: allBatters
      .filter((b) => b.balls > 0 || b.isOut || b.name === match.striker || b.name === match.nonStriker)
      .map((b) => ({
        name: b.name,
        team: b.team,
        inn: b.innings,
        r: b.runs,
        b: b.balls,
        fours: b.fours,
        sixes: b.sixes,
        sr: b.balls > 0 ? Number(((b.runs * 100) / b.balls).toFixed(1)) : 0,
        out: b.isOut,
        howOut: b.dismissal,
      })),
    bowlers: allBowlers.map((bw) => ({
      name: bw.name,
      team: bw.team,
      inn: bw.innings,
      ov: `${Math.floor(bw.legalBalls / 6)}.${bw.legalBalls % 6}`,
      r: bw.runs,
      w: bw.wickets,
      econ: bw.legalBalls > 0 ? Number(((bw.runs * 6) / bw.legalBalls).toFixed(2)) : 0,
    })),
    fow: [
      ...match.internal.completedInnings.flatMap((c) =>
        c.fallOfWickets.map((f) => ({ inn: c.innings, ...f })),
      ),
      ...match.internal.currentInningsCard.fallOfWickets.map((f) => ({
        inn: match.innings,
        ...f,
      })),
    ],
    overRuns: match.internal.currentInningsCard.overRuns,
    recentBalls: recentBalls.slice(-4).map((b) => ({
      seq: b.seq,
      ov: b.overs_display,
      bowler: b.bowler,
      striker: b.striker,
      r: b.runs,
      extra: b.extra_type,
      w: b.is_wicket,
      score: `${b.team_runs}/${b.team_wickets}`,
    })),
  };
}

function answerDeterministically(
  question: string,
  match: MatchRecordState,
  recentBalls: BallSummaryRow[],
): AskResult {
  const q = question.toLowerCase();

  for (const pat of OUT_OF_SCOPE_PATTERNS) {
    if (pat.test(q)) {
      return {
        answer:
          'I cannot answer that because the recorded match data only includes live deliveries, scorecards, bowlers, wickets, and over totals for this match.',
        grounded: true,
        refused: true,
        source: 'deterministic',
      };
    }
  }

  const allBatters = collectAllBatters(match);
  const allBowlers = collectAllBowlers(match);

  if (/\b(top\s*scorer|highest\s*(scorer|runs)|most\s*runs|leading\s*(scorer|run))\b/i.test(q)) {
    const sorted = [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls);
    const top = sorted[0];
    if (!top) {
      return {
        answer: 'No batting runs have been recorded yet in this match.',
        grounded: true,
        refused: false,
        source: 'deterministic',
      };
    }
    const tied = sorted.filter((b) => b.runs === top.runs);
    if (tied.length > 1) {
      const names = tied.map((b) => `${b.name} (${b.runs} off ${b.balls}b)`).join(' and ');
      return {
        answer: `The joint top scorers in the recorded match data are ${names}.`,
        grounded: true,
        refused: false,
        source: 'deterministic',
      };
    }
    return {
      answer: `${top.name} (${top.team}) is the top scorer with ${top.runs} runs off ${top.balls} balls (${top.fours} fours, ${top.sixes} sixes).`,
      grounded: true,
      refused: false,
      source: 'deterministic',
    };
  }

  if (/\b(most\s*sixes|highest\s*sixes)\b/i.test(q)) {
    const sorted = [...allBatters].sort((a, b) => b.sixes - a.sixes || b.runs - a.runs);
    const top = sorted[0];
    if (!top || top.sixes === 0) {
      return {
        answer: 'No sixes have been hit yet in the recorded match data.',
        grounded: true,
        refused: false,
        source: 'deterministic',
      };
    }
    return {
      answer: `${top.name} has hit the most sixes with ${top.sixes} six${top.sixes > 1 ? 'es' : ''} (${top.runs} runs).`,
      grounded: true,
      refused: false,
      source: 'deterministic',
    };
  }

  if (/\b(best\s*bowler|top\s*bowler|most\s*wickets|leading\s*wicket)\b/i.test(q)) {
    const sorted = [...allBowlers].sort(
      (a, b) => b.wickets - a.wickets || a.runs - b.runs,
    );
    const top = sorted[0];
    if (!top) {
      return {
        answer: 'No bowling figures are recorded yet in this match.',
        grounded: true,
        refused: false,
        source: 'deterministic',
      };
    }
    const overs = `${Math.floor(top.legalBalls / 6)}.${top.legalBalls % 6}`;
    return {
      answer: `${top.name} (${top.team}) leads the bowling figures with ${top.wickets} wicket${top.wickets === 1 ? '' : 's'} for ${top.runs} runs in ${overs} overs.`,
      grounded: true,
      refused: false,
      source: 'deterministic',
    };
  }

  if (/\b(score|runs|wickets|overs|run\s*rate|target|need|chasing|who\s*is\s*batting|striker|bowler|winning|result)\b/i.test(q)) {
    const rr = match.internal.currentInningsCard.runRate;
    const chasePart =
      match.target !== null
        ? ` Target is ${match.target} (${Math.max(0, match.target - match.runs)} needed).`
        : '';
    const resultPart = match.internal.resultText ? ` Result: ${match.internal.resultText}.` : '';
    return {
      answer: `${match.battingTeam} are ${match.runs}/${match.wickets} in ${match.internal.currentInningsCard.overs} overs (RR ${rr}). Batters: ${match.striker} & ${match.nonStriker}; Bowler: ${match.bowler}.${chasePart}${resultPart}`,
      grounded: true,
      refused: false,
      source: 'deterministic',
    };
  }

  if (/\b(last\s*ball|recent|previous\s*ball)\b/i.test(q)) {
    const last = recentBalls[recentBalls.length - 1];
    if (!last) {
      return {
        answer: 'No deliveries have been bowled yet in this match.',
        grounded: true,
        refused: false,
        source: 'deterministic',
      };
    }
    return {
      answer: `Ball #${last.seq} (${last.overs_display} ov): ${last.bowler} to ${last.striker}, ${last.is_wicket ? `WICKET (${last.dismissed_player})` : `${last.runs} run(s)`}. Score: ${last.team_runs}/${last.team_wickets}.`,
      grounded: true,
      refused: false,
      source: 'deterministic',
    };
  }

  if (/\b(venue|stadium|where)\b/i.test(q)) {
    return {
      answer: `This match (${match.title}) is being played at ${match.venue}.`,
      grounded: true,
      refused: false,
      source: 'deterministic',
    };
  }

  // Check if a specific player name from the match is mentioned WITH a match-stat intent
  const asksMatchStat = /\b(score|scored|runs?|balls?|fours?|sixes|wickets?|overs?|economy|strike\s*rate|out|dismiss|how\s+(did|many)|stats?|figures?|batting|bowling)\b/i.test(
    q,
  );
  const matchedBatter = asksMatchStat
    ? allBatters.find((b) => q.includes(b.name.toLowerCase()))
    : undefined;
  if (matchedBatter) {
    return {
      answer: `${matchedBatter.name} (${matchedBatter.team}) has ${matchedBatter.runs} runs off ${matchedBatter.balls} balls (${matchedBatter.fours} fours, ${matchedBatter.sixes} sixes)${matchedBatter.isOut ? `, out (${matchedBatter.dismissal})` : ', not out'}.`,
      grounded: true,
      refused: false,
      source: 'deterministic',
    };
  }

  const matchedBowler = asksMatchStat
    ? allBowlers.find((bw) => q.includes(bw.name.toLowerCase()))
    : undefined;
  if (matchedBowler) {
    const overs = `${Math.floor(matchedBowler.legalBalls / 6)}.${matchedBowler.legalBalls % 6}`;
    return {
      answer: `${matchedBowler.name} has bowled ${overs} overs, conceding ${matchedBowler.runs} runs and taking ${matchedBowler.wickets} wicket${matchedBowler.wickets === 1 ? '' : 's'}.`,
      grounded: true,
      refused: false,
      source: 'deterministic',
    };
  }

  return {
    answer:
      'I cannot answer that from the live match data. I can only answer questions about the current score, batters, bowlers, wickets, overs, and deliveries recorded in this match.',
    grounded: true,
    refused: true,
    source: 'deterministic',
  };
}

export async function askMatchQuestion(
  llm: LlmClient,
  match: MatchRecordState,
  recentBalls: BallSummaryRow[],
  question: string,
): Promise<AskResult> {
  const cleanQuestion = question.trim();

  // Hard guardrail for out-of-scope questions before even calling LLM
  for (const pat of OUT_OF_SCOPE_PATTERNS) {
    if (pat.test(cleanQuestion)) {
      return {
        answer:
          'I cannot answer that because the recorded match data only contains live deliveries, scorecards, bowlers, wickets, and over totals for this match.',
        grounded: true,
        refused: true,
        source: 'deterministic',
      };
    }
  }

  if (!llm.isConfigured()) {
    return answerDeterministically(cleanQuestion, match, recentBalls);
  }

  const facts = buildMatchFactsPacket(match, recentBalls);

  const res = await llm.complete(
    [
      {
        role: 'system',
        content: [
          'You are Krikbuzz AI Match Analyst.',
          'STRICT RULES:',
          '1. Answer ONLY using exact facts, names, and numbers present in MATCH_DATA JSON.',
          '2. NEVER guess, estimate, extrapolate, or use outside cricket knowledge (career stats, weather, schedules, rankings, etc.).',
          '3. If the question cannot be answered strictly from MATCH_DATA JSON, refuse clearly by saying the recorded match data does not contain that information.',
          '4. Keep answers concise (1-3 sentences) and cite exact figures.',
        ].join('\n'),
      },
      {
        role: 'user',
        content: `MATCH_DATA:\n${JSON.stringify(facts)}\n\nQUESTION: ${cleanQuestion}`,
      },
    ],
    { maxTokens: 200, temperature: 0, timeoutMs: 6500, purpose: 'interactive' },
  );

  if (res?.text) {
    const answer = res.text.trim();
    const refused = /cannot answer|not contain|not available|no data|not recorded/i.test(answer);
    return {
      answer,
      grounded: true,
      refused,
      source: 'ai',
    };
  }

  return answerDeterministically(cleanQuestion, match, recentBalls);
}
