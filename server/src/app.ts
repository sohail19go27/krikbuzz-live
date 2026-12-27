import cors from "cors";
import express from "express";
import type { Server } from "node:http";
import { registerBallListener } from "./services/simulator.js";
import { scoreCompletedOver } from "./services/predictionScorer.js";
import { broadcastBall, initWebSocketServer } from "./ws/wsHub.js";
import { generateBallCommentary } from "./services/aiService.js";
import authRouter from "./routes/auth.js";
import matchesRouter from "./routes/matches.js";
import predictionsRouter from "./routes/predictions.js";
import chatRouter from "./routes/chat.js";
import askRouter from "./routes/ask.js";

export const app = express();

app.use(cors({ origin: process.env.FRONTEND_URL || "*" }));
app.use(express.json());

app.get("/api/health", (_request, response) => {
  response.status(200).json({ status: "ok" });
});

app.use("/api/auth", authRouter);
app.use("/api/matches", matchesRouter);
app.use("/api/matches", predictionsRouter);
app.use("/api/matches", chatRouter);
app.use("/api/matches", askRouter);

export function initializeRealtime(server: Server): void {
  initWebSocketServer(server);
  registerBallListener((ball) => {
    broadcastBall(ball.matchId, ball);
  });
  registerBallListener((ball) => {
    void scoreCompletedOver(ball).catch((error: unknown) => {
      console.error("Failed to score completed prediction over:", error);
    });
  });
  registerBallListener((ball) => {
    void generateBallCommentary(ball).catch((error: unknown) => {
      console.error("Failed to generate ball commentary:", error);
    });
  });
}
