"use client";

import { useState } from "react";
import { apiFetch, ApiError } from "@/lib/api";
import type { LeaderboardEntry } from "@/lib/types";
import type { AuthUser } from "@/lib/types";

interface PredictionsPanelProps {
  matchId: string;
  innings: number;
  currentOver: number;
  leaderboard: LeaderboardEntry[];
  user: AuthUser | null;
  token: string | null;
  onSignIn: () => void;
  loading: boolean;
  error: string | null;
}

type Bucket = "0-5" | "6-10" | "11+";
const buckets: { value: Bucket; note: string }[] = [
  { value: "0-5", note: "A quiet over" },
  { value: "6-10", note: "Keep it ticking" },
  { value: "11+", note: "A big over" }
];

export function PredictionsPanel({
  matchId,
  innings,
  currentOver,
  leaderboard,
  user,
  token,
  onSignIn,
  loading,
  error
}: PredictionsPanelProps) {
  const [selected, setSelected] = useState<Bucket | null>(null);
  const [submitted, setSubmitted] = useState<Bucket | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<"success" | "error">("success");
  const [busy, setBusy] = useState(false);
  const targetOver = currentOver + 1;
  const locked = targetOver > 20 || innings > 2;

  async function submitPrediction() {
    if (!selected || !token) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      await apiFetch(`/api/matches/${encodeURIComponent(matchId)}/predictions`, {
        method: "POST",
        token,
        body: JSON.stringify({ innings, over: targetOver, bucket: selected })
      });
      setSubmitted(selected);
      setStatusTone("success");
      setStatusMessage(`Locked in: ${selected} runs for over ${targetOver}.`);
    } catch (error) {
      setStatusTone("error");
      if (error instanceof ApiError && error.status === 409) {
        setStatusMessage("You already predicted this over.");
        setSubmitted(selected);
      } else if (error instanceof ApiError && error.status === 400) {
        setStatusMessage("This over has already started. Your prediction is locked.");
      } else {
        setStatusMessage(error instanceof Error ? error.message : "Prediction could not be saved.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="predict-title" className="panel-card">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">Call the over</p>
          <h2 className="panel-title" id="predict-title">Make a prediction</h2>
        </div>
        <span className="rounded-full border border-lime-300/20 bg-lime-300/10 px-3 py-1 text-xs font-bold text-lime-200">
          INN {innings} · OVER {targetOver}
        </span>
      </div>

      {!user ? (
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5">
          <p className="font-semibold">Your call, your points.</p>
          <p className="mt-1 text-sm text-slate-400">Sign in to predict the next over and join the leaderboard.</p>
          <button className="button-primary mt-4" onClick={onSignIn} type="button">Sign in to predict</button>
        </div>
      ) : locked ? (
        <div className="empty-state">
          <p className="font-semibold text-slate-200">Innings complete</p>
          <p className="mt-1 text-sm text-slate-500">Predictions will reopen when the next innings begins.</p>
        </div>
      ) : (
        <>
          <p className="mb-4 text-sm text-slate-400">How many runs will {teamOver(targetOver)} bring?</p>
          <div className="grid grid-cols-3 gap-2">
            {buckets.map((bucket) => (
              <button
                aria-pressed={selected === bucket.value}
                className={`rounded-2xl border p-3 text-left transition ${
                  selected === bucket.value
                    ? "border-lime-300 bg-lime-300 text-[#122018]"
                    : "border-white/10 bg-white/[0.03] text-white hover:border-lime-300/40"
                }`}
                disabled={Boolean(submitted) || busy}
                key={bucket.value}
                onClick={() => setSelected(bucket.value)}
                type="button"
              >
                <span className="block text-sm font-black">{bucket.value}</span>
                <span className={`mt-1 block text-[10px] leading-4 ${selected === bucket.value ? "text-emerald-950/70" : "text-slate-500"}`}>
                  {bucket.note}
                </span>
              </button>
            ))}
          </div>
          <button
            className="button-primary mt-4 w-full"
            disabled={!selected || Boolean(submitted) || busy}
            onClick={submitPrediction}
            type="button"
          >
            {busy ? "Submitting…" : submitted ? "Prediction submitted" : "Lock my prediction"}
          </button>
          {statusMessage && (
            <p className={statusTone === "error" ? "error-banner mt-4" : "success-banner mt-4"} role="status">
              {statusMessage}
            </p>
          )}
        </>
      )}

      <div className="mt-8 border-t border-white/[0.07] pt-6">
        <div className="panel-heading mb-3">
          <div>
            <p className="eyebrow">The table</p>
            <h3 className="text-lg font-bold">Leaderboard</h3>
          </div>
          <span className="text-xs text-slate-500">Live points</span>
        </div>
        {error && <p className="error-banner mb-3" role="alert">{error}</p>}
        {loading && leaderboard.length === 0 ? (
          <div aria-label="Loading leaderboard" className="space-y-2">
            {[0, 1, 2].map((item) => (
              <div className="h-10 animate-pulse rounded-xl bg-white/[0.04]" key={item} />
            ))}
          </div>
        ) : leaderboard.length === 0 ? (
          <p className="rounded-xl bg-white/[0.03] px-4 py-5 text-center text-sm text-slate-500">
            No overs scored yet. Make the first call.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[340px] text-left text-sm">
              <thead className="text-[10px] uppercase tracking-widest text-slate-500">
                <tr>
                  <th className="py-2 pr-2 font-semibold">Rank</th>
                  <th className="py-2 pr-2 font-semibold">Fan</th>
                  <th className="py-2 pr-2 text-right font-semibold">Points</th>
                  <th className="py-2 text-right font-semibold">Exact hits</th>
                </tr>
              </thead>
              <tbody>
                {leaderboard.map((entry, index) => (
                  <tr className="border-t border-white/[0.06]" key={entry.userId}>
                    <td className="py-3 pr-2 font-bold text-lime-200">#{index + 1}</td>
                    <td className="max-w-32 truncate py-3 pr-2 text-slate-200">{entry.name}</td>
                    <td className="py-3 pr-2 text-right font-bold tabular-nums">{entry.points}</td>
                    <td className="py-3 text-right tabular-nums text-slate-400">{entry.correctPredictions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

function teamOver(over: number): string {
  if (over === 1) return "the first over";
  return `over ${over}`;
}
