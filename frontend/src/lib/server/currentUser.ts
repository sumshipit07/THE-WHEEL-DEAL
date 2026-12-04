import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { ACCESS_COOKIE } from "./session";

const BACKEND_URL = process.env.BACKEND_API_URL;

// Backend GET endpoints the frontend server may call on the user's behalf.
const ALLOWED_GET_PATHS = new Set([
    "/auth/me",
    "/dashboard/owner",
    "/dashboard/renter",
]);

// The signed-in user, as the frontend needs it. Comes from the backend, never from the browser.
export type CurrentUser = {
    id: string;
    email: string;
    fullName: string;
    roles: string[];
    dashboards: string[];
    defaultDashboard: string;
};

// status 0 means the backend could not be reached.
export type BackendGetResult = {
    status: number;
    data: unknown;
};

export type CurrentUserResult =
    | { state: "signed-in"; user: CurrentUser }
    | { state: "signed-out" }
    | { state: "unavailable" };

// Treat a value as an object only if it really is one.
function asRecord(value: unknown): Record<string, unknown> | null {
    if (typeof value === "object" && value !== null) {
        return value as Record<string, unknown>;
    }
    return null;
}

// Keep only the text values from a list.
function readStringList(value: unknown): string[] {
    const result: string[] = [];
    if (Array.isArray(value)) {
        for (const item of value) {
            if (typeof item === "string") {
                result.push(item);
            }
        }
    }
    return result;
}

// Read a text field, or "" if it is missing.
function readString(value: unknown): string {
    if (typeof value === "string") {
        return value;
    }
    return "";
}

// Call a backend GET endpoint with the access token from the HttpOnly cookie.
// Runs only on the server, so the token never reaches the browser.
export async function backendGet(path: string): Promise<BackendGetResult> {
    if (!ALLOWED_GET_PATHS.has(path)) {
        return { status: 404, data: null };
    }
    if (!BACKEND_URL) {
        return { status: 0, data: null };
    }

    // 1. Read the access token. No token means not logged in.
    const cookieStore = await cookies();
    const accessToken = cookieStore.get(ACCESS_COOKIE)?.value;
    if (!accessToken) {
        return { status: 401, data: null };
    }

    // 2. Ask the backend, which checks the token and the roles itself.
    try {
        const response = await fetch(BACKEND_URL + path, {
            method: "GET",
            headers: {
                Accept: "application/json",
                Authorization: "Bearer " + accessToken,
            },
            cache: "no-store",
            signal: AbortSignal.timeout(15000),
        });

        const json = await response.json().catch(() => null);
        const root = asRecord(json);

        let data: unknown = null;
        if (root) {
            data = root.data;
        }

        return { status: response.status, data };
    } catch {
        return { status: 0, data: null };
    }
}

// Who is logged in? Asked once per page load, even if several components need it.
export const getCurrentUser = cache(async function (): Promise<CurrentUserResult> {
    const result = await backendGet("/auth/me");

    // 401: no token, or the token was rejected. 403: account blocked or profile missing.
    if (result.status === 401 || result.status === 403) {
        return { state: "signed-out" };
    }

    // backend down, timed out, or some other problem
    if (result.status !== 200) {
        return { state: "unavailable" };
    }

    const profile = asRecord(result.data);
    if (!profile) {
        return { state: "unavailable" };
    }

    const user: CurrentUser = {
        id: readString(profile.id),
        email: readString(profile.email),
        fullName: readString(profile.fullName),
        roles: readStringList(profile.roles),
        dashboards: readStringList(profile.dashboards),
        defaultDashboard: readString(profile.defaultDashboard),
    };

    return { state: "signed-in", user };
});