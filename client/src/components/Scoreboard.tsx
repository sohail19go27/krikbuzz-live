"use client";

import type { Ball, Match, Scorecard } from "@/lib/types";

interface ScoreboardProps {
  match: Match | null;
  balls: Ball[];
  scorecard: Scorecard;
  loading: boolean;
}

function outcome(ball: Ball): { label: string; tone: string } {
  if (ball.isWicket) return { label: "W", tone: "bg-rose-400 text-rose-950" };
  if (ball.extraType?.toLowerCase() === "wide") {
    return { label: "WD", tone: "bg-amber-300 text-amber-950" };
  }
  if (ball.extraType?.toLowerCase() === "no-ball") {
    return { label: "NB", tone: "bg-amber-300 text-amber-950" };
  }
  if (ball.runsOffBat === 4) return { label: "4", tone: "bg-lime-300 text-emerald-950" };
  if (ball.runsOffBat === 6) return { label: "6", tone: "bg-cyan-300 text-cyan-950" };
  return { label: String(ball.runsOffBat + ball.extras), tone: "bg-white/10 text-slate-200" };
}

export function Scoreboard({ match, balls, scorecard, loading }: ScoreboardProps) {
  const currentInnings = scorecard.currentInnings ?? match?.currentInnings ?? 1;
  const currentBalls = balls.filter((ball) => ball.innings === currentInnings);
  const lastBall = currentBalls.at(-1);
  const recentBalls = balls.slice(-12);
  const team = currentInnings === 1 ? match?.teamA ?? "India" : match?.teamB ?? "Australia";
  const opposition = currentInnings === 1 ? match?.teamB ?? "Australia" : match?.teamA ?? "India";

  return (
    <section
      aria-label="Live scoreboard"
      aria-live="polite"
      className="sticky top-0 z-20 border-b border-white/10 bg-[#0b1512]/95 px-4 py-4 shadow-xl backdrop-blur-xl sm:px-6 lg:px-8"
    >
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-lime-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-lime-300" />
              {team} batting · innings {currentInnings}
            </div>
            <h1 className="mt-1 text-lg font-bold text-slate-100 sm:text-xl">
              {match?.teamA ?? "India"} <span className="text-slate-500">vs</span>{" "}
              {match?.teamB ?? "Australia"}
            </h1>
          </div>
          {match?.status === "completed" && (
            <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-slate-300">
              COMPLETED
            </span>
          )}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">{team}</p>
            {loading ? (
              <div aria-label="Loading live score" className="mt-2 h-9 w-28 animate-pulse rounded-lg bg-white/10" />
            ) : (
              <p className="mt-0.5 text-3xl font-black tracking-tight sm:text-4xl">
                {scorecard.totalRuns}<span className="text-slate-500">/</span>{scorecard.wickets}
              </p>
            )}
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">Overs</p>
            {loading ? <div className="mt-2 h-7 w-14 animate-pulse rounded bg-white/10" /> : <p className="mt-1 text-2xl font-bold">{scorecard.overs || "0.0"}</p>}
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">Run rate</p>
            {loading ? <div className="mt-2 h-7 w-16 animate-pulse rounded bg-white/10" /> : <p className="mt-1 text-2xl font-bold">{scorecard.runRate.toFixed(2)}</p>}
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">Striker · bowler</p>
            <p className="mt-1 truncate text-sm font-semibold">
              {lastBall?.batsman ?? "—"}
              <span className="px-1 text-slate-600">·</span>
              {lastBall?.bowler ?? "Bowler —"}
            </p>
            <p className="text-[10px] text-slate-500">{opposition} bowling</p>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-1" aria-label="Recent deliveries">
          <span className="shrink-0 text-[10px] font-bold uppercase tracking-widest text-slate-500">
            Recent
          </span>
          {recentBalls.length === 0 ? (
            <span className="text-xs text-slate-500">{loading ? "Loading live feed…" : "Waiting for the first ball…"}</span>
          ) : (
            recentBalls.map((ball) => {
              const badge = outcome(ball);
              return (
                <span
                  aria-label={`Over ${ball.overNumber}, ball ${ball.ballInOver}: ${badge.label}`}
                  className={`flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full px-2 text-[10px] font-black ${badge.tone}`}
                  key={`${ball.matchId}-${ball.seq}`}
                >
                  {badge.label}
                </span>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
