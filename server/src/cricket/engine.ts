import { DEMO_TEAMS, TeamRoster } from './teams.js';

export type ExtraType = 'wide' | 'no_ball' | 'bye' | 'leg_bye' | null;
export type WicketType = 'bowled' | 'caught' | 'lbw' | 'run_out' | 'stumped' | null;
export type PredictionBucket = '0-5' | '6-10' | '11+';

export const PREDICTION_BUCKETS: PredictionBucket[] = ['0-5', '6-10', '11+'];

export interface BatterStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  isOut: boolean;
  dismissal: string | null;
  order: number;
}

export interface BowlerStats {
  name: string;
  legalBalls: number;
  runs: number;
  wickets: number;
  wides: number;
  noBalls: number;
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  overs: string;
  player: string;
  bowler: string;
  wicketType: string;
}

export interface InningsCard {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  batters: Record<string, BatterStats>;
  bowlers: Record<string, BowlerStats>;
  fallOfWickets: FallOfWicket[];
  overRuns: Record<string, number>; // key = String(overNumber)
}

export interface MatchInternalState {
  teamARoster: TeamRoster;
  teamBRoster: TeamRoster;
  nextBatterIndex: number;
  lastBowlerName: string | null;
  currentInningsCard: InningsCard;
  completedInnings: InningsCard[];
  resultText: string | null;
}

export interface MatchRecordState {
  id: string;
  title: string;
  venue: string;
  format: string;
  maxOvers: number;
  teamA: string;
  teamB: string;
  status: 'live' | 'innings_break' | 'completed';
  cycleNumber: number;
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  startedOver: number;
  target: number | null;
  lastSeq: number;
  striker: string;
  nonStriker: string;
  bowler: string;
  internal: MatchInternalState;
}

export interface BallInput {
  batRuns?: number;
  extraType?: ExtraType;
  extraRuns?: number;
  isWicket?: boolean;
  wicketType?: WicketType;
}

export interface AppliedBallResult {
  nextMatch: MatchRecordState;
  ball: {
    seq: number;
    cycleNumber: number;
    innings: number;
    overNumber: number;
    ballInOver: number;
    legalBallIndex: number;
    runs: number;
    batRuns: number;
    extraRuns: number;
    extraType: ExtraType;
    isLegal: boolean;
    isWicket: boolean;
    wicketType: WicketType;
    dismissedPlayer: string | null;
    striker: string;
    nonStriker: string;
    bowler: string;
    teamRuns: number;
    teamWickets: number;
    oversDisplay: string;
  };
  completedOver: { innings: number; overNumber: number; totalRuns: number } | null;
  completedInnings: InningsCard | null;
  matchFinished: boolean;
}

export function formatOvers(legalBalls: number): string {
  const safe = Math.max(0, Math.floor(legalBalls));
  return `${Math.floor(safe / 6)}.${safe % 6}`;
}

