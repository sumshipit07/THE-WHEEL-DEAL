import { Role } from "@prisma/client";
import {
    isAuthApiError,
    isAuthError,
    isAuthRetryableFetchError,
    isAuthSessionMissingError,
} from "@supabase/supabase-js";
import { prisma } from "../../config/prisma";
import { createAuthClient, supabaseAdmin } from "../../config/supabase";
import { env } from "../../config/env";
import { AppError } from "../../utils/AppError";
import { logger } from "../../shared/logging/logger";
import { getUserProfile } from "../users/user.service";
import {
    RegisterInput,
    LoginInput,
    ForgotPasswordInput,
    ResetPasswordInput,
    ResetPasswordSessionInput,
} from "./auth.schemas";

// "owner" / "renter" / "both" -> list of database roles
export function accountTypeToRoles(accountType: "owner" | "renter" | "both"): Role[] {
    if (accountType === "owner") {
        return ["OWNER"];
    }
    if (accountType === "renter") {
        return ["RENTER"];
    }
    return ["OWNER", "RENTER"];
}

// Keep only the session fields the frontend needs
function shapeSession(session: { access_token: string; refresh_token: string; expires_at?: number; expires_in: number }) {
    return {
        accessToken: session.access_token,
        refreshToken: session.refresh_token,
        expiresIn: session.expires_in,
        expiresAt: session.expires_at || null,
    };
}

// ---------- Register ----------
export async function register(input: RegisterInput) {
    const roles = accountTypeToRoles(input.accountType);

    // Create the Supabase Auth account.
    // The roles travel in the metadata; the database trigger reads them once and
    // creates the users row + user_roles rows in the same transaction.
    const supabase = createAuthClient();
    const result = await supabase.auth.signUp({
        email: input.email,
        password: input.password,
        options: {
            emailRedirectTo: env.EMAIL_REDIRECT_URL,
            data: {
                full_name: input.fullName,
                roles: roles,
            },
        },
    });

    // Supabase refused the signup
    if (result.error) {
        const code = result.error.code || "";
        if (code === "user_already_exists" || code === "email_exists") {
            throw new AppError(409, "EMAIL_ALREADY_REGISTERED", "An account with this email already exists.");
        }
        if (code === "weak_password") {
            throw new AppError(400, "WEAK_PASSWORD", result.error.message);
        }
        if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit") {
            throw new AppError(429, "TOO_MANY_REQUESTS", "Too many attempts. Please wait a minute and try again.");
        }
        if (code === "signup_disabled") {
            throw new AppError(403, "SIGNUP_DISABLED", "New signups are currently disabled.");
        }
        throw new AppError(400, "SIGNUP_FAILED", result.error.message);
    }

    const user = result.data.user;
    if (!user) {
        throw new AppError(500, "SIGNUP_FAILED", "Signup did not return a user.");
    }

    // When email confirmation is on, Supabase hides "email already used" by returning
    // a user with no identities. Treat that as a duplicate.
    if (user.identities && user.identities.length === 0) {
        throw new AppError(409, "EMAIL_ALREADY_REGISTERED", "An account with this email already exists.");
    }

    // With email confirmation ON there is no session yet: the user must click the email link.
    // With it OFF the user is logged in immediately.
    const session = result.data.session;
    if (!session) {
        return {
            requiresEmailConfirmation: true,
            user: { id: user.id, email: user.email, roles: roles },
            session: null,
        };
    }

    const profile = await getUserProfile(user.id);
    return {
        requiresEmailConfirmation: false,
        user: profile,
        session: shapeSession(session),
    };
}

// End ONE Supabase session (the one this access token belongs to).
// Scope "local" = only this session. The default scope is "global", which would
// log the user out on every device, so we always pass "local" explicitly.
// Never throws: if cleanup fails we log it (without the token) and carry on,
// so the caller can still return its intended error.
async function endSessionQuietly(accessToken: string, userId: string, reason: string) {
    try {
        const result = await supabaseAdmin.auth.admin.signOut(accessToken, "local");
        if (result.error) {
            logger.warn(
                {
                    userId: userId,
                    reason: reason,
                    errorName: result.error.name,
                    errorCode: result.error.code,
                    errorStatus: result.error.status,
                },
                "Could not end Supabase session during login cleanup"
            );
        }
    } catch (error) {
        let errorName = "UnknownError";
        if (error instanceof Error) {
            errorName = error.name;
        }
        logger.warn(
            { userId: userId, reason: reason, errorName: errorName },
            "Could not end Supabase session during login cleanup"
        );
    }
}

