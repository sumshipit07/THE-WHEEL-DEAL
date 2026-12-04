import { createClient } from "@supabase/supabase-js";
import { env } from "./env";

// settings for a server: no browser storage, no background token refresh
const serverAuthOptions = {
    auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
    },
};

// Public client (anon key), created fresh for each signup / login / refresh.
// A fresh client per request means two users logging in at the same moment
// can never share session state inside one client object.
export function createAuthClient() {
    return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, serverAuthOptions);
}

// Admin client (service-role key). Bypasses all Supabase security.
// Used only on this server: verifying tokens, logout, storage uploads.
// This key must NEVER be sent to the frontend.
export const supabaseAdmin = createClient(
    env.SUPABASE_URL,
    env.SUPABASE_SERVICE_ROLE_KEY,
    serverAuthOptions
);
