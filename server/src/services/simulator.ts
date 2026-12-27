import mongoose from "mongoose";
import { Ball, type BallDocument } from "../models/Ball.js";
import { Match } from "../models/Match.js";

const MAX_WICKETS = 10;
const MAX_OVERS = 20;
const BALLS_PER_OVER = 6;

const teamAPlayers = {
  batsmen: [
    "Rohit Sharma",
    "Shubman Gill",
    "Virat Kohli",
    "Shreyas Iyer",
    "KL Rahul",
    "Hardik Pandya",
    "Ravindra Jadeja",
    "Axar Patel",
    "Kuldeep Yadav",
    "Mohammed Shami",
    "Jasprit Bumrah"
  ],
  bowlers: [
    "Jasprit Bumrah",
    "Mohammed Siraj",
    "Kuldeep Yadav",
    "Ravindra Jadeja",
    "Hardik Pandya"
  ]
};

const teamBPlayers = {
  batsmen: [
    "David Warner",
    "Travis Head",
    "Mitchell Marsh",
    "Steve Smith",
    "Marnus Labuschagne",
    "Glenn Maxwell",
    "Alex Carey",
    "Pat Cummins",
    "Mitchell Starc",
    "Adam Zampa",
    "Josh Hazlewood"
  ],
  bowlers: [
    "Mitchell Starc",
    "Josh Hazlewood",
    "Pat Cummins",
    "Adam Zampa",
    "Glenn Maxwell"
  ]
};

export type IBall = Pick<
  BallDocument,
  | "seq"
  | "matchId"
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
> & {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

export type BallListener = (ball: IBall) => void | Promise<void>;

const ballListeners = new Set<BallListener>();
const simulationQueues = new Map<string, Promise<void>>();
let simulatorTimer: NodeJS.Timeout | undefined;
let demoTickInFlight = false;

export function registerBallListener(fn: BallListener): () => void {
  ballListeners.add(fn);
  return () => {
    ballListeners.delete(fn);
  };
}

function randomIndex(length: number): number {
  return Math.floor(Math.random() * length);
}

function randomDelivery(): {
  runsOffBat: number;
  extras: number;
  extraType: string | null;
  isLegalDelivery: boolean;
  isWicket: boolean;
  wicketType: string | null;
} {
  const roll = Math.random();

  if (roll < 0.035) {
    return {
      runsOffBat: 0,
      extras: 1 + (Math.random() < 0.15 ? 1 : 0),
      extraType: "wide",
      isLegalDelivery: false,
      isWicket: false,
      wicketType: null
    };
  }
  if (roll < 0.055) {
    const runsOffBat = [0, 1, 2, 4, 6][randomIndex(5)];
    return {
      runsOffBat,
      extras: 1,
      extraType: "no-ball",
      isLegalDelivery: false,
      isWicket: false,
      wicketType: null
    };
  }
  if (roll < 0.12) {
    return {
      runsOffBat: 0,
      extras: 0,
      extraType: null,
      isLegalDelivery: true,
      isWicket: true,
      wicketType: Math.random() < 0.72 ? "bowled" : "caught"
    };
  }
  const resultRoll = Math.random();
  const runsOffBat =
    resultRoll < 0.31
      ? 0
      : resultRoll < 0.69
        ? 1
        : resultRoll < 0.82
          ? 2
          : resultRoll < 0.84
            ? 3
            : resultRoll < 0.96
              ? 4
              : 6;
  return {
    runsOffBat,
    extras: 0,
    extraType: null,
    isLegalDelivery: true,
    isWicket: false,
    wicketType: null
  };
}

function isComplete(balls: readonly BallDocument[]): boolean {
  const wickets = balls.filter((ball) => ball.isWicket).length;
  const legalBalls = balls.filter((ball) => ball.isLegalDelivery).length;
  return wickets >= MAX_WICKETS || legalBalls >= MAX_OVERS * BALLS_PER_OVER;
}

function notFoundError(matchId: string): Error {
  const error = new Error(`Match "${matchId}" was not found`);
  error.name = "MatchNotFoundError";
  return error;
}

async function simulateNextBallInternal(matchId: string): Promise<IBall> {
  const match = await Match.findById(matchId);
  if (!match) throw notFoundError(matchId);

  const lastBall = await Ball.findOne({ matchId }).sort({ seq: -1 }).lean();
  const lastSeq = lastBall?.seq ?? 0;
  let innings = lastBall?.innings ?? match.currentInnings ?? 1;

  let priorInningsBall: { seq: number } | null = null;
  if (lastBall) {
    priorInningsBall = await Ball.findOne({
      matchId,
      innings: innings === 1 ? 2 : 1,
      seq: { $lt: lastSeq }
    })
      .sort({ seq: -1 })
      .select({ seq: 1 })
    .lean<{ seq: number }>();
  }

  const inningsBalls = await Ball.find({
    matchId,
    innings,
    seq: { $gt: priorInningsBall?.seq ?? 0, $lte: lastSeq }
  }).lean<BallDocument[]>();

  if (isComplete(inningsBalls)) {
    innings = innings === 1 ? 2 : 1;
  }

  const currentInningsBalls =
    innings === (lastBall?.innings ?? match.currentInnings)
      ? inningsBalls
      : [];
  const legalBallsInInnings = currentInningsBalls.filter(
    (ball) => ball.isLegalDelivery
  ).length;
  const overNumber = Math.floor(legalBallsInInnings / BALLS_PER_OVER) + 1;
  const ballInOver = (legalBallsInInnings % BALLS_PER_OVER) + 1;

  const battingTeam = innings === 1 ? teamAPlayers : teamBPlayers;
  const bowlingTeam = innings === 1 ? teamBPlayers : teamAPlayers;
  const wickets = currentInningsBalls.filter((ball) => ball.isWicket).length;
  const delivery = randomDelivery();
  const batsman = battingTeam.batsmen[Math.min(wickets, battingTeam.batsmen.length - 1)];
  const bowler = bowlingTeam.bowlers[(overNumber - 1) % bowlingTeam.bowlers.length];

  const savedBall = await Ball.create({
    matchId,
    seq: lastSeq + 1,
    innings,
    overNumber,
    ballInOver,
    ...delivery,
    batsman,
    bowler,
    commentary: null
  });

  match.currentInnings = innings;
  match.currentOver = overNumber;
  await match.save();

  const ball = savedBall.toObject() as IBall;
  await Promise.all(Array.from(ballListeners, (listener) => listener(ball)));
  return ball;
}

export function simulateNextBall(matchId: string): Promise<IBall> {
  const previous = simulationQueues.get(matchId) ?? Promise.resolve();
  const operation = previous.then(() => simulateNextBallInternal(matchId));
  const queueEntry = operation.then(
    () => undefined,
    () => undefined
  );
  simulationQueues.set(matchId, queueEntry);
  void queueEntry.finally(() => {
    if (simulationQueues.get(matchId) === queueEntry) {
      simulationQueues.delete(matchId);
    }
  });
  return operation;
}

export function startDemoSimulator(): void {
  if (simulatorTimer) return;

  simulatorTimer = setInterval(() => {
    if (demoTickInFlight) return;
    demoTickInFlight = true;
    void simulateNextBall("demo")
      .catch((error: unknown) => {
        console.error("Demo simulator failed to create a ball:", error);
      })
      .finally(() => {
        demoTickInFlight = false;
      });
  }, 3000);
}