// ---------- Login ----------
export async function login(input: LoginInput) {
    const supabase = createAuthClient();
    const result = await supabase.auth.signInWithPassword({
        email: input.email,
        password: input.password,
    });

    if (result.error) {
        const code = result.error.code || "";
        if (code === "email_not_confirmed") {
            throw new AppError(403, "EMAIL_NOT_CONFIRMED", "Please confirm your email before logging in.");
        }
        if (code === "over_request_rate_limit") {
            throw new AppError(429, "TOO_MANY_REQUESTS", "Too many attempts. Please wait a minute and try again.");
        }
        // same message for wrong email and wrong password (do not reveal which)
        throw new AppError(401, "INVALID_CREDENTIALS", "Incorrect email or password.");
    }

    const session = result.data.session;
    if (!session) {
        throw new AppError(401, "INVALID_CREDENTIALS", "Incorrect email or password.");
    }
    const userId = result.data.user.id;

    // From here on a Supabase session EXISTS.
    // If anything below fails, that session must be ended before we return an error.

    // load roles from our database and decide where the user goes
    let profile;
    try {
        profile = await getUserProfile(userId);
    } catch (error) {
        // the profile row is missing: end the new session, then report it
        if (error instanceof AppError && error.code === "PROFILE_NOT_FOUND") {
            await endSessionQuietly(session.access_token, userId, "PROFILE_NOT_FOUND");
            throw new AppError(
                403,
                "PROFILE_NOT_FOUND",
                "Your account setup is incomplete. Please contact support."
            );
        }

        // any other failure (for example the database is down): still end the session,
        // then pass the original error on unchanged
        await endSessionQuietly(session.access_token, userId, "PROFILE_LOAD_FAILED");
        throw error;
    }

    // blocked accounts cannot log in
    if (profile.accountStatus !== "ACTIVE") {
        await endSessionQuietly(session.access_token, userId, "ACCOUNT_NOT_ACTIVE");
        throw new AppError(403, "ACCOUNT_NOT_ACTIVE", "Your account is not active.");
    }

    return {
        user: profile,
        session: shapeSession(session),
        // "owner" | "renter" -> go straight there, "select" -> show dashboard picker
        redirectTo: profile.defaultDashboard,
    };
}

// ---------- Refresh the access token ----------
export async function refresh(refreshToken: string) {
    const supabase = createAuthClient();
    const result = await supabase.auth.refreshSession({ refresh_token: refreshToken });

    if (result.error || !result.data.session) {
        throw new AppError(401, "INVALID_REFRESH_TOKEN", "Your session has expired. Please log in again.");
    }

    return { session: shapeSession(result.data.session) };
}

// ---------- Logout (ends this device's session) ----------
export async function logout(accessToken: string) {
    const result = await supabaseAdmin.auth.admin.signOut(accessToken, "local");
    if (result.error) {
        throw new AppError(400, "LOGOUT_FAILED", result.error.message);
    }
}

// ---------- Resend the confirmation email ----------
export async function resendConfirmation(email: string) {
    const supabase = createAuthClient();
    await supabase.auth.resend({
        type: "signup",
        email: email,
        options: { emailRedirectTo: env.EMAIL_REDIRECT_URL },
    });
    // always the same answer, so nobody can test which emails are registered
}

// ---------- Forgot password (send the reset email) ----------

// Build a frontend page address from the same origin as EMAIL_REDIRECT_URL.
// Example: EMAIL_REDIRECT_URL = http://localhost:3001/login  ->  http://localhost:3001/reset-password
function buildFrontendUrl(path: string): string {
    let origin = "";
    try {
        origin = new URL(env.EMAIL_REDIRECT_URL).origin;
    } catch (error) {
        // misconfiguration: the same for every email, so it reveals nothing about accounts
        logger.error("EMAIL_REDIRECT_URL is not a valid URL; cannot build the password reset link");
        throw new AppError(500, "PASSWORD_RESET_UNAVAILABLE", "Password reset is temporarily unavailable.");
    }
    return origin + path;
}

