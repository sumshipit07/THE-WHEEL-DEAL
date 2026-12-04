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

// Optional list of allowed site addresses, e.g. "https://the-wheel-deal-frontend.onrender.com".
// Several can be given, separated by commas. When it is empty, the address is worked out
// from the request's Host header instead.
const APP_ORIGINS: string[] = [];
for (const value of (process.env.APP_ORIGIN || "").split(",")) {
    if (value.trim() !== "") {
        APP_ORIGINS.push(value.trim());
    }
}

// Is this request coming from a page on our own site?
// Behind a hosting proxy (Render, Vercel...) request.url can show an internal address,
// so we compare the browser's Origin header with the public Host header instead.
function isSameOrigin(request: Request): boolean {
    // 1. The browser always sends Origin on POST requests.
    const origin = request.headers.get("origin");
    if (!origin) {
        return false;
    }

    let originUrl: URL;
    try {
        originUrl = new URL(origin);
    } catch {
        return false;
    }

    // 2. If allowed addresses are configured, the origin must be one of them.
    if (APP_ORIGINS.length > 0) {
        for (const allowed of APP_ORIGINS) {
            try {
                if (new URL(allowed).origin === originUrl.origin) {
                    return true;
                }
            } catch {
                // ignore a badly written entry
            }
        }
        return false;
    }

    // 3. Otherwise compare with the public host the request was sent to.
    let host = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
    host = host.split(",")[0].trim();
    if (!host) {
        return false;
    }

    return originUrl.host === host;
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

    // Reject requests from a different origin (protects against cross-site requests).
    if (!isSameOrigin(request)) {
        return jsonError(403, "INVALID_ORIGIN", "Request origin is not allowed.");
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