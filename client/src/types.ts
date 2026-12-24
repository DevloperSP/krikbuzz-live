export type UserRole = 'fan' | 'admin';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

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
  overRuns: Record<string, number>;
}

export interface InningsSummary {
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

export interface MatchData {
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
  overs: string;
  currentOver: number;
  activeOver: number;
  nextPredictableOver: number | null;
  runRate: number;
  target: number | null;
  lastSeq: number;
  striker: string;
  nonStriker: string;
  bowler: string;
  resultText: string | null;
  inningsSummaries: InningsSummary[];
  scorecard: {
    currentInnings: InningsCard;
    completedInnings: InningsCard[];
  };
  updatedAt: string;
}

export interface BallEvent {
  id: string;
  matchId: string;
  seq: number;
  cycleNumber: number;
  innings: number;
  over: number;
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
  commentarySource: string;
  createdAt: string;
}

export type PredictionBucket = '0-5' | '6-10' | '11+';

export interface MyPrediction {
  id: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  actualRuns: number | null;
  actualBucket: string | null;
  pointsAwarded: number | null;
  status: 'pending' | 'scored';
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactHits: number;
  closeHits: number;
  totalPredictions: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  userRole: string;
  text: string;
  createdAt: string;
}
