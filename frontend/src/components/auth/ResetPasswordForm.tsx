"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

type RecoverySession = {
  accessToken: string;
  refreshToken: string;
};

export default function ResetPasswordForm() {
  const initialized = useRef(false);

  const [session, setSession] = useState<RecoverySession | null>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [sessionChecked, setSessionChecked] = useState(false);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    const fragment = window.location.hash;

    // Remove recovery tokens from the URL immediately.
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname + window.location.search
    );

    if (!fragment) {
      setError("Reset session missing. Please request a new reset link.");
      setSessionChecked(true);
      return;
    }

    const params = new URLSearchParams(fragment.slice(1));

    const accessToken = params.get("access_token");
    const refreshToken = params.get("refresh_token");
    const type = params.get("type");

    if (!accessToken || !refreshToken || type !== "recovery") {
      setError("Invalid or incomplete reset link. Please request a new one.");
      setSessionChecked(true);
      return;
    }

    setSession({ accessToken, refreshToken });
    setSessionChecked(true);
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!session) {
      setError("Recovery session unavailable. Please request a new link.");
      return;
    }

    if (password.length < 8 || password.length > 72) {
      setError("Password must be between 8 and 72 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Your passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.accessToken}`,
        },
        body: JSON.stringify({
          refreshToken: session.refreshToken,
          password,
        }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          data?.message ||
            "Unable to reset your password. Please request a new link."
        );
      }

      setSuccess(true);
      setSession(null);
      setPassword("");
      setConfirmPassword("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  }

  if (!sessionChecked) {
    return (
      <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center shadow-sm">
        <p className="text-sm text-[var(--ink-muted)]">
          Verifying your reset link...
        </p>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-7 shadow-sm sm:p-9">
      <div className="mb-8">
        <p className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-[var(--teal)]">
          Account Security
        </p>

        <h1 className="font-display text-4xl font-bold tracking-wide text-[var(--ink)]">
          Reset Password
        </h1>

        <p className="mt-3 text-sm leading-6 text-[var(--ink-muted)]">
          Choose a new password for your The Wheel Deal account.
        </p>
      </div>

      {success ? (
        <div
          role="status"
          className="rounded-xl border border-[var(--teal)]/20 bg-[var(--teal)]/5 p-5"
        >
          <h2 className="font-semibold text-[var(--teal)]">
            Password updated successfully
          </h2>

          <p className="mt-2 text-sm leading-6 text-[var(--ink-muted)]">
            Your password has been changed. You can now sign in using your
            new password.
          </p>

          <a
            href="/"
            className="mt-5 inline-block rounded-xl bg-[var(--teal)] px-5 py-3 text-sm font-semibold text-white hover:bg-[var(--teal-deep)]"
          >
            Return to The Wheel Deal
          </a>
        </div>
      ) : !session ? (
        <div>
          {error && (
            <p
              role="alert"
              className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </p>
          )}

          <a
            href="/forgot-password"
            className="mt-6 inline-block text-sm font-semibold text-[var(--teal)] underline"
          >
            Request a new reset link
          </a>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label
              htmlFor="password"
              className="mb-2 block text-sm font-medium text-[var(--ink)]"
            >
              New Password
            </label>

            <div className="flex rounded-xl border border-[var(--border)] bg-[var(--paper)] focus-within:border-[var(--teal)]">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                className="min-w-0 flex-1 rounded-xl bg-transparent px-4 py-3 text-sm text-[var(--ink)] outline-none"
                placeholder="Enter your new password"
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

          <div>
            <label
              htmlFor="confirmPassword"
              className="mb-2 block text-sm font-medium text-[var(--ink)]"
            >
              Confirm New Password
            </label>

            <div className="flex rounded-xl border border-[var(--border)] bg-[var(--paper)] focus-within:border-[var(--teal)]">
              <input
                id="confirmPassword"
                type={showConfirmPassword ? "text" : "password"}
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
                className="min-w-0 flex-1 rounded-xl bg-transparent px-4 py-3 text-sm text-[var(--ink)] outline-none"
                placeholder="Re-enter your new password"
              />

              <button
                type="button"
                onClick={() =>
                  setShowConfirmPassword((value) => !value)
                }
                className="px-3 text-xs font-semibold text-[var(--teal)]"
                aria-label={
                  showConfirmPassword ? "Hide password" : "Show password"
                }
              >
                {showConfirmPassword ? "Hide" : "Show"}
              </button>
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || !password || !confirmPassword}
            className="w-full rounded-xl bg-[var(--teal)] px-5 py-3.5 text-sm font-semibold text-white hover:bg-[var(--teal-deep)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Updating password..." : "Update Password"}
          </button>

          <p className="text-xs leading-5 text-[var(--ink-muted)]">
            Your password must contain between 8 and 72 characters.
          </p>
        </form>
      )}

      <div className="mt-7 border-t border-[var(--border)] pt-5 text-center">
        <a
          href="/"
          className="text-sm font-medium text-[var(--ink-muted)] hover:text-[var(--teal)]"
        >
          ← Back to The Wheel Deal
        </a>
      </div>
    </div>
  );
}