"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { apiFetch, ApiError } from "@/lib/api";
import type { ChatMessage } from "@/lib/types";
import { useAuth } from "@/context/AuthContext";

interface ChatPanelProps {
  matchId: string;
  messages: ChatMessage[];
  onMessage: (message: ChatMessage) => void;
  onSignIn: () => void;
  loading: boolean;
  historyError: string | null;
}

interface ChatResponse {
  message: ChatMessage;
}

export function ChatPanel({
  matchId,
  messages,
  onMessage,
  onSignIn,
  loading,
  historyError
}: ChatPanelProps) {
  const { user, token } = useAuth();
  const messageInputId = useId();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const bottomRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanText = text.trim();
    if (!cleanText || !token) return;
    setError(null);
    setBusy(true);
    try {
      const result = await apiFetch<ChatResponse>(
        `/api/matches/${encodeURIComponent(matchId)}/chat`,
        { method: "POST", token, body: JSON.stringify({ text: cleanText }) }
      );
      onMessage(result.message);
      setText("");
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 422) {
        setError("That message was blocked by chat moderation. Keep it friendly.");
      } else if (requestError instanceof ApiError && requestError.status === 429) {
        const retry = (requestError.data as { retryAfterMs?: number } | null)?.retryAfterMs;
        const seconds = retry ? Math.ceil(retry / 1000) : 10;
        setError(`You're sending messages too quickly. Try again in ${seconds}s.`);
      } else {
        setError(requestError instanceof Error ? requestError.message : "Message could not be sent.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="chat-title" className="panel-card flex min-h-[440px] flex-col">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">All fans</p>
          <h2 className="panel-title" id="chat-title">Match chat</h2>
        </div>
        <span className="rounded-full bg-white/[0.06] px-3 py-1 text-xs text-slate-400">
          {messages.length} messages
        </span>
      </div>

      {historyError && <p className="error-banner mb-3" role="alert">{historyError}</p>}
      <ol aria-label="Chat messages" className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
        {loading && messages.length === 0 ? (
          [0, 1, 2].map((item) => (
            <li className="h-16 animate-pulse rounded-2xl bg-white/[0.04]" key={item} />
          ))
        ) : messages.length === 0 ? (
          <li className="empty-state">
            <p className="font-semibold text-slate-200">You’re first in the stands</p>
            <p className="mt-1 text-sm text-slate-500">Say hello to the other fans.</p>
          </li>
        ) : (
          messages.map((message) => (
            <li className="rounded-2xl bg-white/[0.035] p-3" key={message.id}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-xs font-bold text-lime-200">{message.userName}</span>
                <time className="shrink-0 text-[10px] text-slate-600" dateTime={message.createdAt}>
                  {new Date(message.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </time>
              </div>
              <p className="mt-1 break-words text-sm leading-5 text-slate-300">{message.text}</p>
            </li>
          ))
        )}
        <li aria-hidden="true" className="h-px list-none" ref={bottomRef} />
      </ol>

      {error && <p className="error-banner mt-3" role="alert">{error}</p>}
      {user ? (
        <form className="mt-4 flex gap-2 border-t border-white/[0.07] pt-4" onSubmit={sendMessage}>
          <label className="sr-only" htmlFor={messageInputId}>Write a message</label>
          <input
            autoComplete="off"
            className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#0a1310] px-4 py-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-lime-300"
            id={messageInputId}
            maxLength={300}
            onChange={(event) => setText(event.target.value)}
            placeholder="Say something to the stands…"
            value={text}
          />
          <button className="button-primary px-4" disabled={busy || !text.trim()} type="submit">
            {busy ? "…" : "Send"}
          </button>
        </form>
      ) : (
        <button className="button-secondary mt-4 w-full" onClick={onSignIn} type="button">
          Sign in to join the chat
        </button>
      )}
    </section>
  );
}
