import { Router, type NextFunction, type Request, type Response } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { ChatMessage } from "../models/ChatMessage.js";
import { Match } from "../models/Match.js";
import { moderateMessage } from "../services/moderation.js";
import { checkChatRateLimit } from "../services/rateLimiter.js";
import { broadcastEvent } from "../ws/wsHub.js";

const router = Router();

const createChatMessageSchema = z.object({
  text: z.string().trim().min(1).max(300)
});

interface PopulatedChatMessage {
  _id: mongoose.Types.ObjectId;
  matchId: string;
  userId:
    | mongoose.Types.ObjectId
    | { _id: mongoose.Types.ObjectId; name: string };
  text: string;
  createdAt: Date;
}

router.get(
  "/:id/chat",
  async (request: Request, response: Response, next: NextFunction) => {
    const matchId = request.params.id;
    if (typeof matchId !== "string") {
      response.status(400).json({ error: "Invalid match ID" });
      return;
    }

    try {
      const match = await Match.findById(matchId).select({ _id: 1 }).lean();
      if (!match) {
        response.status(404).json({ error: "Match not found" });
        return;
      }

      const messages = await ChatMessage.find({ matchId })
        .sort({ createdAt: -1 })
        .limit(50)
        .populate("userId", "name")
        .lean<PopulatedChatMessage[]>();

      response.status(200).json({
        messages: messages.reverse().map((message) => ({
          id: String(message._id),
          matchId: message.matchId,
          userId:
            message.userId instanceof mongoose.Types.ObjectId
              ? String(message.userId)
              : String(message.userId._id),
          userName:
            message.userId instanceof mongoose.Types.ObjectId
              ? "Unknown user"
              : message.userId.name,
          text: message.text,
          createdAt: message.createdAt
        }))
      });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  "/:id/chat",
  requireAuth,
  async (request: Request, response: Response, next: NextFunction) => {
    const matchId = request.params.id;
    if (typeof matchId !== "string") {
      response.status(400).json({ error: "Invalid match ID" });
      return;
    }

    const parsed = createChatMessageSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ error: "Invalid chat message" });
      return;
    }

    const user = request.user;
    if (!user) {
      response.status(401).json({ error: "Authentication required" });
      return;
    }

    try {
      const match = await Match.findById(matchId).select({ _id: 1 }).lean();
      if (!match) {
        response.status(404).json({ error: "Match not found" });
        return;
      }

      const rateLimit = checkChatRateLimit(user.id);
      if (!rateLimit.allowed) {
        response.status(429).json({
          error: "Rate limit exceeded: max 5 messages per 10 seconds",
          retryAfterMs: rateLimit.retryAfterMs
        });
        return;
      }

      const text = parsed.data.text;
      const moderation = await moderateMessage(text);
      if (moderation.abusive) {
        response.status(422).json({
          error: "Message blocked by moderation",
          reason: moderation.reason ?? "Contains abusive language"
        });
        return;
      }

      const savedMessage = await ChatMessage.create({
        matchId,
        userId: user.id,
        text
      });
      const message = {
        id: String(savedMessage._id),
        matchId,
        userId: user.id,
        userName: user.name,
        text: savedMessage.text,
        createdAt: savedMessage.createdAt
      };

      broadcastEvent(matchId, { type: "chat", message });
      response.status(201).json({ message });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
