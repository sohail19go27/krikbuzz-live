import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { Match } from "../models/Match.js";
import {
  answerMatchQuestion,
  MatchAnswerUnavailableError
} from "../services/aiService.js";

const router = Router();

const askQuestionSchema = z.object({
  question: z.string().trim().min(2).max(300)
});

router.post(
  "/:id/ask",
  requireAuth,
  async (request: Request, response: Response, next: NextFunction) => {
    const matchId = request.params.id;
    if (typeof matchId !== "string") {
      response.status(400).json({ error: "Invalid match ID" });
      return;
    }

    const parsed = askQuestionSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: "Invalid match question" });
      return;
    }

    try {
      const match = await Match.findById(matchId).select({ _id: 1 }).lean();
      if (!match) {
        response.status(404).json({ error: "Match not found" });
        return;
      }

      const answer = await answerMatchQuestion(matchId, parsed.data.question);
      response.status(200).json({ answer });
    } catch (error) {
      if (error instanceof MatchAnswerUnavailableError) {
        response.status(503).json({ error: error.message });
        return;
      }
      next(error);
    }
  }
);

export default router;