export async function forgotPassword(input: ForgotPasswordInput) {
    // where the reset email link should send the user
    const redirectTo = buildFrontendUrl("/reset-password");

    // ask Supabase to email a recovery link (fresh client per request, like login)
    try {
        const supabase = createAuthClient();
        const result = await supabase.auth.resetPasswordForEmail(input.email, {
            redirectTo: redirectTo,
        });

        // Any Supabase error is logged and then ignored. Rate limits and email-sending
        // failures can happen only for existing accounts, so reporting them would reveal
        // which emails are registered. Only safe details are logged (no email, no tokens).
        if (result.error) {
            logger.warn(
                {
                    errorName: result.error.name,
                    errorCode: result.error.code,
                    errorStatus: result.error.status,
                },
                "Password reset email request failed"
            );
        }
    } catch (error) {
        // unexpected failure (for example the library threw): same treatment
        let errorName = "UnknownError";
        if (error instanceof Error) {
            errorName = error.name;
        }
        logger.warn({ errorName: errorName }, "Password reset email request failed");
    }

    // always the same answer, whether or not the email has an account
}

// ---------- Reset password (set a new password from the email link) ----------

// Turn a Supabase error into safe details for the logs (never tokens, hashes or passwords)
function safeErrorDetails(error: unknown) {
    const details = { errorName: "UnknownError", errorCode: "", errorStatus: 0 };
    if (error instanceof Error) {
        details.errorName = error.name;
    }
    const maybe = error as { code?: string; status?: number };
    if (maybe && typeof maybe.code === "string") {
        details.errorCode = maybe.code;
    }
    if (maybe && typeof maybe.status === "number") {
        details.errorStatus = maybe.status;
    }
    return details;
}

// Is this Supabase error a rate limit?
function isRateLimitError(error: unknown): boolean {
    const maybe = error as { code?: string; status?: number };
    if (!maybe) {
        return false;
    }
    if (maybe.code === "over_request_rate_limit" || maybe.code === "over_email_send_rate_limit") {
        return true;
    }
    return maybe.status === 429;
}

