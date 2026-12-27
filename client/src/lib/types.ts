export type UserRole = "fan" | "admin";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface Ball {
  _id?: string;
  matchId: string;
  seq: number;
  innings: number;
  overNumber: number;
  ballInOver: number;
  runsOffBat: number;
  extras: number;
  extraType: string | null;
  isLegalDelivery: boolean;
  isWicket: boolean;
  wicketType: string | null;
  batsman: string;
  bowler: string;
  commentary: string | null;
  createdAt?: string;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

export interface LeaderboardEntry {
  userId: string;
  name: string;
  points: number;
  correctPredictions: number;
}

export interface BatterScore {
  name: string;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  out: boolean;
}

export interface BowlerScore {
  name: string;
  overs: string;
  runsConceded: number;
  wickets: number;
  economy: number;
}

export interface Scorecard {
  currentInnings: number;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  batsmen: BatterScore[];
  bowlers: BowlerScore[];
}

export interface Match {
  _id: string;
  teamA: string;
  teamB: string;
  status: "live" | "completed";
  currentInnings: number;
  currentOver: number;
  scorecard: Scorecard;
}
