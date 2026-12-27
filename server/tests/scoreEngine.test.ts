import { describe, expect, it } from "vitest";
import { computeScorecard, type ScoreBall } from "../src/services/scoreEngine.js";
import { answerScorecardQuestion } from "../src/services/aiService.js";
import {
  getBucketForRuns,
  scorePrediction
} from "../src/services/predictionScorer.js";

function makeBall(overrides: Partial<ScoreBall> = {}): ScoreBall {
  return {
    seq: 1,
    innings: 1,
    overNumber: 1,
    ballInOver: 1,
    runsOffBat: 0,
    extras: 0,
    extraType: null,
    isLegalDelivery: true,
    isWicket: false,
    wicketType: null,
    batsman: "Batter",
    bowler: "Bowler",
    commentary: null,
    ...overrides
  };
}

describe("computeScorecard", () => {
  it("counts only legal deliveries toward overs", () => {
    const balls = [
      ...Array.from({ length: 6 }, (_, index) =>
        makeBall({
          seq: index + 1,
          ballInOver: index + 1,
          runsOffBat: 1
        })
      ),
      makeBall({
        seq: 7,
        ballInOver: 7,
        extras: 1,
        extraType: "wide",
        isLegalDelivery: false
      }),
      makeBall({
        seq: 8,
        ballInOver: 7,
        extras: 1,
        extraType: "wide",
        isLegalDelivery: false
      })
    ];

    const scorecard = computeScorecard(balls);

    expect(scorecard.legalBalls).toBe(6);
    expect(scorecard.overs).toBe("1.0");
    expect(scorecard.totalRuns).toBe(8);
    expect(scorecard.runRate).toBe(8);
  });

  it("answers top-scorer questions directly from current innings stats", () => {
    const scorecard = computeScorecard([
      makeBall({ seq: 1, batsman: "Asha", runsOffBat: 4 }),
      makeBall({ seq: 2, batsman: "Ravi", runsOffBat: 3 }),
      makeBall({ seq: 3, batsman: "Ravi", runsOffBat: 4 })
    ]);

    expect(answerScorecardQuestion("Who is the top scorer?", scorecard)).toBe(
      "Top scorer in the current innings is Ravi with 7 runs."
    );
  });

  it("calculates run rate and returns zero when there are no legal balls", () => {
    const scorecard = computeScorecard([
      ...Array.from({ length: 6 }, (_, index) =>
        makeBall({
          seq: index + 1,
          ballInOver: index + 1,
          runsOffBat: index === 5 ? 4 : 1
        })
      )
    ]);
    expect(scorecard.runRate).toBe(9);

    const widesOnly = computeScorecard([
      makeBall({ extras: 1, extraType: "wide", isLegalDelivery: false }),
      makeBall({ seq: 2, extras: 1, extraType: "wide", isLegalDelivery: false })
    ]);
    expect(widesOnly.legalBalls).toBe(0);
    expect(widesOnly.runRate).toBe(0);
  });
});

describe("prediction scoring", () => {
  it.each([
    [0, "0-5"],
    [5, "0-5"],
    [6, "6-10"],
    [10, "6-10"],
    [11, "11+"],
    [24, "11+"]
  ] as const)("maps %i runs into bucket %s", (runs, expected) => {
    expect(getBucketForRuns(runs)).toBe(expected);
  });

  it("awards 10 for exact, 3 for adjacent, and 0 for non-adjacent predictions", () => {
    expect(scorePrediction("6-10", "6-10")).toBe(10);
    expect(scorePrediction("0-5", "6-10")).toBe(3);
    expect(scorePrediction("11+", "0-5")).toBe(0);
  });
});