export async function resetPassword(input: ResetPasswordInput) {
    // 1. a fresh client just for this request: the recovery session lives only in its memory
    const supabase = createAuthClient();

    // 2. Supabase checks the hash: it must be an unused, unexpired RECOVERY token
    let verifyResult;
    try {
        verifyResult = await supabase.auth.verifyOtp({
            token_hash: input.tokenHash,
            type: "recovery",
        });
    } catch (error) {
        logger.warn(safeErrorDetails(error), "Password reset verification failed unexpectedly");
        throw new AppError(503, "AUTH_SERVICE_UNAVAILABLE", "We couldn't reset your password right now. Please try again in a moment.");
    }

    if (verifyResult.error) {
        // Supabase unreachable or failing: not the user's fault
        if (isAuthRetryableFetchError(verifyResult.error)) {
            throw new AppError(503, "AUTH_SERVICE_UNAVAILABLE", "We couldn't reset your password right now. Please try again in a moment.");
        }
        if (isRateLimitError(verifyResult.error)) {
            throw new AppError(429, "TOO_MANY_REQUESTS", "Too many attempts. Please wait a minute and try again.");
        }
        // expired, already used, wrong type, or made up
        throw new AppError(400, "INVALID_RESET_TOKEN", "This reset link has expired or was already used. Please request a new one.");
    }

    const recoverySession = verifyResult.data.session;
    const recoveryUser = verifyResult.data.user;
    if (!recoverySession || !recoveryUser) {
        throw new AppError(400, "INVALID_RESET_TOKEN", "This reset link has expired or was already used. Please request a new one.");
    }

    // 3. the user ID comes ONLY from Supabase's verified answer, never from the request
    const userId = recoveryUser.id;
    const recoveryAccessToken = recoverySession.access_token;

    // 4. the account must exist in our database and be active
    let profile;
    try {
        profile = await getUserProfile(userId);
    } catch (error) {
        if (error instanceof AppError && error.code === "PROFILE_NOT_FOUND") {
            await endSessionQuietly(recoveryAccessToken, userId, "RESET_PROFILE_NOT_FOUND");
            throw new AppError(403, "PROFILE_NOT_FOUND", "Your account setup is incomplete. Please contact support.");
        }
        // database down or similar: end the recovery session, pass the error on
        await endSessionQuietly(recoveryAccessToken, userId, "RESET_PROFILE_LOAD_FAILED");
        throw error;
    }

    if (profile.accountStatus !== "ACTIVE") {
        await endSessionQuietly(recoveryAccessToken, userId, "RESET_ACCOUNT_NOT_ACTIVE");
        throw new AppError(403, "ACCOUNT_NOT_ACTIVE", "Your account is not active.");
    }

    // 5. set the new password using the verified recovery session (Supabase's password rules apply)
    let updateError: unknown = null;
    try {
        const updateResult = await supabase.auth.updateUser({ password: input.password });
        updateError = updateResult.error;
    } catch (error) {
        updateError = error;
    }

    if (updateError) {
        // the recovery link is already used up, so end its session before reporting
        await endSessionQuietly(recoveryAccessToken, userId, "RESET_UPDATE_FAILED");

        const details = safeErrorDetails(updateError);
        const code = details.errorCode;

        // (a) Supabase rejected the PASSWORD itself -> 400, the user must choose another one
        if (code === "same_password") {
            throw new AppError(400, "SAME_PASSWORD", "Your new password must be different from your old password. Please request a new reset link.");
        }
        if (code === "weak_password") {
            throw new AppError(400, "WEAK_PASSWORD", "That password is too weak. Please request a new reset link and choose a stronger password.");
        }
        if (code === "validation_failed") {
            throw new AppError(400, "INVALID_PASSWORD", "That password can't be used. Please request a new reset link and choose a different password.");
        }

        // (b) too many requests -> 429
        if (isRateLimitError(updateError)) {
            throw new AppError(429, "TOO_MANY_REQUESTS", "Too many attempts. Please wait a minute and try again.");
        }

        // (c) the recovery session is gone -> the link can no longer be used
        if (isAuthSessionMissingError(updateError)) {
            throw new AppError(400, "INVALID_RESET_TOKEN", "This reset link has expired or was already used. Please request a new one.");
        }

        // (d) network error, timeout or Supabase 5xx -> 503
        if (isAuthRetryableFetchError(updateError)) {
            logger.warn({ userId: userId, ...details }, "Supabase unavailable during password update");
            throw new AppError(503, "AUTH_SERVICE_UNAVAILABLE", "We couldn't reset your password right now. Please request a new reset link and try again in a few minutes.");
        }

        // (e) anything we don't recognise -> 503 (a server-side problem, not the user's input)
        logger.warn({ userId: userId, ...details }, "Unexpected error during password update");
        throw new AppError(503, "AUTH_SERVICE_UNAVAILABLE", "We couldn't reset your password right now. Please request a new reset link and try again in a few minutes.");
    }

    // 6. password changed: end EVERY session of this user, including the recovery session.
    //    Scope "global" = all sessions on all devices. We try twice before giving up.
    let sessionsRevoked = false;
    let attempt = 1;
    while (attempt <= 2 && !sessionsRevoked) {
        try {
            const signOutResult = await supabaseAdmin.auth.admin.signOut(recoveryAccessToken, "global");
            if (signOutResult.error) {
                logger.warn(
                    { userId: userId, attempt: attempt, ...safeErrorDetails(signOutResult.error) },
                    "Could not revoke sessions after password reset"
                );
            } else {
                sessionsRevoked = true;
            }
        } catch (error) {
            logger.warn(
                { userId: userId, attempt: attempt, ...safeErrorDetails(error) },
                "Could not revoke sessions after password reset"
            );
        }
        attempt = attempt + 1;
    }

    if (!sessionsRevoked) {
        logger.error({ userId: userId }, "Password was reset but other sessions could NOT be revoked");
    }

    // 7. no tokens go back to the caller: the user logs in again with the new password
    return { passwordReset: true, sessionsRevoked: sessionsRevoked };
}

// ---------- Reset password from a recovery SESSION (Supabase default email template) ----------
//
// Supabase's default reset email links to Supabase itself. Supabase uses up the link and
// redirects the browser to /reset-password with an implicit-flow session in the URL fragment.
// The browser sends: access token (Authorization header) + refresh token and new password (body).
//
// How we decide this is a password-reset session (all values verified by Supabase):
//   - amr contains { method: "otp" }   (an email-link session, NOT a password login).
//     Supabase marks implicit email-link sessions as "otp", not "recovery" (confirmed on our project).
//   - user.recovery_sent_at exists      (a reset email was requested and not yet used to change
//     the password; Supabase clears it when the password changes).
//   - the "otp" sign-in happened shortly after that reset email, and recently.
//
// KNOWN LIMITATION (accepted): "otp" + recovery_sent_at cannot fully tell a reset link apart
// from other email-link sessions (signup confirmation, email change, magic link). Another
// email-link session created inside the same recovery window could pass these checks.
// Every such session still requires control of the same email inbox.

