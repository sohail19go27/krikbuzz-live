"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AuthModal } from "@/components/AuthModal";
import { AskPanel } from "@/components/AskPanel";
import { BallFeed } from "@/components/BallFeed";
import { ChatPanel } from "@/components/ChatPanel";
import { PanelTabs, type PanelTab } from "@/components/PanelTabs";
import { PredictionsPanel } from "@/components/PredictionsPanel";
import { Scoreboard } from "@/components/Scoreboard";
import { useAuth } from "@/context/AuthContext";
import { apiFetch, ApiError } from "@/lib/api";
import type { Ball, Match, Scorecard } from "@/lib/types";
import { useMatchSocket } from "@/hooks/useMatchSocket";

interface MatchesResponse {
  matches: Match[];
}

type AuthMode = "login" | "signup";

const emptyScorecard: Scorecard = {
  currentInnings: 1,
  totalRuns: 0,
  wickets: 0,
  legalBalls: 0,
  overs: "0.0",
  runRate: 0,
  batsmen: [],
  bowlers: []
};

function calculateLiveScore(
  balls: Ball[],
  match: Match | null
): { scorecard: Scorecard; currentOver: number } {
  const ordered = [...balls].sort((a, b) => a.seq - b.seq);
  let cycleStart = 0;
  for (let index = 1; index < ordered.length; index += 1) {
    if (ordered[index - 1].innings === 2 && ordered[index].innings === 1) {
      cycleStart = index;
    }
  }
  const cycleBalls = ordered.slice(cycleStart);
  const currentInnings =
    cycleBalls.at(-1)?.innings ??
    match?.scorecard.currentInnings ??
    match?.currentInnings ??
    1;
  const inningsBalls = cycleBalls.filter((ball) => ball.innings === currentInnings);
  const currentOver =
    inningsBalls.at(-1)?.overNumber ??
    (match?.currentInnings === currentInnings ? match.currentOver : 0);

  if (inningsBalls.length === 0) {
    return {
      scorecard: match?.scorecard ?? { ...emptyScorecard, currentInnings },
      currentOver
    };
  }

  const totalRuns = inningsBalls.reduce(
    (sum, ball) => sum + ball.runsOffBat + ball.extras,
    0
  );
  const wickets = inningsBalls.filter((ball) => ball.isWicket).length;
  const legalBalls = inningsBalls.filter((ball) => ball.isLegalDelivery).length;
  return {
    scorecard: {
      currentInnings,
      totalRuns,
      wickets,
      legalBalls,
      overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
      runRate:
        legalBalls > 0
          ? Number((totalRuns / (legalBalls / 6)).toFixed(2))
          : 0,
      batsmen: [],
      bowlers: []
    },
    currentOver
  };
}

function panelTitle(tab: PanelTab): string {
  if (tab === "predict") return "Predict";
  if (tab === "chat") return "Chat";
  if (tab === "ask") return "Ask AI";
  return "Feed";
}

