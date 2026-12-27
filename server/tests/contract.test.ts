import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = {
      generateContent: async ({ contents }: { contents: string }) => ({
        text: contents.includes("Classify this cricket fan chat")
          ? JSON.stringify({ abusive: false, reason: "" })
          : "Based on the current match data, the answer is available in the scorecard."
      })
    };
  }
}));

import { app } from "../src/app.js";
import { seedDatabase } from "../src/seed.js";
import { Ball } from "../src/models/Ball.js";
import { ChatMessage } from "../src/models/ChatMessage.js";
import { Match } from "../src/models/Match.js";
import { Prediction } from "../src/models/Prediction.js";
import { User } from "../src/models/User.js";
import { resetRateLimits } from "../src/services/rateLimiter.js";

const testDatabaseName = `krikbuzz-test-${process.pid}-${randomUUID()}`;
const mongoUri = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017";
const fanEmail = `fan-${randomUUID()}@krikbuzz.test`;
let fanToken = "";
let adminToken = "";

beforeAll(async () => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || "krikbuzz-contract-test-secret";
  process.env.GEMINI_API_KEY = "mock-contract-test-key";
  await mongoose.connect(mongoUri, { dbName: testDatabaseName });
  await Promise.all([
    Ball.init(),
    ChatMessage.init(),
    Match.init(),
    Prediction.init(),
    User.init()
  ]);
  await seedDatabase();

  const fanSignup = await request(app)
    .post("/api/auth/signup")
    .send({ email: fanEmail, password: "FanPass123!", name: "Test Fan" })
    .expect(201);
  fanToken = fanSignup.body.token as string;

  const adminLogin = await request(app)
    .post("/api/auth/login")
    .send({ email: "admin@krikbuzz.live", password: "Admin123!" })
    .expect(200);
  adminToken = adminLogin.body.token as string;
}, 30_000);

afterAll(async () => {
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});

describe("Krikbuzz API contracts", () => {
  it("returns the health status", async () => {
    await request(app)
      .get("/api/health")
      .expect(200)
      .expect({ status: "ok" });
  });

  it("supports signup/login and rejects duplicate signup", async () => {
    const email = `new-${randomUUID()}@krikbuzz.test`;
    const signup = await request(app)
      .post("/api/auth/signup")
      .send({ email, password: "Pass123!", name: "New Fan" })
      .expect(201);

    expect(signup.body.token).toEqual(expect.any(String));
    expect(signup.body.user).toMatchObject({
      email,
      name: "New Fan",
      role: "fan"
    });

    const login = await request(app)
      .post("/api/auth/login")
      .send({ email, password: "Pass123!" })
      .expect(200);
    expect(login.body.token).toEqual(expect.any(String));
    expect(login.body.user.role).toBe("fan");

    await request(app)
      .post("/api/auth/signup")
      .send({ email, password: "Pass123!", name: "New Fan" })
      .expect(409);
  });

  it("enforces fan/admin access to manual simulation", async () => {
    await request(app).post("/api/matches/demo/simulate").expect(401);
    await request(app)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${fanToken}`)
      .expect(403);
    const simulation = await request(app)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(201);
    expect(simulation.body.ball.seq).toEqual(expect.any(Number));
  });

  it("returns balls in ascending sequence order", async () => {
    await request(app)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(201);
    await request(app)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(201);

    const response = await request(app)
      .get("/api/matches/demo/balls?since=0")
      .expect(200);
    const sequences = response.body.balls.map((ball: { seq: number }) => ball.seq);
    expect(sequences.length).toBeGreaterThanOrEqual(3);
    expect(sequences).toEqual([...sequences].sort((a: number, b: number) => a - b));
  });

  it("creates one future-over prediction and locks duplicates or started overs", async () => {
    const futureOver = 2;
    const predictionBody = {
      innings: 1,
      over: futureOver,
      bucket: "6-10"
    };
    const prediction = await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fanToken}`)
      .send(predictionBody)
      .expect(201);
    expect(prediction.body.prediction.overNumber).toBe(futureOver);

    await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fanToken}`)
      .send(predictionBody)
      .expect(409);

    await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: "0-5" })
      .expect(400);
  });

  it("returns the leaderboard response shape", async () => {
    const response = await request(app)
      .get("/api/matches/demo/leaderboard")
      .expect(200);
    expect(response.body.leaderboard).toEqual(expect.any(Array));
  });

  it("blocks mild abusive chat and allows five messages before rate limiting", async () => {
    resetRateLimits();
    await request(app)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ text: "you are a stupid idiot" })
      .expect(422);

    resetRateLimits();
    for (let index = 1; index <= 5; index += 1) {
      await request(app)
        .post("/api/matches/demo/chat")
        .set("Authorization", `Bearer ${fanToken}`)
        .send({ text: `Clean cricket chat message ${index}` })
        .expect(201);
    }
    const limited = await request(app)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ text: "One more clean message" })
      .expect(429);
    expect(limited.body.retryAfterMs).toEqual(expect.any(Number));
  });

  it("answers scorecard questions from computed match stats", async () => {
    const response = await request(app)
      .post("/api/matches/demo/ask")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ question: "What is the current run rate?" })
      .expect(200);
    expect(response.body.answer).toContain("Current run rate is");
    expect(response.body.answer).toContain("runs per over");
  });

  it("answers top-scorer questions without Gemini and reports missing configuration as JSON", async () => {
    const geminiApiKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    try {
      const topScorer = await request(app)
        .post("/api/matches/demo/ask")
        .set("Authorization", `Bearer ${fanToken}`)
        .send({ question: "Who is the top scorer?" })
        .expect(200);
      expect(topScorer.body.answer).toContain("Top scorer");

      const unavailable = await request(app)
        .post("/api/matches/demo/ask")
        .set("Authorization", `Bearer ${fanToken}`)
        .send({ question: "Was there a toss?" })
        .expect(503);
      expect(unavailable.body.error).toContain("GEMINI_API_KEY");
    } finally {
      if (geminiApiKey === undefined) {
        delete process.env.GEMINI_API_KEY;
      } else {
        process.env.GEMINI_API_KEY = geminiApiKey;
      }
    }
  });
});