// Time limits (seconds)
const RECOVERY_CLOCK_SKEW = 60;             // otp sign-in may appear up to 60s before recovery_sent_at
const RECOVERY_LINK_LIFETIME = 3600;        // must match Supabase "Email OTP Expiration" (3600s)
const RECOVERY_SESSION_MAX_AGE = 15 * 60;   // the reset must be completed within 15 minutes of the click
const MIN_TOKEN_TIME_LEFT = 60;             // token must have 60s left, so setSession never refreshes it

// Supabase error codes that mean "this recovery token cannot be used"
const RECOVERY_TOKEN_REJECTION_CODES = [
    "bad_jwt",
    "invalid_jwt",
    "session_not_found",
    "session_expired",
    "user_not_found",
    "user_banned",
];

// Turn a Supabase error from getUser / getClaims / setSession into the right AppError
function recoveryTokenError(error: unknown, step: string): AppError {
    // network failure, timeout, Supabase 5xx -> 503
    if (isAuthRetryableFetchError(error)) {
        logger.warn({ step: step, ...safeErrorDetails(error) }, "Supabase unavailable while checking reset session");
        return new AppError(503, "AUTH_SERVICE_UNAVAILABLE", "We couldn't reset your password right now. Please try again in a moment.");
    }

    // too many requests -> 429
    if (isRateLimitError(error)) {
        return new AppError(429, "TOO_MANY_REQUESTS", "Too many attempts. Please wait a minute and try again.");
    }

    // the session is gone or the token is bad -> the link can no longer be used
    if (isAuthSessionMissingError(error)) {
        return new AppError(400, "INVALID_RESET_TOKEN", "This reset link has expired or is not valid. Please request a new one.");
    }
    if (isAuthError(error) && error.code && RECOVERY_TOKEN_REJECTION_CODES.includes(error.code)) {
        return new AppError(400, "INVALID_RESET_TOKEN", "This reset link has expired or is not valid. Please request a new one.");
    }

    // anything else -> 503 (server-side problem, not the user's input)
    logger.warn({ step: step, ...safeErrorDetails(error) }, "Unexpected error while checking reset session");
    return new AppError(503, "AUTH_SERVICE_UNAVAILABLE", "We couldn't reset your password right now. Please try again in a moment.");
}

// Find the most recent "otp" timestamp in a verified amr claim.
// Returns null if there is none (for example a password login, or the string-only amr format).
function findOtpTimestamp(amr: unknown): number | null {
    if (!Array.isArray(amr)) {
        return null;
    }
    let latest: number | null = null;
    for (const entry of amr) {
        // only the detailed format { method, timestamp } carries a timestamp
        if (entry && typeof entry === "object") {
            const method = (entry as { method?: unknown }).method;
            const timestamp = (entry as { timestamp?: unknown }).timestamp;
            if (method === "otp" && typeof timestamp === "number" && Number.isInteger(timestamp) && timestamp > 0) {
                if (latest === null || timestamp > latest) {
                    latest = timestamp;
                }
            }
        }
    }
    return latest;
}

// Reject the reset: end this recovery session (it should not stay usable) and report a generic error.
// The reason is logged for us; the user only sees "link expired or not valid".
async function rejectRecoverySession(accessToken: string, userId: string, reason: string): Promise<never> {
    logger.warn({ userId: userId, reason: reason }, "Password reset session rejected");
    await endSessionQuietly(accessToken, userId, reason);
    throw new AppError(400, "INVALID_RESET_TOKEN", "This reset link has expired or is not valid. Please request a new one.");
}

