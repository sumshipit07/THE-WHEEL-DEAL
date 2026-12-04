"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

type AccountType = "owner" | "renter" | "both";

// One error message per form field, e.g. { email: "Enter a valid email address." }
type FieldErrors = Record<string, string>;

// The three account choices shown as cards.
const ACCOUNT_OPTIONS: { value: AccountType; title: string; description: string }[] = [
  { value: "renter", title: "Renter", description: "I want to rent vehicles." },
  { value: "owner", title: "Owner", description: "I want to list my vehicles." },
  { value: "both", title: "Both", description: "I want to rent and list." },
];

// Same rules as the backend. The backend still checks everything again.
function validate(
  fullName: string,
  email: string,
  password: string,
  confirmPassword: string,
  accountType: AccountType | ""
): FieldErrors {
  const errors: FieldErrors = {};

  const name = fullName.trim();
  if (name.length < 2) {
    errors.fullName = "Full name must be at least 2 characters.";
  } else if (name.length > 120) {
    errors.fullName = "Full name must be at most 120 characters.";
  }

  // simple check: something@something.something
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailPattern.test(email.trim())) {
    errors.email = "Enter a valid email address.";
  }

  if (password.length < 8) {
    errors.password = "Password must be at least 8 characters.";
  } else if (password.length > 72) {
    errors.password = "Password must be at most 72 characters.";
  }

  if (confirmPassword !== password) {
    errors.confirmPassword = "Your passwords do not match.";
  }

  if (accountType === "") {
    errors.accountType = "Choose how you want to use The Wheel Deal.";
  }

  return errors;
}

// Turn the backend's error list into one message per field.
function readFieldErrors(data: unknown): FieldErrors {
  const result: FieldErrors = {};
  if (typeof data !== "object" || data === null) {
    return result;
  }

  const errors = (data as { errors?: unknown }).errors;
  if (!Array.isArray(errors)) {
    return result;
  }

  for (const item of errors) {
    const field = (item as { field?: unknown }).field;
    const message = (item as { message?: unknown }).message;
    if (typeof field === "string" && typeof message === "string" && !result[field]) {
      result[field] = message;
    }
  }
  return result;
}

const inputClass =
  "w-full rounded-xl border border-[var(--border)] bg-[var(--paper)] px-4 py-3 text-sm text-[var(--ink)] outline-none transition placeholder:text-[var(--ink-muted)]/60 focus:border-[var(--teal)] focus:ring-2 focus:ring-[var(--teal)]/10";

