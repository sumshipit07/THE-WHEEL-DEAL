"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";

// Only allow returning to a page on this site, e.g. "/dashboard/owner".
// Blocks full URLs and "//evil.com" tricks.
function safeNextPath(value: string | null): string | null {
  if (!value) {
    return null;
  }
  if (!value.startsWith("/")) {
    return null;
  }
  if (value.startsWith("//") || value.startsWith("/\\")) {
    return null;
  }
  return value;
}

const inputClass =
  "w-full rounded-xl border border-[var(--border)] bg-[var(--paper)] px-4 py-3 text-sm text-[var(--ink)] outline-none transition placeholder:text-[var(--ink-muted)]/60 focus:border-[var(--teal)] focus:ring-2 focus:ring-[var(--teal)]/10";

export default function LoginForm() {
  const initialized = useRef(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState("");
  const [notice, setNotice] = useState("");

  // Resend-confirmation state (only used when the email isn't confirmed yet).
  const [resending, setResending] = useState(false);
  const [resendWait, setResendWait] = useState(false);
  const [resendMessage, setResendMessage] = useState("");

  // Email confirmation links land here with tokens after "#".
  // We never use those tokens: remove them from the address bar straight away
  // and just tell the user what happened.
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    const fragment = window.location.hash;
    if (!fragment) {
      return;
    }

    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname + window.location.search
    );

    const params = new URLSearchParams(fragment.slice(1));

    if (params.get("error_code") || params.get("error")) {
      setError("That confirmation link has expired or was already used. Log in, or request a new link.");
      return;
    }

    if (params.get("type") === "signup" || params.get("type") === "email") {
      setNotice("Your email is confirmed. You can now log in.");
    }
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setErrorCode("");
    setResendMessage("");

    // 1. Basic checks in the browser. The backend checks again.
    if (!email.trim()) {
      setError("Enter your email address.");
      return;
    }
    if (!password) {
      setError("Enter your password.");
      return;
    }

    setLoading(true);

    try {
      // 2. Send to our Next.js server route. It sets the HttpOnly cookies.
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const data = await response.json().catch(() => null);

      // 3. Show a clear message for each kind of failure.
      if (!response.ok) {
        const code = data?.code || "";
        setErrorCode(code);

        if (response.status === 429) {
          setError("Too many attempts. Please wait a few minutes and try again.");
        } else if (code === "EMAIL_NOT_CONFIRMED") {
          setError("Please confirm your email before logging in. Check your inbox and spam folder.");
        } else if (code === "INVALID_CREDENTIALS" || code === "VALIDATION_FAILED") {
          setError("Incorrect email or password.");
        } else {
          setError(data?.message || "Unable to log in. Please try again.");
        }
        setLoading(false);
        return;
      }

      // 4. Logged in. Go to the page the user was trying to open, or their dashboard.
      setPassword("");
      const nextPath = safeNextPath(new URLSearchParams(window.location.search).get("next"));
      let destination = "/dashboard";
      if (nextPath) {
        destination = nextPath;
      } else if (typeof data?.data?.redirectTo === "string") {
        destination = data.data.redirectTo;
      }

      // full page load, so the server sees the new cookies
      window.location.assign(destination);
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
      setLoading(false);
    }
  }

  async function handleResend() {
    setResending(true);
    setResendMessage("");

    try {
      const response = await fetch("/api/auth/resend-confirmation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });

      if (response.status === 429) {
        setResendMessage("Too many attempts. Please wait a few minutes and try again.");
      } else if (!response.ok) {
        setResendMessage("We couldn't resend the email. Please try again shortly.");
      } else {
        setResendMessage("If your account still needs confirming, we've sent the email again.");
      }
    } catch {
      setResendMessage("We couldn't reach the server. Please try again.");
    } finally {
      setResending(false);

      // Block the button for 60 seconds so the email limit isn't used up.
      setResendWait(true);
      setTimeout(() => setResendWait(false), 60000);
    }
  }

  return (
    <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-7 shadow-sm sm:p-9">
      <div className="mb-8">
        <p className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-[var(--teal)]">
          Welcome Back
        </p>

        <h1 className="font-display text-4xl font-bold tracking-wide text-[var(--ink)]">
          Log In
        </h1>

        <p className="mt-3 text-sm leading-6 text-[var(--ink-muted)]">
          Log in to manage your rentals and listings.
        </p>
      </div>

      {notice && (
        <p
          role="status"
          className="mb-5 rounded-lg border border-[var(--teal)]/20 bg-[var(--teal)]/5 px-4 py-3 text-sm text-[var(--teal)]"
        >
          {notice}
        </p>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div>
          <label htmlFor="email" className="mb-2 block text-sm font-medium text-[var(--ink)]">
            Email Address
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={inputClass}
          />
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <label htmlFor="password" className="block text-sm font-medium text-[var(--ink)]">
              Password
            </label>
            <Link
              href="/forgot-password"
              className="text-xs font-semibold text-[var(--teal)] underline underline-offset-4"
            >
              Forgot password?
            </Link>
          </div>
          <div className="flex rounded-xl border border-[var(--border)] bg-[var(--paper)] focus-within:border-[var(--teal)]">
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="min-w-0 flex-1 rounded-xl bg-transparent px-4 py-3 text-sm text-[var(--ink)] outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="px-3 text-xs font-semibold text-[var(--teal)]"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            <p>{error}</p>
            {errorCode === "EMAIL_NOT_CONFIRMED" && (
              <div className="mt-2">
                <button
                  type="button"
                  onClick={handleResend}
                  disabled={resending || resendWait}
                  className="font-semibold underline disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {resending ? "Sending..." : "Resend confirmation email"}
                </button>
                {resendMessage && <p className="mt-2">{resendMessage}</p>}
              </div>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-[var(--teal)] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[var(--teal-deep)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? "Logging in..." : "Log In"}
        </button>

        <p className="text-center text-sm text-[var(--ink-muted)]">
          New to The Wheel Deal?{" "}
          <Link href="/signup" className="font-semibold text-[var(--teal)] underline underline-offset-4">
            Create an account
          </Link>
        </p>
      </form>

      <div className="mt-7 border-t border-[var(--border)] pt-5 text-center">
        <Link
          href="/"
          className="text-sm font-medium text-[var(--ink-muted)] transition hover:text-[var(--teal)]"
        >
          ← Back to The Wheel Deal
        </Link>
      </div>
    </div>
  );
}