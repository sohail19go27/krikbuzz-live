"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { Ball, ChatMessage, LeaderboardEntry } from "@/lib/types";

const WS_URL =
  process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:4000";

export type ConnectionStatus = "connecting" | "live" | "reconnecting";

interface ChatResponse {
  messages: ChatMessage[];
}

interface LeaderboardResponse {
  leaderboard: LeaderboardEntry[];
}

type MatchEvent =
  | ({ type: "ball" } & Ball)
  | { type: "commentary"; seq: number; commentary: string }
  | { type: "chat"; message: ChatMessage }
  | { type: "leaderboard"; leaderboard: LeaderboardEntry[] }
  | { type: string; [key: string]: unknown };

export function useMatchSocket(matchId: string) {
  const [balls, setBalls] = useState<Ball[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>("connecting");
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const lastSeqRef = useRef(0);
  const receivedLeaderboardRef = useRef(false);

  const addChatMessage = useCallback((message: ChatMessage) => {
    setMessages((current) =>
      current.some((item) => item.id === message.id)
        ? current
        : [...current, message].sort(
            (a, b) =>
              new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
          )
    );
  }, []);

  useEffect(() => {
    let stopped = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let retryCount = 0;
    lastSeqRef.current = 0;
    setBalls([]);
    receivedLeaderboardRef.current = false;

    const connect = () => {
      if (stopped) return;
      setConnectionStatus(retryCount === 0 ? "connecting" : "reconnecting");
      socket = new WebSocket(
        `${WS_URL}/ws?matchId=${encodeURIComponent(matchId)}&since=${lastSeqRef.current}`
      );

      socket.addEventListener("open", () => {
        retryCount = 0;
        setConnectionStatus("live");
      });

      socket.addEventListener("message", (event) => {
        let payload: MatchEvent;
        try {
          payload = JSON.parse(String(event.data)) as MatchEvent;
        } catch {
          return;
        }

        if (payload.type === "ball") {
          const ball = payload as Ball & { type: "ball" };
          if (!Number.isInteger(ball.seq) || ball.seq <= lastSeqRef.current) return;
          lastSeqRef.current = ball.seq;
          setBalls((current) =>
            current.some((item) => item.seq === ball.seq)
              ? current
              : [...current, ball].sort((a, b) => a.seq - b.seq)
          );
        } else if (payload.type === "commentary") {
          const commentaryEvent = payload as Extract<
            MatchEvent,
            { type: "commentary" }
          >;
          setBalls((current) =>
            current.map((ball) =>
              ball.seq === commentaryEvent.seq
                ? { ...ball, commentary: commentaryEvent.commentary }
                : ball
            )
          );
        } else if (payload.type === "chat") {
          addChatMessage((payload as Extract<MatchEvent, { type: "chat" }>).message);
        } else if (payload.type === "leaderboard") {
          receivedLeaderboardRef.current = true;
          setLeaderboard(
            (payload as Extract<MatchEvent, { type: "leaderboard" }>).leaderboard
          );
        }
      });

      socket.addEventListener("close", () => {
        if (stopped) return;
        retryCount += 1;
        setConnectionStatus("reconnecting");
        const delay = Math.min(1000 * 2 ** (retryCount - 1), 10_000);
        reconnectTimer = setTimeout(connect, delay);
      });

      socket.addEventListener("error", () => {
        socket?.close();
      });
    };

    connect();
    return () => {
      stopped = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [addChatMessage, matchId]);

  useEffect(() => {
    const controller = new AbortController();
    setLoadingHistory(true);
    setHistoryError(null);
    setMessages([]);
    setLeaderboard([]);

    Promise.all([
      apiFetch<ChatResponse>(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
        signal: controller.signal
      }),
      apiFetch<LeaderboardResponse>(
        `/api/matches/${encodeURIComponent(matchId)}/leaderboard`,
        { signal: controller.signal }
      )
    ])
      .then(([chat, scores]) => {
        if (controller.signal.aborted) return;
        setMessages((current) => {
          const merged = new Map(
            [...chat.messages, ...current].map((message) => [message.id, message])
          );
          return [...merged.values()].sort(
            (a, b) =>
              new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
          );
        });
        if (!receivedLeaderboardRef.current) {
          setLeaderboard(scores.leaderboard);
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setHistoryError(
          error instanceof Error ? error.message : "Could not load match activity."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingHistory(false);
      });

    return () => controller.abort();
  }, [matchId]);

  return {
    balls,
    messages,
    addChatMessage,
    leaderboard,
    connectionStatus,
    loadingHistory,
    historyError
  };
}
