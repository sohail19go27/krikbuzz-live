import { Router, type NextFunction, type Request, type Response } from "express";
import { Ball } from "../models/Ball.js";
import { Match } from "../models/Match.js";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { computeScorecard } from "../services/scoreEngine.js";
import { simulateNextBall } from "../services/simulator.js";

const router = Router();

router.get(
  "/",
  async (_request: Request, response: Response, next: NextFunction) => {
    try {
      const matches = await Match.find().lean();
      const matchIds = matches.map((match) => match._id);
      const balls = matchIds.length
        ? await Ball.find({ matchId: { $in: matchIds } })
            .sort({ seq: 1 })
            .lean()
        : [];
      const ballsByMatch = new Map<string, typeof balls>();
      for (const ball of balls) {
        const matchBalls = ballsByMatch.get(ball.matchId) ?? [];
        matchBalls.push(ball);
        ballsByMatch.set(ball.matchId, matchBalls);
      }

      response.status(200).json({
        matches: matches.map((match) => ({
          ...match,
          scorecard: computeScorecard(ballsByMatch.get(match._id) ?? [])
        }))
      });
    } catch (error) {
      next(error);
    }
  }
);

router.get(
  "/:id/balls",
  async (request: Request, response: Response, next: NextFunction) => {
    const matchId = request.params.id;
    if (typeof matchId !== "string") {
      response.status(400).json({ error: "Invalid match ID" });
      return;
    }

    const sinceValue = request.query.since ?? "0";
    const since = Number(sinceValue);
    if (!Number.isSafeInteger(since) || since < 0) {
      response.status(400).json({ error: "since must be a non-negative integer" });
      return;
    }

    try {
      const balls = await Ball.find({
        matchId,
        seq: { $gt: since }
      })
        .sort({ seq: 1 })
        .lean();
      response.status(200).json({ balls });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  "/:id/simulate",
  requireAuth,
  requireAdmin,
  async (request: Request, response: Response, next: NextFunction) => {
    const matchId = request.params.id;
    if (typeof matchId !== "string") {
      response.status(400).json({ error: "Invalid match ID" });
      return;
    }

    try {
      const ball = await simulateNextBall(matchId);
      response.status(201).json({ ball });
    } catch (error) {
      if (error instanceof Error && error.name === "MatchNotFoundError") {
        response.status(404).json({ error: error.message });
        return;
      }
      next(error);
    }
  }
);

export default router;
