import { NextFunction, Request, Response } from "express";
import { Role } from "@prisma/client";
import {
    isAuthApiError,
    isAuthRetryableFetchError,
    isAuthSessionMissingError,
} from "@supabase/supabase-js";
import { prisma } from "../config/prisma";
import { supabaseAdmin } from "../config/supabase";
import { AppError } from "../utils/AppError";
import type { AuthContext } from "../types/express";

// Read "Bearer <token>" from the Authorization header
function readBearerToken(req: Request): string | null {
    const header = req.headers.authorization;
    if (!header) {
        return null;
    }
    const parts = header.split(" ");
    if (parts.length !== 2 || parts[0] !== "Bearer" || parts[1] === "") {
        return null;
    }
    return parts[1];
}

// Supabase Auth error codes that mean "this token cannot be used".
// Source: Supabase Auth error codes reference + the ErrorCode list in @supabase/auth-js 2.119.0.
//   bad_jwt           - token is malformed, has a bad signature, is expired, or has wrong claims
//   session_not_found - the session was ended (logout, password reset, admin sign-out)
//   session_expired   - the session passed its time-box / inactivity limit
//   user_not_found    - the user in the token was deleted
//   user_banned       - the user is banned in Supabase Auth
const TOKEN_REJECTION_CODES = [
    "bad_jwt",
    "session_not_found",
    "session_expired",
    "user_not_found",
    "user_banned",
];

// Decide whether a Supabase error means "bad token" (true) or "Supabase is having problems" (false).
// Returns true ONLY for confirmed token rejections. Everything else becomes a 503.
function isTokenRejected(error: unknown): boolean {
    // network failure, timeout, or Supabase 5xx: infrastructure, never the token
    if (isAuthRetryableFetchError(error)) {
        return false;
    }

    // supabase-js turns the server's "session_not_found" answer into this error type
    if (isAuthSessionMissingError(error)) {
        return true;
    }

    // only a structured answer from Supabase's API can confirm a rejected token
    if (!isAuthApiError(error)) {
        return false;
    }

    // a known token-rejection code means the token is bad
    if (error.code && TOKEN_REJECTION_CODES.includes(error.code)) {
        return true;
    }

    // anything else (429 rate limit, unknown codes, missing code): treat as infrastructure
    return false;
}

// Middleware: only signed-in, active users with a profile get past this point.
export async function authenticate(req: Request, res: Response, next: NextFunction) {
    // 1. the request must carry an access token
    const token = readBearerToken(req);
    if (!token) {
        throw new AppError(401, "AUTH_REQUIRED", "Please log in to continue.");
    }

    // 2. ask Supabase whether the token is real, unexpired and not logged out
    let result;
    try {
        result = await supabaseAdmin.auth.getUser(token);
    } catch (error) {
        // the call itself crashed (unexpected network/library error)
        throw new AppError(
            503,
            "AUTH_SERVICE_UNAVAILABLE",
            "We couldn't verify your session right now. Please try again in a moment."
        );
    }

    // 3. Supabase answered with an error: bad token (401) or Supabase trouble (503)
    if (result.error) {
        if (isTokenRejected(result.error)) {
            throw new AppError(401, "INVALID_TOKEN", "Your session has expired. Please log in again.");
        }
        throw new AppError(
            503,
            "AUTH_SERVICE_UNAVAILABLE",
            "We couldn't verify your session right now. Please try again in a moment."
        );
    }

    // 4. no error but also no user: treat as an invalid token
    if (!result.data.user) {
        throw new AppError(401, "INVALID_TOKEN", "Your session has expired. Please log in again.");
    }
    const authUser = result.data.user;

    // 5. load the user and roles from OUR database (never trust roles inside the token)
    const user = await prisma.user.findUnique({
        where: { id: authUser.id },
        include: { roles: true },
    });
    if (!user) {
        throw new AppError(401, "PROFILE_NOT_FOUND", "Account setup is incomplete. Please contact support.");
    }

    // 6. suspended or closed accounts are blocked everywhere
    if (user.accountStatus !== "ACTIVE") {
        throw new AppError(403, "ACCOUNT_NOT_ACTIVE", "Your account is not active.");
    }

    // 7. collect the role names
    const roles: Role[] = [];
    for (const userRole of user.roles) {
        roles.push(userRole.role);
    }

    // 8. attach who is calling to the request for the next handlers
    req.auth = {
        userId: user.id,
        email: user.email,
        roles: roles,
        accessToken: token,
    };

    next();
}

// Use inside controllers: returns req.auth or throws 401 if missing
export function getAuth(req: Request): AuthContext {
    if (!req.auth) {
        throw new AppError(401, "AUTH_REQUIRED", "Please log in to continue.");
    }
    return req.auth;
}