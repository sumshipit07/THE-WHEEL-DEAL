import { z } from "zod";

// "owner" / "renter" / "both" chosen on the signup form
export const accountTypeSchema = z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.enum(["owner", "renter", "both"]));

// a single role a user can add to themselves later
export const selfServiceRoleSchema = z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.enum(["owner", "renter"]));

export const registerSchema = z.strictObject({
    email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
    password: z
        .string()
        .min(8, "Password must be at least 8 characters.")
        .max(72, "Password must be at most 72 characters."),
    fullName: z
        .string()
        .trim()
        .min(2, "Full name must be at least 2 characters.")
        .max(120, "Full name must be at most 120 characters."),
    accountType: accountTypeSchema,
});

export const loginSchema = z.strictObject({
    email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
    password: z.string().min(1, "Password is required."),
});

export const refreshSchema = z.strictObject({
    refreshToken: z.string().min(1, "refreshToken is required."),
});

export const addRoleSchema = z.strictObject({
    role: selfServiceRoleSchema,
});

export const resendConfirmationSchema = z.strictObject({
    email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
});

// POST /auth/forgot-password
// Reuses the exact email rule from registration (trim, lowercase, valid email).
export const forgotPasswordSchema = z.strictObject({
    email: registerSchema.shape.email,
});

// POST /auth/reset-password
// tokenHash comes from the reset email link; password reuses the registration policy (8-72 characters).
export const resetPasswordSchema = z.strictObject({
    tokenHash: z.string().trim().min(1, "Reset link is invalid. Please request a new one."),
    password: registerSchema.shape.password,
});

// POST /auth/reset-password-session
// Used with Supabase's default email link: the recovery session arrives in the browser,
// the access token is sent in the Authorization header, and the refresh token + new password in the body.
// refreshToken reuses the exact rule from refreshSchema; password reuses the registration policy.
export const resetPasswordSessionSchema = z.strictObject({
    refreshToken: refreshSchema.shape.refreshToken,
    password: registerSchema.shape.password,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ResetPasswordSessionInput = z.infer<typeof resetPasswordSessionSchema>;