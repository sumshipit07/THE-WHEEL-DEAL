import { proxyAuthRequest } from "@/lib/server/backend";

// POST /api/auth/resend-confirmation
// Asks the backend to send the signup confirmation email again.
// The backend always gives the same answer, so this never reveals which emails have accounts.
export async function POST(request: Request) {
    // 1. Read the email sent by the browser.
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

    // 2. Forward it to the backend. The reply contains no tokens.
    return proxyAuthRequest(request, "/auth/resend-confirmation", { body });
}