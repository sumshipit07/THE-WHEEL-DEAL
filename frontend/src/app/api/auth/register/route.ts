import { proxyAuthRequest } from "@/lib/server/backend";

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

// POST /api/auth/register
// Creates the account through the Express backend.
// The browser never receives tokens from this route, even if the backend returns a session.
export async function POST(request: Request) {
    // 1. Read the signup form sent by the browser.
    let body: unknown;

    try {
        body = await request.json();
    } catch {
        return jsonError(400, "INVALID_JSON", "Invalid request body.");
    }

    // 2. Forward it to the backend (origin check, allowlist and timeout happen inside).
    const backendResponse = await proxyAuthRequest(request, "/auth/register", { body });

    // 3. Errors (validation, email already registered, rate limit, backend down)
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

    if (!data || !user) {
        return jsonError(
            502,
            "UNEXPECTED_RESPONSE",
            "We couldn't confirm your signup. Please try logging in, or sign up again."
        );
    }

    // 5. Copy only the safe fields. The session (access and refresh tokens) is dropped here.
    const requiresEmailConfirmation = data.requiresEmailConfirmation === true;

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

    // 6. Pick the message for the two possible outcomes.
    let message = "Account created. Please check your email to confirm your account.";
    if (!requiresEmailConfirmation) {
        message = "Account created. Please log in.";
    }

    return Response.json(
        {
            success: true,
            message,
            data: {
                requiresEmailConfirmation,
                email,
                roles,
            },
        },
        { status: backendResponse.status, headers: { "Cache-Control": "no-store" } }
    );
}