import "server-only";

const BACKEND_URL = process.env.BACKEND_API_URL;

const ALLOWED_ENDPOINTS = new Set([
    "/auth/register",
    "/auth/resend-confirmation",
    "/auth/login",
    "/auth/logout",
    "/auth/forgot-password",
    "/auth/reset-password-session",
]);

interface BackendRequestOptions {
    body: unknown;
    authorization?: string;
}

function jsonError(status: number, code: string, message: string) {
    return Response.json(
        {
            success: false,
            code,
            message,
            errors: [],
        },
        { status }
    );
}

export async function proxyAuthRequest(
    request: Request,
    endpoint: string,
    options: BackendRequestOptions
): Promise<Response> {
    // Only explicitly approved backend endpoints are accessible.
    if (!ALLOWED_ENDPOINTS.has(endpoint)) {
        return jsonError(404, "NOT_FOUND", "Endpoint not found.");
    }

    // Reject requests from a different origin.
    const origin = request.headers.get("origin");

    if (!origin) {
        return jsonError(403, "INVALID_ORIGIN", "Request origin is required.");
    }

    try {
        const requestOrigin = new URL(request.url).origin;

        if (new URL(origin).origin !== requestOrigin) {
            return jsonError(403, "INVALID_ORIGIN", "Request origin is not allowed.");
        }
    } catch {
        return jsonError(403, "INVALID_ORIGIN", "Request origin is invalid.");
    }

    if (!BACKEND_URL) {
        return jsonError(
            500,
            "BACKEND_CONFIGURATION_ERROR",
            "Backend service is not configured."
        );
    }

    const headers = new Headers({
        "Content-Type": "application/json",
        Accept: "application/json",
    });

    // Forward the client IP for backend rate limiting.
    const forwardedFor = request.headers.get("x-forwarded-for");
    const realIp = request.headers.get("x-real-ip");

    if (forwardedFor || realIp) {
        headers.set("X-Forwarded-For", forwardedFor || realIp!);
    }

    // Recovery access tokens are forwarded only through Authorization.
    if (options.authorization) {
        headers.set("Authorization", options.authorization);
    }

    try {
        const response = await fetch(`${BACKEND_URL}${endpoint}`, {
            method: "POST",
            headers,
            body: JSON.stringify(options.body),
            cache: "no-store",
            signal: AbortSignal.timeout(15000),
        });

        const responseBody = await response.text();

        return new Response(responseBody, {
            status: response.status,
            headers: {
                "Content-Type":
                    response.headers.get("content-type") || "application/json",
                "Cache-Control": "no-store",
            },
        });
    } catch {
        return jsonError(
            503,
            "BACKEND_UNAVAILABLE",
            "The service is temporarily unavailable. Please try again."
        );
    }
}