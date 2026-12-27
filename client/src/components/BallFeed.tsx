"use client";

import type { Ball } from "@/lib/types";

interface BallFeedProps {
  balls: Ball[];
  loading: boolean;
  error?: string | null;
}

function ballOutcome(ball: Ball): { label: string; classes: string } {
  if (ball.isWicket) return { label: "WICKET", classes: "bg-rose-400/15 text-rose-200" };
  if (ball.extraType?.toLowerCase() === "wide") {
    return { label: "WIDE", classes: "bg-amber-300/15 text-amber-200" };
  }
  if (ball.extraType?.toLowerCase() === "no-ball") {
    return { label: "NO BALL", classes: "bg-amber-300/15 text-amber-200" };
  }
  if (ball.runsOffBat === 4) return { label: "FOUR", classes: "bg-lime-300/15 text-lime-200" };
  if (ball.runsOffBat === 6) return { label: "SIX", classes: "bg-cyan-300/15 text-cyan-200" };
  return {
    label: `${ball.runsOffBat + ball.extras} RUN${ball.runsOffBat + ball.extras === 1 ? "" : "S"}`,
    classes: "bg-white/10 text-slate-200"
  };
}

export function BallFeed({ balls, loading, error }: BallFeedProps) {
  const ordered = [...balls].reverse();

  return (
    <section aria-labelledby="feed-title" className="panel-card">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">The action</p>
          <h2 className="panel-title" id="feed-title">Ball-by-ball</h2>
        </div>
        <span className="text-xs text-slate-500">{balls.length} deliveries</span>
      </div>
      {error && <p className="error-banner" role="alert">{error}</p>}
      {loading && balls.length === 0 ? (
        <div className="space-y-3" aria-label="Loading deliveries">
          {[0, 1, 2].map((item) => (
            <div className="h-24 animate-pulse rounded-2xl bg-white/[0.04]" key={item} />
          ))}
        </div>
      ) : ordered.length === 0 ? (
        <div className="empty-state">
          <span className="text-3xl" aria-hidden="true">🏏</span>
          <p className="mt-3 font-semibold text-slate-200">The first ball is coming up</p>
          <p className="mt-1 text-sm text-slate-500">Live updates will appear here.</p>
        </div>
      ) : (
        <ol className="divide-y divide-white/[0.06]">
          {ordered.map((ball) => {
            const badge = ballOutcome(ball);
            return (
              <li className="flex gap-3 py-4 first:pt-1" key={`${ball.matchId}-${ball.seq}`}>
                <div className="w-12 shrink-0 pt-1 text-xs font-bold tabular-nums text-slate-500">
                  {ball.overNumber}.{ball.ballInOver}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-black tracking-wider ${badge.classes}`}>
                      {badge.label}
                    </span>
                    <p className="truncate text-sm font-semibold text-slate-200">
                      {ball.bowler} <span className="font-normal text-slate-500">to</span> {ball.batsman}
                    </p>
                  </div>
                  {ball.commentary ? (
                    <p className="mt-2 text-sm leading-5 text-slate-400">{ball.commentary}</p>
                  ) : (
                    <div className="mt-3 space-y-2" aria-label="AI commentary is generating">
                      <div className="h-2 w-4/5 animate-pulse rounded bg-white/10" />
                      <div className="h-2 w-2/5 animate-pulse rounded bg-white/[0.06]" />
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
