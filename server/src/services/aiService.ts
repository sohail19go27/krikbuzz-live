import { GoogleGenAI } from "@google/genai";
import { Ball } from "../models/Ball.js";
import { computeScorecard } from "./scoreEngine.js";
import type { Scorecard } from "./scoreEngine.js";
import type { IBall } from "./simulator.js";
import { broadcastEvent } from "../ws/wsHub.js";

const COMMENTARY_TIMEOUT_MS = 4000;

export class MatchAnswerUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MatchAnswerUnavailableError";
  }
}

export function answerScorecardQuestion(
  question: string,
  scorecard: Scorecard
): string | null {
  const normalized = question
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9+ ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (
    /\b(top|highest|leading)\s+(?:run\s+)?scorer\b|\bmost\s+runs\b|\bwho\s+(?:has\s+)?scored\s+the\s+most\b/.test(
      normalized
    )
  ) {
    if (scorecard.batsmen.length === 0) {
      return "No batter has faced a delivery in the current innings yet.";
    }

    const topRuns = Math.max(...scorecard.batsmen.map((batter) => batter.runs));
    const topScorers = scorecard.batsmen.filter(
      (batter) => batter.runs === topRuns
    );
    if (topScorers.length === 1) {
      return `Top scorer in the current innings is ${topScorers[0].name} with ${topRuns} runs.`;
    }

    const tiedNames = topScorers.map((batter) => batter.name).join(" and ");
    return `Top scorers in the current innings are ${tiedNames}, tied on ${topRuns} runs.`;
  }

  if (/\b(run rate|scoring rate)\b/.test(normalized)) {
    if (scorecard.legalBalls === 0) {
      return "There have been no legal deliveries in the current innings yet, so the run rate is 0.00.";
    }
    return `Current run rate is ${scorecard.runRate.toFixed(2)} runs per over (${scorecard.totalRuns} runs from ${scorecard.overs} overs).`;
  }

  if (
    /\bmost wickets?\b|\b(top|leading)\s+(?:wicket[- ]?taker|bowler)\b|\bhighest\s+wickets?\b/.test(
      normalized
    )
  ) {
    if (scorecard.bowlers.length === 0) {
      return "No bowler has bowled in the current innings yet.";
    }
    const mostWickets = Math.max(
      ...scorecard.bowlers.map((bowler) => bowler.wickets)
    );
    if (mostWickets === 0) {
      return "No bowler has taken a wicket in the current innings yet.";
    }
    const leadingBowlers = scorecard.bowlers.filter(
      (bowler) => bowler.wickets === mostWickets
    );
    if (leadingBowlers.length === 1) {
      return `${leadingBowlers[0].name} has taken the most wickets in the current innings, with ${mostWickets}.`;
    }
    return `${leadingBowlers.map((bowler) => bowler.name).join(" and ")} are tied for the most wickets in the current innings, with ${mostWickets} each.`;
  }

  if (/\b(current score|team score|total runs|how many runs)\b/.test(normalized)) {
    return `Current innings score is ${scorecard.totalRuns}/${scorecard.wickets} after ${scorecard.overs} overs.`;
  }

  if (/\b(overs|how many overs)\b/.test(normalized)) {
    return `The current innings has completed ${scorecard.overs} overs.`;
  }

  return null;
}

function fallbackCommentary(ball: IBall): string {
  if (ball.isWicket) {
    return `WICKET! ${ball.bowler} dismisses ${ball.batsman}.`;
  }
  if (ball.extraType?.toLowerCase() === "wide") {
    return `Wide from ${ball.bowler}.`;
  }
  if (ball.extraType?.toLowerCase() === "no-ball") {
    return `No-ball from ${ball.bowler}${ball.runsOffBat ? `, ${ball.batsman} takes ${ball.runsOffBat}.` : "."}`;
  }
  if (ball.runsOffBat === 4) {
    return `FOUR! ${ball.batsman} punishes ${ball.bowler} to the boundary.`;
  }
  if (ball.runsOffBat === 6) {
    return `SIX! ${ball.batsman} launches ${ball.bowler} over the ropes.`;
  }
  if (ball.runsOffBat === 0) {
    return `${ball.bowler} keeps ${ball.batsman} scoreless this delivery.`;
  }
  return `${ball.batsman} takes ${ball.runsOffBat} run${ball.runsOffBat === 1 ? "" : "s"} off ${ball.bowler}.`;
}