export function calculateRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function getPredictionBucket(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predicted: PredictionBucket, actualRuns: number): number {
  const actualBucket = getPredictionBucket(actualRuns);
  const diff = Math.abs(
    PREDICTION_BUCKETS.indexOf(predicted) - PREDICTION_BUCKETS.indexOf(actualBucket),
  );
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

function makeInningsCard(
  innings: number,
  battingRoster: TeamRoster,
  bowlingRoster: TeamRoster,
): InningsCard {
  const opener1 = battingRoster.batters[0];
  const opener2 = battingRoster.batters[1];
  const openingBowler = bowlingRoster.bowlers[0];

  return {
    innings,
    battingTeam: battingRoster.name,
    bowlingTeam: bowlingRoster.name,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: '0.0',
    runRate: 0,
    batters: {
      [opener1]: {
        name: opener1,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
        dismissal: null,
        order: 1,
      },
      [opener2]: {
        name: opener2,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
        dismissal: null,
        order: 2,
      },
    },
    bowlers: {
      [openingBowler]: {
        name: openingBowler,
        legalBalls: 0,
        runs: 0,
        wickets: 0,
        wides: 0,
        noBalls: 0,
      },
    },
    fallOfWickets: [],
    overRuns: {},
  };
}

export function createInitialMatchState(options?: {
  id?: string;
  title?: string;
  venue?: string;
  maxOvers?: number;
  cycleNumber?: number;
  lastSeq?: number;
}): MatchRecordState {
  const maxOvers = options?.maxOvers ?? 10;
  const teamA = DEMO_TEAMS.teamA;
  const teamB = DEMO_TEAMS.teamB;
  const card = makeInningsCard(1, teamA, teamB);

  return {
    id: options?.id ?? 'demo',
    title: options?.title ?? `${teamA.shortName} vs ${teamB.shortName} — Live T${maxOvers} Clash`,
    venue: options?.venue ?? 'Wankhede Stadium, Mumbai',
    format: `T${maxOvers}`,
    maxOvers,
    teamA: teamA.name,
    teamB: teamB.name,
    status: 'live',
    cycleNumber: options?.cycleNumber ?? 1,
    innings: 1,
    battingTeam: teamA.name,
    bowlingTeam: teamB.name,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    startedOver: 0,
    target: null,
    lastSeq: options?.lastSeq ?? 0,
    striker: teamA.batters[0],
    nonStriker: teamA.batters[1],
    bowler: teamB.bowlers[0],
    internal: {
      teamARoster: teamA,
      teamBRoster: teamB,
      nextBatterIndex: 2,
      lastBowlerName: null,
      currentInningsCard: card,
      completedInnings: [],
      resultText: null,
    },
  };
}

function cloneState(state: MatchRecordState): MatchRecordState {
  return structuredClone(state);
}

function getRosterForTeam(internal: MatchInternalState, teamName: string): TeamRoster {
  return internal.teamARoster.name === teamName ? internal.teamARoster : internal.teamBRoster;
}

function ensureBowler(card: InningsCard, bowlerName: string): BowlerStats {
  if (!card.bowlers[bowlerName]) {
    card.bowlers[bowlerName] = {
      name: bowlerName,
      legalBalls: 0,
      runs: 0,
      wickets: 0,
      wides: 0,
      noBalls: 0,
    };
  }
  return card.bowlers[bowlerName];
}

function pickNextBowler(
  bowlingRoster: TeamRoster,
  currentBowler: string,
  nextOverNumber: number,
): string {
  const pool = bowlingRoster.bowlers;
  const startIdx = (nextOverNumber - 1) % pool.length;
  for (let i = 0; i < pool.length; i++) {
    const candidate = pool[(startIdx + i) % pool.length];
    if (candidate !== currentBowler) {
      return candidate;
    }
  }
  return pool[0];
}

function formatDismissal(wicketType: WicketType, bowler: string): string {
  switch (wicketType) {
    case 'bowled':
      return `b ${bowler}`;
    case 'lbw':
      return `lbw b ${bowler}`;
    case 'stumped':
      return `st wk b ${bowler}`;
    case 'run_out':
      return 'run out';
    case 'caught':
    default:
      return `c fielder b ${bowler}`;
  }
}

export function applyBall(current: MatchRecordState, input: BallInput): AppliedBallResult {
  const next = cloneState(current);
  const card = next.internal.currentInningsCard;
  const extraType: ExtraType = input.extraType ?? null;

  const isLegal = extraType !== 'wide' && extraType !== 'no_ball';
  let batRuns = 0;
  let extraRuns = 0;

  if (extraType === 'wide') {
    extraRuns = Math.max(1, input.extraRuns ?? 1);
    batRuns = 0;
  } else if (extraType === 'no_ball') {
    extraRuns = Math.max(1, input.extraRuns ?? 1);
    batRuns = Math.max(0, Math.min(6, input.batRuns ?? 0));
  } else if (extraType === 'bye' || extraType === 'leg_bye') {
    extraRuns = Math.max(1, Math.min(4, input.extraRuns ?? 1));
    batRuns = 0;
  } else {
    batRuns = Math.max(0, Math.min(6, input.batRuns ?? 0));
  }

  const totalBallRuns = batRuns + extraRuns;
  const currentOverNumber = Math.floor(next.legalBalls / 6) + 1;
  const ballInOver = (next.legalBalls % 6) + 1;

  // Mark this over as started for prediction locking
  next.startedOver = Math.max(next.startedOver, currentOverNumber);

  // Delivery participants (before any strike swap or wicket replacement)
  const facingStriker = next.striker;
  const facingNonStriker = next.nonStriker;
  const currentBowler = next.bowler;

  const strikerStats = card.batters[facingStriker];
  const bowlerStats = ensureBowler(card, currentBowler);

  // Update team totals
  next.runs += totalBallRuns;
  card.runs = next.runs;

  if (isLegal) {
    next.legalBalls += 1;
    card.legalBalls = next.legalBalls;
    bowlerStats.legalBalls += 1;
  }

  // Update batter & bowler stats
  if (extraType === 'wide') {
    bowlerStats.wides += 1;
    bowlerStats.runs += totalBallRuns;
  } else if (extraType === 'no_ball') {
    bowlerStats.noBalls += 1;
    bowlerStats.runs += totalBallRuns;
    strikerStats.balls += 1;
    strikerStats.runs += batRuns;
    if (batRuns === 4) strikerStats.fours += 1;
    if (batRuns === 6) strikerStats.sixes += 1;
  } else if (extraType === 'bye' || extraType === 'leg_bye') {
    strikerStats.balls += 1;
    // Byes and leg-byes do not count against bowler runs
  } else {
    strikerStats.balls += 1;
    strikerStats.runs += batRuns;
    if (batRuns === 4) strikerStats.fours += 1;
    if (batRuns === 6) strikerStats.sixes += 1;
    bowlerStats.runs += batRuns;
  }

  // Track over runs
  const overKey = String(currentOverNumber);
  card.overRuns[overKey] = (card.overRuns[overKey] ?? 0) + totalBallRuns;

  // Wicket handling (cannot be bowled/caught off a wide except stumped/run_out; keep valid)
  const isWicket = Boolean(input.isWicket) && extraType !== 'no_ball';
  const wicketType: WicketType = isWicket ? (input.wicketType ?? 'caught') : null;
  let dismissedPlayer: string | null = null;

  if (isWicket) {
    next.wickets += 1;
    card.wickets = next.wickets;
    dismissedPlayer = facingStriker;
    strikerStats.isOut = true;
    strikerStats.dismissal = formatDismissal(wicketType, currentBowler);

    if (wicketType !== 'run_out') {
      bowlerStats.wickets += 1;
    }

    card.fallOfWickets.push({
      wicketNumber: next.wickets,
      score: next.runs,
      overs: formatOvers(next.legalBalls),
      player: dismissedPlayer,
      bowler: currentBowler,
      wicketType: wicketType ?? 'caught',
    });
  }

  const oversDisplay = formatOvers(next.legalBalls);
  card.overs = oversDisplay;
  card.runRate = calculateRunRate(next.runs, next.legalBalls);

  // Increment monotonic sequence number
  next.lastSeq += 1;
  const seq = next.lastSeq;

  const ballRecord = {
    seq,
    cycleNumber: next.cycleNumber,
    innings: next.innings,
    overNumber: currentOverNumber,
    ballInOver,
    legalBallIndex: next.legalBalls,
    runs: totalBallRuns,
    batRuns,
    extraRuns,
    extraType,
    isLegal,
    isWicket,
    wicketType,
    dismissedPlayer,
    striker: facingStriker,
    nonStriker: facingNonStriker,
    bowler: currentBowler,
    teamRuns: next.runs,
    teamWickets: next.wickets,
    oversDisplay,
  };

  // Determine strike rotation & next batter
  const runsForCross =
    extraType === 'wide' ? Math.max(0, extraRuns - 1) : extraType === 'no_ball' ? batRuns : totalBallRuns;

  if (isWicket) {
    const battingRoster = getRosterForTeam(next.internal, next.battingTeam);
    if (next.wickets < 10 && next.internal.nextBatterIndex < battingRoster.batters.length) {
      const incoming = battingRoster.batters[next.internal.nextBatterIndex];
      next.internal.nextBatterIndex += 1;
      card.batters[incoming] = {
        name: incoming,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
        dismissal: null,
        order: next.internal.nextBatterIndex,
      };
      next.striker = incoming;
    }
  } else if (runsForCross % 2 === 1) {
    const tmp = next.striker;
    next.striker = next.nonStriker;
    next.nonStriker = tmp;
  }

  // Check over completion
  const overFinished = isLegal && next.legalBalls % 6 === 0;
  let completedOver: AppliedBallResult['completedOver'] = null;
  if (overFinished) {
    completedOver = {
      innings: next.innings,
      overNumber: currentOverNumber,
      totalRuns: card.overRuns[overKey] ?? 0,
    };
  }

  // Check innings / match completion
  const maxLegalBalls = next.maxOvers * 6;
  const allOut = next.wickets >= 10;
  const oversExhausted = next.legalBalls >= maxLegalBalls;
  const targetChased = next.innings === 2 && next.target !== null && next.runs >= next.target;
  const inningsEnded = allOut || oversExhausted || targetChased;

  let completedInnings: InningsCard | null = null;
  let matchFinished = false;

  if (inningsEnded) {
    completedInnings = structuredClone(card);
    next.internal.completedInnings.push(completedInnings);

    if (next.innings === 1) {
      // Transition cleanly to Innings 2
      const firstInningsScore = next.runs;
      const newBattingRoster = getRosterForTeam(next.internal, next.bowlingTeam);
      const newBowlingRoster = getRosterForTeam(next.internal, next.battingTeam);

      next.innings = 2;
      next.target = firstInningsScore + 1;
      next.battingTeam = newBattingRoster.name;
      next.bowlingTeam = newBowlingRoster.name;
      next.runs = 0;
      next.wickets = 0;
      next.legalBalls = 0;
      next.startedOver = 0;
      next.striker = newBattingRoster.batters[0];
      next.nonStriker = newBattingRoster.batters[1];
      next.bowler = newBowlingRoster.bowlers[0];
      next.internal.nextBatterIndex = 2;
      next.internal.lastBowlerName = null;
      next.internal.currentInningsCard = makeInningsCard(2, newBattingRoster, newBowlingRoster);
    } else {
      matchFinished = true;
      next.status = 'completed';
      if (targetChased) {
        const wicketsRemaining = 10 - next.wickets;
        next.internal.resultText = `${next.battingTeam} won by ${wicketsRemaining} wickets`;
      } else if (next.target !== null && next.runs === next.target - 1) {
        next.internal.resultText = 'Match Tied!';
      } else if (next.target !== null) {
        const runMargin = next.target - 1 - next.runs;
        next.internal.resultText = `${next.bowlingTeam} won by ${runMargin} runs`;
      }
    }
  } else if (overFinished) {
    // End of over: swap strike and rotate bowler
    const tmp = next.striker;
    next.striker = next.nonStriker;
    next.nonStriker = tmp;

    const bowlingRoster = getRosterForTeam(next.internal, next.bowlingTeam);
    next.internal.lastBowlerName = next.bowler;
    next.bowler = pickNextBowler(bowlingRoster, next.bowler, currentOverNumber + 1);
    ensureBowler(card, next.bowler);
  }

  return {
    nextMatch: next,
    ball: ballRecord,
    completedOver,
    completedInnings,
    matchFinished,
  };
}
