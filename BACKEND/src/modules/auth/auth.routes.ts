import { Router } from "express";
import rateLimit from "express-rate-limit";
import { authenticate } from "../../middleware/authenticate";
import {
    registerController,
    loginController,
    refreshController,
    logoutController,
    resendConfirmationController,
    meController,
    addRoleController,
    forgotPasswordController,
    resetPasswordController,
    resetPasswordSessionController,
} from "./auth.controller";

const router = Router();

// slow down password guessing and signup spam: 20 requests per 15 minutes per IP
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        success: false,
        code: "TOO_MANY_REQUESTS",
        message: "Too many attempts. Please try again in a few minutes.",
        errors: [],
    },
});

// Separate limits for password reset, so reset traffic and login traffic
// never use up each other's allowance. Same settings and message format as authLimiter.
function createLimiter(limit: number) {
    return rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: limit,
        standardHeaders: "draft-8",
        legacyHeaders: false,
        message: {
            success: false,
            code: "TOO_MANY_REQUESTS",
            message: "Too many attempts. Please try again in a few minutes.",
            errors: [],
        },
    });
}

// sending reset emails: 5 requests per 15 minutes per IP
const forgotPasswordLimiter = createLimiter(5);

// submitting a new password: 10 requests per 15 minutes per IP
const resetPasswordLimiter = createLimiter(10);

// public
router.post("/register", authLimiter, registerController);
router.post("/login", authLimiter, loginController);
router.post("/refresh", refreshController);
router.post("/resend-confirmation", authLimiter, resendConfirmationController);
router.post("/forgot-password", forgotPasswordLimiter, forgotPasswordController);
router.post("/reset-password", resetPasswordLimiter, resetPasswordController);

// Recovery session is verified inside the service, so normal authenticate middleware
// must not be used here.
router.post("/reset-password-session", resetPasswordLimiter, resetPasswordSessionController);

// signed-in users only
router.post("/logout", authenticate, logoutController);
router.get("/me", authenticate, meController);
router.post("/roles", authenticate, addRoleController);

export default router;