export async function resetPasswordFromRecoverySession(accessToken: string, input: ResetPasswordSessionInput) {
    // 1. a fresh client just for this request: the session lives only in its memory
    const supabase = createAuthClient();

    // 2. Supabase verifies the access token on its server (signature, expiry, session still exists)
    let userResult;
    try {
        userResult = await supabaseAdmin.auth.getUser(accessToken);
    } catch (error) {
        throw recoveryTokenError(error, "getUser");
    }
    if (userResult.error) {
        throw recoveryTokenError(userResult.error, "getUser");
    }
    const verifiedUser = userResult.data.user;
    if (!verifiedUser) {
        throw new AppError(400, "INVALID_RESET_TOKEN", "This reset link has expired or is not valid. Please request a new one.");
    }
    const userId = verifiedUser.id;

    // 3. read the token's claims, verified by the SDK (HS256: via getUser; asymmetric: signature check)
    let claimsResult;
    try {
        claimsResult = await supabase.auth.getClaims(accessToken);
    } catch (error) {
        throw recoveryTokenError(error, "getClaims");
    }
    if (claimsResult.error || !claimsResult.data) {
        throw recoveryTokenError(claimsResult.error, "getClaims");
    }
    const claims = claimsResult.data.claims;

    // 4. the token must belong to the user Supabase just verified
    if (claims.sub !== userId) {
        await rejectRecoverySession(accessToken, userId, "RESET_SUB_MISMATCH");
    }

    // 5 + 6. the session must come from an email link ("otp"), with a valid timestamp
    const otpTimestamp = findOtpTimestamp(claims.amr);
    if (otpTimestamp === null) {
        await rejectRecoverySession(accessToken, userId, "RESET_NOT_EMAIL_LINK_SESSION");
    }
    const otpTime = otpTimestamp as number;

    // 7. a password reset must have been requested (Supabase clears this once the password changes)
    if (!verifiedUser.recovery_sent_at) {
        await rejectRecoverySession(accessToken, userId, "RESET_NOT_REQUESTED");
    }
    const recoverySentAt = Math.floor(Date.parse(verifiedUser.recovery_sent_at as string) / 1000);
    if (!Number.isFinite(recoverySentAt) || recoverySentAt <= 0) {
        await rejectRecoverySession(accessToken, userId, "RESET_BAD_RECOVERY_TIME");
    }

    // 8. the email-link sign-in must happen after the reset email, within the link lifetime
    if (otpTime < recoverySentAt - RECOVERY_CLOCK_SKEW) {
        await rejectRecoverySession(accessToken, userId, "RESET_OTP_BEFORE_RECOVERY_EMAIL");
    }
    if (otpTime > recoverySentAt + RECOVERY_LINK_LIFETIME) {
        await rejectRecoverySession(accessToken, userId, "RESET_OTP_AFTER_LINK_LIFETIME");
    }

    // 9. the click on the link must be recent (and not in the future)
    const now = Math.floor(Date.now() / 1000);
    if (otpTime > now + RECOVERY_CLOCK_SKEW) {
        await rejectRecoverySession(accessToken, userId, "RESET_OTP_IN_FUTURE");
    }
    if (now - otpTime > RECOVERY_SESSION_MAX_AGE) {
        await rejectRecoverySession(accessToken, userId, "RESET_SESSION_TOO_OLD");
    }

    // 10. at least 60 seconds must remain, so setSession uses THIS token and never refreshes it
    if (typeof claims.exp !== "number" || claims.exp - now < MIN_TOKEN_TIME_LEFT) {
        await rejectRecoverySession(accessToken, userId, "RESET_TOKEN_EXPIRING");
    }

    // 11. load the verified session into the fresh client
    let sessionResult;
    try {
        sessionResult = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: input.refreshToken,
        });
    } catch (error) {
        throw recoveryTokenError(error, "setSession");
    }
    if (sessionResult.error) {
        throw recoveryTokenError(sessionResult.error, "setSession");
    }

    // 12. the stored session must be exactly the token we checked, for the same user
    const storedSession = sessionResult.data.session;
    const storedUser = sessionResult.data.user;
    if (
        !storedSession ||
        !storedUser ||
        storedUser.id !== userId ||
        storedSession.access_token !== accessToken
    ) {
        await rejectRecoverySession(accessToken, userId, "RESET_SESSION_MISMATCH");
    }

    // 13 + 14. the account must exist in our database and be active
    let profile;
    try {
        profile = await getUserProfile(userId);
    } catch (error) {
        if (error instanceof AppError && error.code === "PROFILE_NOT_FOUND") {
            await endSessionQuietly(accessToken, userId, "RESET_PROFILE_NOT_FOUND");
            throw new AppError(403, "PROFILE_NOT_FOUND", "Your account setup is incomplete. Please contact support.");
        }
        // database down or similar: end the recovery session, pass the error on
        await endSessionQuietly(accessToken, userId, "RESET_PROFILE_LOAD_FAILED");
        throw error;
    }

    if (profile.accountStatus !== "ACTIVE") {
        await endSessionQuietly(accessToken, userId, "RESET_ACCOUNT_NOT_ACTIVE");
        throw new AppError(403, "ACCOUNT_NOT_ACTIVE", "Your account is not active.");
    }

    // 15. set the new password as this user (Supabase's password rules apply)
    let updateError: unknown = null;
    try {
        const updateResult = await supabase.auth.updateUser({ password: input.password });
        updateError = updateResult.error;
    } catch (error) {
        updateError = error;
    }

    if (updateError) {
        // end the recovery session before reporting; the user requests a new link
        await endSessionQuietly(accessToken, userId, "RESET_UPDATE_FAILED");

        const details = safeErrorDetails(updateError);
        const code = details.errorCode;

        // (a) Supabase rejected the PASSWORD itself -> 400
        if (code === "same_password") {
            throw new AppError(400, "SAME_PASSWORD", "Your new password must be different from your old password. Please request a new reset link.");
        }
        if (code === "weak_password") {
            throw new AppError(400, "WEAK_PASSWORD", "That password is too weak. Please request a new reset link and choose a stronger password.");
        }
        if (code === "validation_failed") {
            throw new AppError(400, "INVALID_PASSWORD", "That password can't be used. Please request a new reset link and choose a different password.");
        }

        // (b) too many requests -> 429
        if (isRateLimitError(updateError)) {
            throw new AppError(429, "TOO_MANY_REQUESTS", "Too many attempts. Please wait a minute and try again.");
        }

        // (c) the session is gone or expired -> the link can no longer be used
        if (isAuthSessionMissingError(updateError)) {
            throw new AppError(400, "INVALID_RESET_TOKEN", "This reset link has expired or is not valid. Please request a new one.");
        }
        if (isAuthApiError(updateError) && RECOVERY_TOKEN_REJECTION_CODES.includes(code)) {
            throw new AppError(400, "INVALID_RESET_TOKEN", "This reset link has expired or is not valid. Please request a new one.");
        }

        // (d) network error, timeout or Supabase 5xx -> 503
        if (isAuthRetryableFetchError(updateError)) {
            logger.warn({ userId: userId, ...details }, "Supabase unavailable during password update");
            throw new AppError(503, "AUTH_SERVICE_UNAVAILABLE", "We couldn't reset your password right now. Please request a new reset link and try again in a few minutes.");
        }

        // (e) anything we don't recognise -> 503
        logger.warn({ userId: userId, ...details }, "Unexpected error during password update");
        throw new AppError(503, "AUTH_SERVICE_UNAVAILABLE", "We couldn't reset your password right now. Please request a new reset link and try again in a few minutes.");
    }

    // 16. password changed: end EVERY session of this user (scope "global"), two attempts
    let sessionsRevoked = false;
    let attempt = 1;
    while (attempt <= 2 && !sessionsRevoked) {
        try {
            const signOutResult = await supabaseAdmin.auth.admin.signOut(accessToken, "global");
            if (signOutResult.error) {
                logger.warn(
                    { userId: userId, attempt: attempt, ...safeErrorDetails(signOutResult.error) },
                    "Could not revoke sessions after password reset"
                );
            } else {
                sessionsRevoked = true;
            }
        } catch (error) {
            logger.warn(
                { userId: userId, attempt: attempt, ...safeErrorDetails(error) },
                "Could not revoke sessions after password reset"
            );
        }
        attempt = attempt + 1;
    }

    if (!sessionsRevoked) {
        logger.error({ userId: userId }, "Password was reset but other sessions could NOT be revoked");
    }

    // 17. no tokens go back to the caller
    return { passwordReset: true, sessionsRevoked: sessionsRevoked };
}

// ---------- Add the other role (single-role user becomes "both") ----------
export async function addRole(userId: string, currentRoles: Role[], role: "owner" | "renter") {
    let newRole: Role = "RENTER";
    if (role === "owner") {
        newRole = "OWNER";
    }

    if (currentRoles.includes(newRole)) {
        throw new AppError(409, "ROLE_ALREADY_ASSIGNED", `You already have the ${role} role.`);
    }

    await prisma.userRole.create({
        data: { userId: userId, role: newRole },
    });

    return getUserProfile(userId);
}