import type { BallDocument } from "../models/Ball.js";

export type ScoreBall = Pick<
  BallDocument,
  | "seq"
  | "innings"
  | "overNumber"
  | "ballInOver"
  | "runsOffBat"
  | "extras"
  | "extraType"
  | "isLegalDelivery"
  | "isWicket"
  | "wicketType"
  | "batsman"
  | "bowler"
  | "commentary"
>;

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

export interface RecentBall {
  seq: number;
  innings: number;
  overNumber: number;
  ballInOver: number;
  display: string;
  commentary: string | null;
}

export interface InningsScorecard {
  innings: number;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  batsmen: BatterScore[];
  bowlers: BowlerScore[];
  recentBalls: RecentBall[];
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
  recentBalls: RecentBall[];
  innings: InningsScorecard[];
}

function formatOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

function isWide(ball: ScoreBall): boolean {
  return ball.extraType?.toLowerCase() === "wide";
}

function isBowlerCreditedWicket(ball: ScoreBall): boolean {
  const wicketType = ball.wicketType?.toLowerCase().replace(/[\s_-]/g, "");
  return (
    ball.isWicket &&
    wicketType !== "runout" &&
    wicketType !== "retiredhurt" &&
    wicketType !== "retiredout" &&
    wicketType !== "obstructingthefield"
  );
}

function presentBall(ball: ScoreBall): RecentBall {
  const total = ball.runsOffBat + ball.extras;
  const extraLabel =
    ball.extraType?.toLowerCase() === "wide"
      ? `${ball.extras}wd`
      : ball.extraType?.toLowerCase() === "no-ball"
        ? ball.runsOffBat > 0
          ? `${ball.runsOffBat}+nb`
          : "nb"
        : total > 0
          ? String(total)
          : "•";
  const display = `${ball.overNumber}.${ball.ballInOver} ${
    ball.isWicket ? "W" : extraLabel
  }`;

  return {
    seq: ball.seq,
    innings: ball.innings,
    overNumber: ball.overNumber,
    ballInOver: ball.ballInOver,
    display,
    commentary: ball.commentary ?? null
  };
}

function computeInningsScorecard(
  innings: number,
  balls: readonly ScoreBall[]
): InningsScorecard {
  let totalRuns = 0;
  let wickets = 0;
  let legalBalls = 0;
  const batterStats = new Map<
    string,
    { runs: number; ballsFaced: number; fours: number; sixes: number; out: boolean }
  >();
  const bowlerStats = new Map<
    string,
    { legalBalls: number; runsConceded: number; wickets: number }
  >();

  for (const ball of balls) {
    const runs = ball.runsOffBat + ball.extras;
    totalRuns += runs;
    if (ball.isWicket) wickets += 1;
    if (ball.isLegalDelivery) legalBalls += 1;

    const batter =
      batterStats.get(ball.batsman) ??
      { runs: 0, ballsFaced: 0, fours: 0, sixes: 0, out: false };
    batter.runs += ball.runsOffBat;
    if (!isWide(ball)) batter.ballsFaced += 1;
    if (ball.runsOffBat === 4) batter.fours += 1;
    if (ball.runsOffBat === 6) batter.sixes += 1;
    if (ball.isWicket) batter.out = true;
    batterStats.set(ball.batsman, batter);

    const bowler =
      bowlerStats.get(ball.bowler) ??
      { legalBalls: 0, runsConceded: 0, wickets: 0 };
    if (ball.isLegalDelivery) bowler.legalBalls += 1;
    const extraType = ball.extraType?.toLowerCase();
    const byes = extraType === "bye" || extraType === "byes";
    const legByes = extraType === "legbye" || extraType === "legbyes" || extraType === "leg-byes";
    if (!byes && !legByes) bowler.runsConceded += runs;
    if (isBowlerCreditedWicket(ball)) bowler.wickets += 1;
    bowlerStats.set(ball.bowler, bowler);
  }

  const runRate =
    legalBalls > 0
      ? Number((totalRuns / (legalBalls / 6)).toFixed(2))
      : 0;
  const batsmen = Array.from(batterStats, ([name, stats]) => ({
    name,
    ...stats,
    strikeRate:
      stats.ballsFaced > 0
        ? Number(((stats.runs / stats.ballsFaced) * 100).toFixed(2))
        : 0
  }));
  const bowlers = Array.from(bowlerStats, ([name, stats]) => ({
    name,
    overs: formatOvers(stats.legalBalls),
    runsConceded: stats.runsConceded,
    wickets: stats.wickets,
    economy:
      stats.legalBalls > 0
        ? Number((stats.runsConceded / (stats.legalBalls / 6)).toFixed(2))
        : 0
  }));

  return {
    innings,
    totalRuns,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate,
    batsmen,
    bowlers,
    recentBalls: balls.slice(-12).map(presentBall)
  };
}

export function computeScorecard(balls: readonly ScoreBall[]): Scorecard {
  const orderedBalls = [...balls].sort((a, b) => a.seq - b.seq);
  let currentCycleStart = 0;
  for (let index = 1; index < orderedBalls.length; index += 1) {
    if (
      orderedBalls[index - 1].innings === 2 &&
      orderedBalls[index].innings === 1
    ) {
      currentCycleStart = index;
    }
  }
  const currentCycleBalls = orderedBalls.slice(currentCycleStart);
  const byInnings = new Map<number, ScoreBall[]>();

  for (const ball of currentCycleBalls) {
    const inningsBalls = byInnings.get(ball.innings) ?? [];
    inningsBalls.push(ball);
    byInnings.set(ball.innings, inningsBalls);
  }

  const innings = Array.from(byInnings, ([inningsNumber, inningsBalls]) =>
    computeInningsScorecard(inningsNumber, inningsBalls)
  ).sort((a, b) => a.innings - b.innings);
  const currentInnings = currentCycleBalls.at(-1)?.innings ?? 1;
  const current = innings.find((score) => score.innings === currentInnings) ??
    computeInningsScorecard(currentInnings, []);

  return {
    currentInnings,
    totalRuns: current.totalRuns,
    wickets: current.wickets,
    legalBalls: current.legalBalls,
    overs: current.overs,
    runRate: current.runRate,
    batsmen: current.batsmen,
    bowlers: current.bowlers,
    recentBalls: current.recentBalls,
    innings
  };
}
