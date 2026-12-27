"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent
} from "react";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

interface AuthModalProps {
  onClose: () => void;
  initialMode?: AuthMode;
}

type AuthMode = "login" | "signup";

export function AuthModal({ onClose, initialMode = "login" }: AuthModalProps) {
  const { login, signup } = useAuth();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    emailRef.current?.focus();
  }, []);

  function handleDialogKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      onClose();
      return;
    }
    if (event.key !== "Tab" || !dialogRef.current) return;

    const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled])'
    );
    const first = focusable.item(0);
    const last = focusable.item(focusable.length - 1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (mode === "signup" && !name.trim()) {
      setError("Enter your name to create an account.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setBusy(true);
    try {
      if (mode === "login") {
        await login(email, password);
      } else {
        await signup(email, password, name.trim());
      }
      onClose();
    } catch (authError) {
      setError(
        authError instanceof ApiError
          ? authError.message
          : "We couldn't reach the server. Please try again."
      );
    } finally {
      setBusy(false);
    }
  }

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setError(null);
  }

  function handleModeKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const nextMode = mode === "login" ? "signup" : "login";
    switchMode(nextMode);
    document.getElementById(`auth-tab-${nextMode}`)?.focus();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#06100ddd] p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        aria-labelledby="auth-title"
        aria-modal="true"
        className="w-full max-w-md rounded-3xl border border-white/10 bg-[#101b17] p-6 shadow-2xl sm:p-8"
        onKeyDown={handleDialogKeyDown}
        ref={dialogRef}
        role="dialog"
      >
        <div className="mb-6 flex items-start justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-lime-300">
              Join the match
            </p>
            <h2 className="mt-2 text-2xl font-black" id="auth-title">
              {mode === "login" ? "Welcome back" : "Create your account"}
            </h2>
          </div>
          <button
            aria-label="Close sign-in dialog"
            className="rounded-full p-2 text-slate-400 transition hover:bg-white/10 hover:text-white"
            onClick={onClose}
            type="button"
          >
            <span aria-hidden="true">✕</span>
          </button>
        </div>

        <div aria-label="Account access" className="grid grid-cols-2 rounded-xl bg-black/20 p-1" role="tablist">
          {(["login", "signup"] as const).map((tab) => (
            <button
              aria-selected={mode === tab}
              className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                mode === tab ? "bg-lime-300 text-[#132017]" : "text-slate-400 hover:text-white"
              }`}
              id={`auth-tab-${tab}`}
              key={tab}
              onClick={() => switchMode(tab)}
              onKeyDown={handleModeKeyDown}
              role="tab"
              tabIndex={mode === tab ? 0 : -1}
              type="button"
            >
              {tab === "login" ? "Log in" : "Sign up"}
            </button>
          ))}
        </div>

        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          {mode === "signup" && (
            <label className="block text-sm font-medium text-slate-300">
              Name
              <input
                autoComplete="name"
                className="mt-2 w-full rounded-xl border border-white/10 bg-[#0a1310] px-4 py-3 text-white outline-none transition placeholder:text-slate-600 focus:border-lime-300"
                maxLength={80}
                onChange={(event) => setName(event.target.value)}
                required
                value={name}
              />
            </label>
          )}
          <label className="block text-sm font-medium text-slate-300">
            Email
            <input
              autoComplete="email"
              className="mt-2 w-full rounded-xl border border-white/10 bg-[#0a1310] px-4 py-3 text-white outline-none transition placeholder:text-slate-600 focus:border-lime-300"
              onChange={(event) => setEmail(event.target.value)}
              ref={emailRef}
              required
              type="email"
              value={email}
            />
          </label>
          <label className="block text-sm font-medium text-slate-300">
            Password
            <input
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              className="mt-2 w-full rounded-xl border border-white/10 bg-[#0a1310] px-4 py-3 text-white outline-none transition placeholder:text-slate-600 focus:border-lime-300"
              minLength={6}
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
            <span className="mt-1 block text-xs text-slate-500">At least 6 characters</span>
          </label>

          {error && (
            <p className="rounded-xl border border-rose-300/20 bg-rose-400/10 px-4 py-3 text-sm text-rose-200" role="alert">
              {error}
            </p>
          )}

          <button
            className="w-full rounded-xl bg-lime-300 px-4 py-3 font-bold text-[#122018] transition hover:bg-lime-200 disabled:cursor-not-allowed disabled:opacity-60"
            disabled={busy}
            type="submit"
          >
            {busy ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
          </button>
        </form>
      </div>
    </div>
  );
}
