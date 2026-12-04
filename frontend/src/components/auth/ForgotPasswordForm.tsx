"use client";

import { useState, type FormEvent } from "react";

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setSuccess(false);
    setLoading(true);

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: email.trim() }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          data?.message || "Unable to process your request. Please try again."
        );
      }

      setSuccess(true);
      setEmail("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-7 shadow-sm sm:p-9">
      <div className="mb-8">
        <p className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-[var(--teal)]">
          Account Recovery
        </p>

        <h1 className="font-display text-4xl font-bold tracking-wide text-[var(--ink)]">
          Forgot Password?
        </h1>

        <p className="mt-3 text-sm leading-6 text-[var(--ink-muted)]">
          No worries. Enter your registered email address and we&apos;ll send
          you a link to reset your password.
        </p>
      </div>

      {success ? (
        <div
          role="status"
          className="rounded-xl border border-[var(--teal)]/20 bg-[var(--teal)]/5 p-5"
        >
          <h2 className="font-semibold text-[var(--teal)]">
            Check your inbox
          </h2>

          <p className="mt-2 text-sm leading-6 text-[var(--ink-muted)]">
            If an account exists for that email address, we&apos;ve sent a
            password reset link. Please check your inbox and spam folder.
          </p>

          <button
            type="button"
            onClick={() => setSuccess(false)}
            className="mt-5 text-sm font-semibold text-[var(--teal)] underline underline-offset-4"
          >
            Try another email
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label
              htmlFor="email"
              className="mb-2 block text-sm font-medium text-[var(--ink)]"
            >
              Email Address
            </label>

            <input
              id="email"
              type="email"
              name="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--paper)] px-4 py-3 text-sm text-[var(--ink)] outline-none transition placeholder:text-[var(--ink-muted)]/60 focus:border-[var(--teal)] focus:ring-2 focus:ring-[var(--teal)]/10"
            />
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
            disabled={loading || !email.trim()}
            className="w-full rounded-xl bg-[var(--teal)] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[var(--teal-deep)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Sending reset link..." : "Send Reset Link"}
          </button>
        </form>
      )}

      <div className="mt-7 border-t border-[var(--border)] pt-5 text-center">
        <a
          href="/"
          className="text-sm font-medium text-[var(--ink-muted)] transition hover:text-[var(--teal)]"
        >
          ← Back to The Wheel Deal
        </a>
      </div>
    </div>
  );
}