function oneLineCommentary(text: string): string | null {
  const normalized = text.trim().replace(/\s+/g, " ");
  if (!normalized) return null;
  return normalized.split(" ").slice(0, 20).join(" ");
}

export async function generateBallCommentary(ball: IBall): Promise<void> {
  let commentary = fallbackCommentary(ball);
  const apiKey = process.env.GEMINI_API_KEY;

  if (apiKey) {
    const delivery = {
      batsman: ball.batsman,
      bowler: ball.bowler,
      runsOffBat: ball.runsOffBat,
      extras: ball.extras,
      extraType: ball.extraType,
      isLegalDelivery: ball.isLegalDelivery,
      isWicket: ball.isWicket,
      wicketType: ball.wicketType,
      overNumber: ball.overNumber,
      ballInOver: ball.ballInOver,
      innings: ball.innings
    };
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      COMMENTARY_TIMEOUT_MS
    );

    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: `Write ONE punchy cricket commentary line (max 20 words) describing ONLY this delivery. Do not invent match scores, partnerships, or facts not present in the JSON.\n${JSON.stringify(delivery)}`,
        config: {
          abortSignal: controller.signal,
          temperature: 0.4
        }
      });
      commentary = oneLineCommentary(response.text ?? "") ?? commentary;
    } catch (error) {
      console.error("AI ball commentary failed; using deterministic fallback:", error);
    } finally {
      clearTimeout(timeout);
    }
  }

  try {
    await Ball.updateOne(
      { matchId: ball.matchId, seq: ball.seq },
      { $set: { commentary } }
    );
    broadcastEvent(ball.matchId, {
      type: "commentary",
      seq: ball.seq,
      commentary
    });
  } catch (error) {
    console.error("Failed to persist or broadcast ball commentary:", error);
  }
}

export async function answerMatchQuestion(
  matchId: string,
  question: string
): Promise<string> {
  const balls = await Ball.find({ matchId }).sort({ seq: 1 }).lean();
  const scorecard = computeScorecard(balls);
  const scorecardAnswer = answerScorecardQuestion(question, scorecard);
  if (scorecardAnswer) return scorecardAnswer;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new MatchAnswerUnavailableError(
      "This question needs Gemini AI. Set GEMINI_API_KEY in server/.env and restart the server."
    );
  }

  const snapshot = {
    currentInnings: scorecard.currentInnings,
    totalRuns: scorecard.totalRuns,
    wickets: scorecard.wickets,
    overs: scorecard.overs,
    runRate: scorecard.runRate,
    batsmen: [...scorecard.batsmen].sort((a, b) => b.runs - a.runs),
    bowlers: [...scorecard.bowlers].sort(
      (a, b) => b.wickets - a.wickets || a.economy - b.economy
    ),
    recentBalls: scorecard.recentBalls
  };

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: `User question: ${question}\n\nMatch data JSON:\n${JSON.stringify(snapshot)}`,
      config: {
        systemInstruction:
          "You are a cricket match analyst. Answer the user's question using ONLY the JSON match data provided. NEVER invent, guess, or extrapolate any statistic not explicitly present in the JSON. If the question asks about something not in the data (such as weather, player career stats, toss, venue history, or future outcomes), explicitly refuse and say that the current match data does not contain that information.",
        temperature: 0.1
      }
    });

    const answer = response.text?.trim();
    if (!answer) {
      throw new Error("Gemini returned an empty match answer");
    }
    return answer;
  } catch (error) {
    console.error("Gemini match question failed:", error);
    throw new MatchAnswerUnavailableError(
      "Gemini AI could not answer right now. Check GEMINI_API_KEY and the server logs."
    );
  }
}
