import { NextResponse } from "next/server";
import { proxyAuthRequest } from "@/lib/server/backend";
import {
    dashboardPath,
    readBackendSession,
    setSessionCookies,
} from "@/lib/server/session";

// Send an error in the same shape the backend uses.
function jsonError(status: number, code: string, message: string) {
    return Response.json(
        {
            success: false,
            code,
            message,
            errors: [],
        },
        { status, headers: { "Cache-Control": "no-store" } }
    );
}

// Treat a value as an object only if it really is one.
function asRecord(value: unknown): Record<string, unknown> | null {
    if (typeof value === "object" && value !== null) {
        return value as Record<string, unknown>;
    }
    return null;
}

// POST /api/auth/login
// Logs in through the Express backend and stores the tokens in HttpOnly cookies.
// The tokens are never included in the response body.
export async function POST(request: Request) {
    // 1. Read the email and password sent by the browser.
    let body: unknown;

    try {
        body = await request.json();
    } catch {
        return jsonError(400, "INVALID_JSON", "Invalid request body.");
    }

    // 2. Forward them to the backend (origin check, allowlist and timeout happen inside).
    const backendResponse = await proxyAuthRequest(request, "/auth/login", { body });

    // 3. Errors (wrong password, unconfirmed email, rate limit, backend down)
    //    never contain tokens, so pass them straight through.
    if (!backendResponse.ok) {
        return backendResponse;
    }

    // 4. Success: read the backend reply.
    const text = await backendResponse.text();
    let parsed: unknown = null;

    try {
        parsed = JSON.parse(text);
    } catch {
        parsed = null;
    }

    const root = asRecord(parsed);
    const data = asRecord(root?.data);
    const user = asRecord(data?.user);
    const session = readBackendSession(data?.session);

    if (!data || !user || !session) {
        return jsonError(
            502,
            "UNEXPECTED_RESPONSE",
            "We couldn't complete your login. Please try again."
        );
    }

    // 5. Copy only the safe user fields for the browser.
    let fullName = "";
    if (typeof user.fullName === "string") {
        fullName = user.fullName;
    }

    let email = "";
    if (typeof user.email === "string") {
        email = user.email;
    }

    const roles: string[] = [];
    if (Array.isArray(user.roles)) {
        for (const role of user.roles) {
            if (typeof role === "string") {
                roles.push(role);
            }
        }
    }

    // 6. Build the reply (no tokens) and attach the session cookies to it.
    const response = NextResponse.json(
        {
            success: true,
            message: "Logged in.",
            data: {
                redirectTo: dashboardPath(data.redirectTo),
                user: { fullName, email, roles },
            },
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
    );

    setSessionCookies(response, session);
    return response;
}