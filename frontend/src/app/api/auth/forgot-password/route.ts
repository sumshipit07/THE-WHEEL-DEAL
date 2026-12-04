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

    return proxyAuthRequest(
        request,
        "/auth/forgot-password",
        { body }
    );
}