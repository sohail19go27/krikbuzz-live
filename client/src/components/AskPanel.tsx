"use client";

import { useId, useState, type FormEvent } from "react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

interface AskPanelProps {
  matchId: string;
  onSignIn: () => void;
}

interface AnswerResponse {
  answer: string;
}

const examples = [
  "Who is the top scorer?",
  "What is the current run rate?",
  "Who took the most wickets?"
];

export function AskPanel({ matchId, onSignIn }: AskPanelProps) {
  const { user, token } = useAuth();
  const questionInputId = useId();
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function ask(questionText: string) {
    if (!token) {
      onSignIn();
      return;
    }
    setQuestion(questionText);
    setError(null);
    setAnswer(null);
    setBusy(true);
    try {
      const result = await apiFetch<AnswerResponse>(
        `/api/matches/${encodeURIComponent(matchId)}/ask`,
        {
          method: "POST",
          token,
          body: JSON.stringify({ question: questionText })
        }
      );
      setAnswer(result.answer);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "The match analyst is unavailable.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (question.trim().length >= 2) void ask(question.trim());
  }

  return (
    <section aria-labelledby="ask-title" className="panel-card">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">Grounded in this match</p>
          <h2 className="panel-title" id="ask-title">Ask the Match</h2>
        </div>
        <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-2xl bg-violet-300/10 text-lg text-violet-200">✦</span>
      </div>
      <p className="mb-5 text-sm leading-6 text-slate-400">
        Ask about the live scorecard. Answers use match data only—no guesses, no outside stats.
      </p>

      <div className="flex flex-wrap gap-2">
        {examples.map((example) => (
          <button
            className="rounded-full border border-white/10 px-3 py-2 text-xs text-slate-300 transition hover:border-violet-200/40 hover:text-white disabled:opacity-50"
            disabled={busy}
            key={example}
            onClick={() => void ask(example)}
            type="button"
          >
            {example}
          </button>
        ))}
      </div>

      <form className="mt-5 space-y-3" onSubmit={submit}>
        <label className="sr-only" htmlFor={questionInputId}>Ask a question about the match</label>
        <textarea
          className="min-h-24 w-full resize-y rounded-2xl border border-white/10 bg-[#0a1310] px-4 py-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-violet-300"
          id={questionInputId}
          maxLength={300}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="Ask about the score, batters, or bowlers…"
          value={question}
        />
        {user ? (
          <button className="button-primary w-full" disabled={busy || question.trim().length < 2} type="submit">
            {busy ? "Checking the scorecard…" : "Ask the match"}
          </button>
        ) : (
          <button className="button-secondary w-full" onClick={onSignIn} type="button">
            Sign in to ask a question
          </button>
        )}
      </form>

      {busy && (
        <div aria-label="Generating a grounded answer" className="mt-5 space-y-2 rounded-2xl bg-white/[0.04] p-5">
          <div className="h-3 w-4/5 animate-pulse rounded bg-white/10" />
          <div className="h-3 w-3/5 animate-pulse rounded bg-white/[0.06]" />
        </div>
      )}
      {error && <p className="error-banner mt-5" role="alert">{error}</p>}
      {answer && (
        <div className="mt-5 rounded-2xl border border-violet-200/10 bg-violet-200/[0.06] p-5">
          <p className="text-xs font-bold uppercase tracking-widest text-violet-200">Match analyst</p>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-200">{answer}</p>
        </div>
      )}
    </section>
  );
}
