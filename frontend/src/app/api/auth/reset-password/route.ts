import { proxyAuthRequest } from "@/lib/server/backend";

export async function POST(request: Request) {
    let body: unknown;

    try {
        body = await request.json();
    } catch {
        return Response.json(
            {
                success: false,
                code: "INVALID_JSON",
                message: "Invalid request body.",
                errors: [],
            },
            { status: 400 }
        );
    }

    // The recovery access token must come from the Authorization header.
    // Never accept it from the request body.
    const authorization = request.headers.get("authorization") || undefined;

    return proxyAuthRequest(
        request,
        "/auth/reset-password-session",
        {
            body,
            authorization,
        }
    );
}