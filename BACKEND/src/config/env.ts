import dotenv from "dotenv";

// load variables from .env into process.env
dotenv.config();

// read a variable and stop the server if it is missing
function requireEnv(name: string): string {
    const value = process.env[name];
    if (!value) {
        throw new Error(`Missing environment variable: ${name}`);
    }
    return value;
}

// split "a,b,c" into ["a", "b", "c"]
function readList(value: string): string[] {
    const items: string[] = [];
    const parts = value.split(",");
    for (const part of parts) {
        const trimmed = part.trim();
        if (trimmed !== "") {
            items.push(trimmed);
        }
    }
    return items;
}

export const env = {
    PORT: Number(process.env.PORT || 5000),
    NODE_ENV: process.env.NODE_ENV || "development",
    CORS_ORIGINS: readList(process.env.CORS_ORIGINS || "http://localhost:3000"),
    EMAIL_REDIRECT_URL: process.env.EMAIL_REDIRECT_URL || "http://localhost:3000/login",

    SUPABASE_URL: requireEnv("SUPABASE_URL"),
    SUPABASE_ANON_KEY: requireEnv("SUPABASE_ANON_KEY"),
    SUPABASE_SERVICE_ROLE_KEY: requireEnv("SUPABASE_SERVICE_ROLE_KEY"),

    DATABASE_URL: requireEnv("DATABASE_URL"),

    VEHICLE_IMAGES_BUCKET: process.env.VEHICLE_IMAGES_BUCKET || "vehicle-images",
};

export const isProduction = env.NODE_ENV === "production";
