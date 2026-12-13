import { useEffect, useState } from "react";
import { LogIn, LogOut, Mail, ShieldCheck, UserPlus, X } from "lucide-react";
import clsx from "clsx";
import { useApp } from "@/context/AppContext";
import { Button } from "@/components/ui/Button";

export function AuthDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const {
    user,
    authBusy,
    authError,
    authNotice,
    signIn,
    signUp,
    signOut,
    clearAuthMessages,
  } = useApp();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    if (!open) return;
    clearAuthMessages();
    setPassword("");
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, clearAuthMessages]);

  if (!open) return null;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!email.trim() || password.length < 6) return;
    if (mode === "signin") void signIn(email.trim(), password);
    else void signUp(email.trim(), password);
  };

  return (
    <div
      className="fixed inset-0 z-[1300] flex items-end justify-center bg-navy/45 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Account"
        className="animate-sheet w-full overflow-hidden rounded-t-2xl bg-surface shadow-2xl sm:max-w-[420px] sm:rounded-2xl sm:border sm:border-line"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">
              JomNaikLive account
            </p>
            <h2 className="mt-0.5 text-[16px] font-bold text-ink">
              {user ? "Your account" : mode === "signin" ? "Sign in" : "Create an account"}
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-surface-3 hover:text-ink"
          >
            <X className="size-4" />
          </button>
        </div>

        {user ? (
          <div className="px-5 py-5">
            <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-2 px-3.5 py-3">
              <span className="flex size-9 items-center justify-center rounded-full bg-navy text-[12px] font-bold text-white">
                {(user.email ?? "?").slice(0, 1).toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="truncate text-[12.5px] font-semibold text-ink">{user.email}</p>
                <p className="text-[10.5px] text-muted">Saved places sync through Supabase RLS</p>
              </div>
            </div>
            <Button
              variant="secondary"
              size="md"
              className="mt-4 w-full"
              onClick={() => {
                void signOut();
                onClose();
              }}
              disabled={authBusy}
            >
              <LogOut className="size-4" /> Sign out
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} className="px-5 py-5">
            <p className="flex items-start gap-2 rounded-lg bg-surface-2 px-3 py-2.5 text-[11px] leading-relaxed text-muted">
              <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-green" />
              Sign in only to sync saved stops across devices. The app is fully usable as a guest.
            </p>

            <label className="mt-4 block text-[11px] font-semibold text-ink" htmlFor="auth-email">
              Email
            </label>
            <div className="relative mt-1">
              <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                required
                className="h-10 w-full rounded-xl border border-line bg-surface-2 pl-9 pr-3 text-[13px] font-medium text-ink outline-none placeholder:text-muted/80 focus:border-green/50"
              />
            </div>

            <label className="mt-3 block text-[11px] font-semibold text-ink" htmlFor="auth-password">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="At least 6 characters"
              minLength={6}
              required
              className="mt-1 h-10 w-full rounded-xl border border-line bg-surface-2 px-3 text-[13px] font-medium text-ink outline-none placeholder:text-muted/80 focus:border-green/50"
            />

            {authError && (
              <p className="mt-3 rounded-lg border border-red/25 bg-red/[0.05] px-3 py-2 text-[11.5px] text-red" role="alert">
                {authError}
              </p>
            )}
            {authNotice && (
              <p className="mt-3 rounded-lg border border-green/25 bg-mint px-3 py-2 text-[11.5px] text-green-700 dark:bg-brand/10 dark:text-green">
                {authNotice}
              </p>
            )}

            <Button type="submit" size="md" className="mt-4 w-full" disabled={authBusy}>
              {mode === "signin" ? <LogIn className="size-4" /> : <UserPlus className="size-4" />}
              {authBusy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}
            </Button>

            <button
              type="button"
              onClick={() => {
                setMode(mode === "signin" ? "signup" : "signin");
                clearAuthMessages();
              }}
              className={clsx("mt-3 w-full text-center text-[11.5px] font-semibold text-green-700 hover:underline dark:text-green")}
            >
              {mode === "signin" ? "Need an account? Sign up" : "Already have an account? Sign in"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
