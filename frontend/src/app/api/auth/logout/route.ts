import { NextResponse, type NextRequest } from "next/server";
import { proxyAuthRequest } from "@/lib/server/backend";
import { ACCESS_COOKIE, clearSessionCookies } from "@/lib/server/session";

// POST /api/auth/logout
// Ends the session on the backend (when possible) and always clears the auth cookies.
export async function POST(request: NextRequest) {
    // 1. Read the access token from its HttpOnly cookie.
    const accessToken = request.cookies.get(ACCESS_COOKIE)?.value;

    // 2. Ask the backend to end this session.
    //    If that fails (backend down, token already expired), we still log the browser out below.
    if (accessToken) {
        await proxyAuthRequest(request, "/auth/logout", {
            body: {},
            authorization: "Bearer " + accessToken,
        });
    }

    // 3. Clear all auth cookies.
    const response = NextResponse.json(
        {
            success: true,
            message: "Logged out.",
            data: null,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
    );

    clearSessionCookies(response);
    return response;
}