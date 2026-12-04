import { Request, Response } from "express";
import { parseInput } from "../../utils/parseInput";
import { sendSuccess } from "../../utils/sendSuccess";
import { getAuth } from "../../middleware/authenticate";
import { getUserProfile } from "../users/user.service";
import { AppError } from "../../utils/AppError";
import {
    registerSchema,
    loginSchema,
    refreshSchema,
    addRoleSchema,
    resendConfirmationSchema,
    forgotPasswordSchema,
    resetPasswordSchema,
    resetPasswordSessionSchema,
} from "./auth.schemas";
import * as authService from "./auth.service";

// POST /auth/register
export async function registerController(req: Request, res: Response) {
    const input = parseInput(registerSchema, req.body);
    const result = await authService.register(input);

    let message = "Account created.";
    if (result.requiresEmailConfirmation) {
        message = "Account created. Please check your email to confirm your account.";
    }
    return sendSuccess(res, 201, message, result);
}

// POST /auth/login
export async function loginController(req: Request, res: Response) {
    const input = parseInput(loginSchema, req.body);
    const result = await authService.login(input);
    return sendSuccess(res, 200, "Logged in.", result);
}

// POST /auth/refresh
export async function refreshController(req: Request, res: Response) {
    const input = parseInput(refreshSchema, req.body);
    const result = await authService.refresh(input.refreshToken);
    return sendSuccess(res, 200, "Session refreshed.", result);
}

// POST /auth/logout
export async function logoutController(req: Request, res: Response) {
    const auth = getAuth(req);
    await authService.logout(auth.accessToken);
    return sendSuccess(res, 200, "Logged out.", null);
}

// POST /auth/resend-confirmation
export async function resendConfirmationController(req: Request, res: Response) {
    const input = parseInput(resendConfirmationSchema, req.body);
    await authService.resendConfirmation(input.email);
    return sendSuccess(res, 200, "If that account exists and is unconfirmed, a new email has been sent.", null);
}

// POST /auth/forgot-password
export async function forgotPasswordController(req: Request, res: Response) {
    const input = parseInput(forgotPasswordSchema, req.body);
    await authService.forgotPassword(input);

    // same answer whether or not the email has an account
    return sendSuccess(
        res,
        200,
        "If an account exists for that email, we've sent a link to reset your password.",
        null
    );
}

// POST /auth/reset-password
export async function resetPasswordController(req: Request, res: Response) {
    const input = parseInput(resetPasswordSchema, req.body);
    const result = await authService.resetPassword(input);

    let message = "Your password has been changed. Please log in with your new password.";
    if (!result.sessionsRevoked) {
        message =
            "Your password has been changed. Please log in with your new password. " +
            "We couldn't sign you out of your other devices, so please check them.";
    }

    // only these two flags go back: no tokens of any kind
    return sendSuccess(res, 200, message, {
        passwordReset: result.passwordReset,
        sessionsRevoked: result.sessionsRevoked,
    });
}

// POST /auth/reset-password-session
export async function resetPasswordSessionController(req: Request, res: Response) {
    // Recovery access token must come from the Authorization header.
    // Never accept it from the request body or query parameters.
    const authorization = req.get("authorization");
    const bearerMatch = authorization?.match(/^Bearer\s+(\S+)$/i);

    if (!bearerMatch) {
        throw new AppError(
            401,
            "UNAUTHORIZED",
            "A valid recovery session is required."
        );
    }

    const accessToken = bearerMatch[1];

    const input = parseInput(resetPasswordSessionSchema, req.body);

    const result = await authService.resetPasswordFromRecoverySession(
        accessToken,
        input
    );

    let message = "Your password has been changed. Please log in with your new password.";

    if (!result.sessionsRevoked) {
        message =
            "Your password has been changed. Please log in with your new password. " +
            "We couldn't sign you out of your other devices, so please check them.";
    }

    return sendSuccess(res, 200, message, {
        passwordReset: result.passwordReset,
        sessionsRevoked: result.sessionsRevoked,
    });
}

// GET /auth/me
export async function meController(req: Request, res: Response) {
    const auth = getAuth(req);
    const profile = await getUserProfile(auth.userId);
    return sendSuccess(res, 200, "Current user.", profile);
}

// POST /auth/roles
export async function addRoleController(req: Request, res: Response) {
    const auth = getAuth(req);
    const input = parseInput(addRoleSchema, req.body);
    const profile = await authService.addRole(auth.userId, auth.roles, input.role);
    return sendSuccess(res, 201, "Role added.", profile);
}