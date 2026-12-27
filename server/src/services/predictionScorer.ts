import { Ball } from "../models/Ball.js";
import { Prediction } from "../models/Prediction.js";
import { User } from "../models/User.js";
import type { IBall } from "./simulator.js";
import { broadcastEvent } from "../ws/wsHub.js";

export type PredictionBucket = "0-5" | "6-10" | "11+";

const bucketIndices: Record<PredictionBucket, number> = {
  "0-5": 0,
  "6-10": 1,
  "11+": 2
};

export function getBucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

export function scorePrediction(
  predicted: PredictionBucket,
  actual: PredictionBucket
): number {
  const difference = Math.abs(bucketIndices[predicted] - bucketIndices[actual]);
  if (difference === 0) return 10;
  if (difference === 1) return 3;
  return 0;
}

export interface LeaderboardEntry {
  userId: string;
  name: string;
  points: number;
  correctPredictions: number;
}

export async function getLeaderboard(
  matchId: string
): Promise<LeaderboardEntry[]> {
  const entries = await Prediction.aggregate<LeaderboardEntry>([
    {
      $match: {
        matchId,
        pointsAwarded: { $ne: null }
      }
    },
    {
      $group: {
        _id: "$userId",
        points: { $sum: "$pointsAwarded" },
        correctPredictions: {
          $sum: {
            $cond: [{ $eq: ["$pointsAwarded", 10] }, 1, 0]
          }
        }
      }
    },
    {
      $lookup: {
        from: User.collection.name,
        localField: "_id",
        foreignField: "_id",
        as: "user"
      }
    },
    { $unwind: "$user" },
    {
      $project: {
        _id: 0,
        userId: { $toString: "$_id" },
        name: "$user.name",
        points: 1,
        correctPredictions: 1
      }
    },
    { $sort: { points: -1 } }
  ]);

  return entries;
}

export async function scoreCompletedOver(ball: IBall): Promise<void> {
  const previousInningsBall = await Ball.findOne({
    matchId: ball.matchId,
    innings: ball.innings === 1 ? 2 : 1,
    seq: { $lt: ball.seq }
  })
    .sort({ seq: -1 })
    .select({ seq: 1 })
    .lean();
  const cycleStartSeq = previousInningsBall?.seq ?? 0;

  const inningsBalls = await Ball.find({
    matchId: ball.matchId,
    innings: ball.innings,
    seq: { $gt: cycleStartSeq, $lte: ball.seq }
  }).lean();
  const overBalls = inningsBalls.filter(
    (inningsBall) => inningsBall.overNumber === ball.overNumber
  );
  const overFinished =
    ball.isLegalDelivery &&
    overBalls.filter((inningsBall) => inningsBall.isLegalDelivery).length >= 6;
  const inningsFinished =
    ball.isWicket && inningsBalls.filter((inningsBall) => inningsBall.isWicket).length >= 10;

  if (!overFinished && !inningsFinished) return;

  const overRuns = overBalls.reduce(
    (total, inningsBall) => total + inningsBall.runsOffBat + inningsBall.extras,
    0
  );
  const actualBucket = getBucketForRuns(overRuns);
  const predictions = await Prediction.find({
    matchId: ball.matchId,
    innings: ball.innings,
    overNumber: ball.overNumber,
    pointsAwarded: null
  });

  if (predictions.length > 0) {
    await Prediction.bulkWrite(
      predictions.map((prediction) => ({
        updateOne: {
          filter: { _id: prediction._id, pointsAwarded: null },
          update: {
            $set: {
              pointsAwarded: scorePrediction(prediction.bucket, actualBucket)
            }
          }
        }
      }))
    );
  }

  const leaderboard = await getLeaderboard(ball.matchId);
  broadcastEvent(ball.matchId, { type: "leaderboard", leaderboard });
}
