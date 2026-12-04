import "server-only";
import type { NextResponse } from "next/server";

// Cookie names. All three are HttpOnly, so browser JavaScript can never read them.
export const ACCESS_COOKIE = "twd_access";
export const REFRESH_COOKIE = "twd_refresh";
export const EXPIRES_COOKIE = "twd_expires";

// How long the refresh cookie is kept: 30 days, in seconds.
const REFRESH_MAX_AGE = 60 * 60 * 24 * 30;

// The session object the backend returns from login and refresh.
export type BackendSession = {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    expiresAt: number | null;
};

// Treat a value as an object only if it really is one.
function asRecord(value: unknown): Record<string, unknown> | null {
    if (typeof value === "object" && value !== null) {
        return value as Record<string, unknown>;
    }
    return null;
}

// Settings shared by every auth cookie.
function cookieOptions() {
    return {
        httpOnly: true,                                    // not readable by JavaScript
        secure: process.env.NODE_ENV === "production",     // HTTPS only in production
        sameSite: "lax" as const,                          // not sent on cross-site POSTs
        path: "/",
    };
}

// Pull the session out of a backend reply. Returns null if anything is missing.
export function readBackendSession(value: unknown): BackendSession | null {
    const session = asRecord(value);
    if (!session) {
        return null;
    }

    const accessToken = session.accessToken;
    const refreshToken = session.refreshToken;
    if (typeof accessToken !== "string" || accessToken === "") {
        return null;
    }
    if (typeof refreshToken !== "string" || refreshToken === "") {
        return null;
    }

    let expiresIn = 3600;                                  // Supabase default: 1 hour
    if (typeof session.expiresIn === "number" && session.expiresIn > 0) {
        expiresIn = session.expiresIn;
    }

    let expiresAt: number | null = null;
    if (typeof session.expiresAt === "number" && session.expiresAt > 0) {
        expiresAt = session.expiresAt;
    }

    return { accessToken, refreshToken, expiresIn, expiresAt };
}

// Store the session in the three HttpOnly cookies on this response.
export function setSessionCookies(response: NextResponse, session: BackendSession) {
    // the access token's own expiry time, as a Unix timestamp in seconds
    let expiresAt = session.expiresAt;
    if (expiresAt === null) {
        expiresAt = Math.floor(Date.now() / 1000) + session.expiresIn;
    }

    const options = cookieOptions();

    // access cookie disappears when the access token expires
    response.cookies.set(ACCESS_COOKIE, session.accessToken, {
        ...options,
        maxAge: session.expiresIn,
    });

    // refresh cookie lives longer, so the session can be renewed
    response.cookies.set(REFRESH_COOKIE, session.refreshToken, {
        ...options,
        maxAge: REFRESH_MAX_AGE,
    });

    // when the access token expires, so the server knows when to refresh early
    response.cookies.set(EXPIRES_COOKIE, String(expiresAt), {
        ...options,
        maxAge: REFRESH_MAX_AGE,
    });
}

// Remove all three auth cookies (same name and path, empty value, expired).
export function clearSessionCookies(response: NextResponse) {
    const options = cookieOptions();
    response.cookies.set(ACCESS_COOKIE, "", { ...options, maxAge: 0 });
    response.cookies.set(REFRESH_COOKIE, "", { ...options, maxAge: 0 });
    response.cookies.set(EXPIRES_COOKIE, "", { ...options, maxAge: 0 });
}

// Turn the backend's redirectTo value into a page address on this site.
export function dashboardPath(redirectTo: unknown): string {
    if (redirectTo === "owner") {
        return "/dashboard/owner";
    }
    if (redirectTo === "renter") {
        return "/dashboard/renter";
    }
    // "select" (both roles) or anything unexpected: the dashboard chooser
    return "/dashboard";
}