import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { Ball } from "../models/Ball.js";
import { Match } from "../models/Match.js";
import { Prediction } from "../models/Prediction.js";
import { getLeaderboard } from "../services/predictionScorer.js";

const router = Router();

const createPredictionSchema = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(1).max(20),
  bucket: z.enum(["0-5", "6-10", "11+"])
});

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

router.post(
  "/:id/predictions",
  requireAuth,
  async (request: Request, response: Response, next: NextFunction) => {
    const matchId = request.params.id;
    if (typeof matchId !== "string") {
      response.status(400).json({ error: "Invalid match ID" });
      return;
    }

    const parsed = createPredictionSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: "Invalid prediction" });
      return;
    }

    const userId = request.user?.id;
    if (!userId) {
      response.status(401).json({ error: "Authentication required" });
      return;
    }

    try {
      const match = await Match.findById(matchId);
      if (!match) {
        response.status(404).json({ error: "Match not found" });
        return;
      }

      const latestBall = await Ball.findOne({ matchId })
        .sort({ seq: -1 })
        .lean();
      const currentInnings = latestBall?.innings ?? match.currentInnings;
      const currentOver =
        latestBall?.innings === currentInnings
          ? latestBall.overNumber
          : match.currentOver;
      const hasCurrentOverStarted =
        (latestBall?.innings === parsed.data.innings &&
          latestBall.overNumber >= parsed.data.over) ||
        (match.currentInnings === parsed.data.innings && match.currentOver > 0);

      if (
        parsed.data.innings < currentInnings ||
        (parsed.data.innings === currentInnings &&
          parsed.data.over <= currentOver &&
          hasCurrentOverStarted)
      ) {
        response.status(400).json({ error: "Over already started or completed" });
        return;
      }

      try {
        const prediction = await Prediction.create({
          matchId,
          userId,
          innings: parsed.data.innings,
          overNumber: parsed.data.over,
          bucket: parsed.data.bucket
        });
        response.status(201).json({ prediction });
      } catch (error) {
        if (isDuplicateKeyError(error)) {
          response.status(409).json({ error: "You already predicted this over" });
          return;
        }
        throw error;
      }
    } catch (error) {
      next(error);
    }
  }
);

router.get(
  "/:id/leaderboard",
  async (request: Request, response: Response, next: NextFunction) => {
    const matchId = request.params.id;
    if (typeof matchId !== "string") {
      response.status(400).json({ error: "Invalid match ID" });
      return;
    }

    try {
      const leaderboard = await getLeaderboard(matchId);
      response.status(200).json({ leaderboard });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