export default function Home() {
  const { user, token, ready: authReady, logout } = useAuth();
  const [match, setMatch] = useState<Match | null>(null);
  const [matchLoading, setMatchLoading] = useState(true);
  const [matchError, setMatchError] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [mobileTab, setMobileTab] = useState<PanelTab>("feed");
  const [desktopTab, setDesktopTab] = useState<PanelTab>("predict");
  const matchId = match?._id ?? "demo";
  const live = useMatchSocket(matchId);

  useEffect(() => {
    const controller = new AbortController();
    apiFetch<MatchesResponse>("/api/matches", { signal: controller.signal })
      .then((result) => {
        const selected = result.matches.find((item) => item._id === "demo") ?? result.matches[0];
        setMatch(selected ?? null);
        if (!selected) setMatchError("No live matches are available right now.");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setMatchError(
          error instanceof ApiError
            ? error.message
            : "Could not load the live match. Check your connection and try again."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setMatchLoading(false);
      });
    return () => controller.abort();
  }, []);

  const openLogin = useCallback(() => {
    setAuthMode("login");
    setAuthOpen(true);
  }, []);
  const openSignup = useCallback(() => {
    setAuthMode("signup");
    setAuthOpen(true);
  }, []);
  const closeAuth = useCallback(() => setAuthOpen(false), []);
  const { scorecard, currentOver } = useMemo(
    () => calculateLiveScore(live.balls, match),
    [live.balls, match]
  );

  function renderPanel(tab: PanelTab) {
    if (tab === "feed") {
      return (
        <BallFeed
          balls={live.balls}
          error={matchError}
          loading={matchLoading}
        />
      );
    }
    if (tab === "predict") {
      return (
        <PredictionsPanel
          currentOver={currentOver}
          error={live.historyError}
          innings={scorecard.currentInnings}
          leaderboard={live.leaderboard}
          loading={live.loadingHistory}
          matchId={matchId}
          onSignIn={openLogin}
          token={token}
          user={user}
        />
      );
    }
    if (tab === "chat") {
      return (
        <ChatPanel
          historyError={live.historyError}
          loading={live.loadingHistory}
          matchId={matchId}
          messages={live.messages}
          onMessage={live.addChatMessage}
          onSignIn={openLogin}
        />
      );
    }
    return <AskPanel matchId={matchId} onSignIn={openLogin} />;
  }

  return (
    <main className="min-h-screen pb-8">
      <header className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-4 sm:px-6 lg:px-8">
        <Link aria-label="Krikbuzz Live home" className="flex items-center gap-3" href="/">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-lime-300 text-xl font-black text-emerald-950 shadow-lg shadow-lime-950/20">
            K
          </span>
          <span>
            <span className="block text-sm font-black tracking-tight sm:text-base">Krikbuzz Live</span>
            <span className="hidden text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500 sm:block">
              Every ball. Every fan.
            </span>
          </span>
        </Link>

        <div className="flex items-center gap-2 sm:gap-3">
          <span
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-[10px] font-bold uppercase tracking-wider sm:text-xs ${
              live.connectionStatus === "live"
                ? "border-lime-300/20 bg-lime-300/10 text-lime-200"
                : live.connectionStatus === "reconnecting"
                  ? "border-amber-300/20 bg-amber-300/10 text-amber-200"
                  : "border-white/10 bg-white/[0.04] text-slate-400"
            }`}
            role="status"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                live.connectionStatus === "live"
                  ? "animate-pulse bg-lime-300"
                  : live.connectionStatus === "reconnecting"
                    ? "animate-pulse bg-amber-300"
                    : "bg-slate-500"
              }`}
            />
            <span className="sm:hidden">
              {live.connectionStatus === "live"
                ? "LIVE"
                : live.connectionStatus === "reconnecting"
                  ? "RETRY"
                  : "LINK"}
            </span>
            <span className="hidden sm:inline">
              {live.connectionStatus === "live"
                ? "Live"
                : live.connectionStatus === "reconnecting"
                  ? "Reconnecting…"
                  : "Connecting…"}
            </span>
          </span>
          {user ? (
            <div className="flex items-center gap-2">
              <span className="hidden max-w-28 truncate text-sm font-semibold text-slate-300 sm:block">
                {user.name}
              </span>
              <button className="button-secondary min-h-9 px-3 py-2 text-xs" onClick={logout} type="button">
                Log out
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button className="text-xs font-bold text-slate-300 transition hover:text-white sm:text-sm" onClick={openLogin} type="button">
                Log in
              </button>
              <button className="button-primary min-h-9 px-3 py-2 text-xs" onClick={openSignup} type="button">
                Sign up
              </button>
            </div>
          )}
        </div>
      </header>

      <Scoreboard balls={live.balls} loading={matchLoading} match={match} scorecard={scorecard} />

      <div className="mx-auto max-w-7xl px-4 pt-5 sm:px-6 lg:px-8 lg:pt-8">
        {matchError && !match && (
          <p className="error-banner mb-5" role="alert">{matchError}</p>
        )}

        <div className="mb-4 lg:hidden">
          <PanelTabs active={mobileTab} idPrefix="mobile-match" onChange={setMobileTab} />
        </div>

        <div className="lg:hidden">
          <div
            aria-labelledby={`mobile-match-tab-${mobileTab}`}
            className="min-h-[380px]"
            id={`mobile-match-panel-${mobileTab}`}
            role="tabpanel"
          >
            {renderPanel(mobileTab)}
          </div>
        </div>

        <div className="hidden items-start gap-5 lg:grid lg:grid-cols-[1.05fr_0.95fr]">
          <div
            aria-labelledby="desktop-match-tab-feed"
            className="lg:sticky lg:top-[285px]"
            id="desktop-match-panel-feed"
            role="tabpanel"
          >
            {renderPanel("feed")}
          </div>
          <div className="min-w-0">
            <PanelTabs
              active={desktopTab}
              excludeFeed
              idPrefix="desktop-match"
              onChange={setDesktopTab}
            />
            <div
              aria-labelledby={`desktop-match-tab-${desktopTab}`}
              className="mt-3"
              id={`desktop-match-panel-${desktopTab}`}
              role="tabpanel"
            >
              {renderPanel(desktopTab)}
            </div>
          </div>
        </div>

        <footer className="mt-8 border-t border-white/[0.06] pt-5 text-center text-xs text-slate-600">
          Live cricket, made for the fans.
        </footer>
      </div>

      {authOpen && <AuthModal initialMode={authMode} onClose={closeAuth} />}
      {!authReady && (
        <span aria-live="polite" className="sr-only">Restoring your account session</span>
      )}
      <span className="sr-only">Current panel: {panelTitle(mobileTab)}</span>
    </main>
  );
}