export default function SignupForm() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [accountType, setAccountType] = useState<AccountType | "">("");

  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState("");

  // Set after a successful signup.
  const [signedUpEmail, setSignedUpEmail] = useState("");
  const [needsConfirmation, setNeedsConfirmation] = useState(true);

  // Resend-confirmation state.
  const [resending, setResending] = useState(false);
  const [resendWait, setResendWait] = useState(false);
  const [resendMessage, setResendMessage] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setErrorCode("");

    // 1. Check the form in the browser first.
    const errors = validate(fullName, email, password, confirmPassword, accountType);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setLoading(true);

    try {
      // 2. Send it to our Next.js server route (never straight to the backend).
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          password,
          accountType,
        }),
      });

      const data = await response.json().catch(() => null);

      // 3. Show the backend's error, field by field when it gives them.
      if (!response.ok) {
        setFieldErrors(readFieldErrors(data));
        setErrorCode(data?.code || "");

        if (response.status === 429) {
          setError("Too many attempts. Please wait a few minutes and try again.");
        } else {
          setError(data?.message || "Unable to create your account. Please try again.");
        }
        return;
      }

      // 4. Success: clear the passwords and show the next step.
      setSignedUpEmail(data?.data?.email || email.trim());
      setNeedsConfirmation(data?.data?.requiresEmailConfirmation !== false);
      setPassword("");
      setConfirmPassword("");
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
    } finally {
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
        body: JSON.stringify({ email: signedUpEmail }),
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
          Join The Wheel Deal
        </p>

        <h1 className="font-display text-4xl font-bold tracking-wide text-[var(--ink)]">
          Create Account
        </h1>

        <p className="mt-3 text-sm leading-6 text-[var(--ink-muted)]">
          Rent vehicles near you, list your own, or do both with one account.
        </p>
      </div>

      {signedUpEmail ? (
        <div
          role="status"
          className="rounded-xl border border-[var(--teal)]/20 bg-[var(--teal)]/5 p-5"
        >
          {needsConfirmation ? (
            <>
              <h2 className="font-semibold text-[var(--teal)]">Check your inbox</h2>

              <p className="mt-2 text-sm leading-6 text-[var(--ink-muted)]">
                We&apos;ve sent a confirmation link to{" "}
                <span className="font-medium text-[var(--ink)]">{signedUpEmail}</span>.
                Click it to activate your account, then log in. Check your spam
                folder if you can&apos;t see it.
              </p>

              <button
                type="button"
                onClick={handleResend}
                disabled={resending || resendWait}
                className="mt-5 text-sm font-semibold text-[var(--teal)] underline underline-offset-4 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {resending ? "Sending..." : "Resend confirmation email"}
              </button>

              {resendMessage && (
                <p className="mt-3 text-sm text-[var(--ink-muted)]">{resendMessage}</p>
              )}
            </>
          ) : (
            <>
              <h2 className="font-semibold text-[var(--teal)]">Account created</h2>

              <p className="mt-2 text-sm leading-6 text-[var(--ink-muted)]">
                Your account is ready. Please log in to continue.
              </p>
            </>
          )}

          <Link
            href="/login"
            className="mt-5 block rounded-xl bg-[var(--teal)] px-5 py-3 text-center text-sm font-semibold text-white transition hover:bg-[var(--teal-deep)]"
          >
            Go to Log In
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div>
            <label htmlFor="fullName" className="mb-2 block text-sm font-medium text-[var(--ink)]">
              Full Name
            </label>
            <input
              id="fullName"
              type="text"
              autoComplete="name"
              placeholder="Your full name"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              className={inputClass}
            />
            {fieldErrors.fullName && (
              <p className="mt-1.5 text-xs text-red-700">{fieldErrors.fullName}</p>
            )}
          </div>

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
            {fieldErrors.email && (
              <p className="mt-1.5 text-xs text-red-700">{fieldErrors.email}</p>
            )}
          </div>

          <div>
            <label htmlFor="password" className="mb-2 block text-sm font-medium text-[var(--ink)]">
              Password
            </label>
            <div className="flex rounded-xl border border-[var(--border)] bg-[var(--paper)] focus-within:border-[var(--teal)]">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="8 to 72 characters"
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
            {fieldErrors.password && (
              <p className="mt-1.5 text-xs text-red-700">{fieldErrors.password}</p>
            )}
          </div>

          <div>
            <label htmlFor="confirmPassword" className="mb-2 block text-sm font-medium text-[var(--ink)]">
              Confirm Password
            </label>
            <input
              id="confirmPassword"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              placeholder="Re-enter your password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              className={inputClass}
            />
            {fieldErrors.confirmPassword && (
              <p className="mt-1.5 text-xs text-red-700">{fieldErrors.confirmPassword}</p>
            )}
          </div>

          <fieldset>
            <legend className="mb-2 block text-sm font-medium text-[var(--ink)]">
              I want to
            </legend>
            <div className="grid grid-cols-3 gap-2">
              {ACCOUNT_OPTIONS.map((option) => {
                const selected = accountType === option.value;
                return (
                  <label
                    key={option.value}
                    className={
                      "cursor-pointer rounded-xl border p-3 text-center transition " +
                      (selected
                        ? "border-[var(--teal)] bg-[var(--teal)]/5"
                        : "border-[var(--border)] bg-[var(--paper)] hover:border-[var(--teal)]/50")
                    }
                  >
                    <input
                      type="radio"
                      name="accountType"
                      value={option.value}
                      checked={selected}
                      onChange={() => setAccountType(option.value)}
                      className="sr-only"
                    />
                    <span className="block text-sm font-semibold text-[var(--ink)]">
                      {option.title}
                    </span>
                    <span className="mt-1 block text-[11px] leading-4 text-[var(--ink-muted)]">
                      {option.description}
                    </span>
                  </label>
                );
              })}
            </div>
            {fieldErrors.accountType && (
              <p className="mt-1.5 text-xs text-red-700">{fieldErrors.accountType}</p>
            )}
          </fieldset>

          {error && (
            <div role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
              <p>{error}</p>
              {errorCode === "EMAIL_ALREADY_REGISTERED" && (
                <p className="mt-2">
                  <Link href="/login" className="font-semibold underline">
                    Log in
                  </Link>{" "}
                  or{" "}
                  <Link href="/forgot-password" className="font-semibold underline">
                    reset your password
                  </Link>
                  .
                </p>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[var(--teal)] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[var(--teal-deep)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Creating account..." : "Create Account"}
          </button>

          <p className="text-center text-sm text-[var(--ink-muted)]">
            Already have an account?{" "}
            <Link href="/login" className="font-semibold text-[var(--teal)] underline underline-offset-4">
              Log in
            </Link>
          </p>
        </form>
      )}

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