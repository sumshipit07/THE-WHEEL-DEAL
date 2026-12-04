import { Router, Request, Response } from "express";
import { z } from "zod";
import { authenticate, getAuth } from "../../middleware/authenticate";
import { parseInput } from "../../utils/parseInput";
import { sendSuccess } from "../../utils/sendSuccess";
import { getUserProfile, updateMyProfile } from "./user.service";

const router = Router();

// what a user may change about themselves (roles and status are NOT here)
const updateMeSchema = z.strictObject({
    fullName: z.string().trim().min(2).max(120).optional(),
    phone: z
        .string()
        .trim()
        .regex(/^\+[1-9][0-9]{7,14}$/, "Phone must be in international format, e.g. +919876543210")
        .nullable()
        .optional(),
});

// GET /users/me
router.get("/me", authenticate, async function (req: Request, res: Response) {
    const auth = getAuth(req);
    const profile = await getUserProfile(auth.userId);
    return sendSuccess(res, 200, "Your profile.", profile);
});

// PATCH /users/me
router.patch("/me", authenticate, async function (req: Request, res: Response) {
    const auth = getAuth(req);
    const changes = parseInput(updateMeSchema, req.body);
    const profile = await updateMyProfile(auth.userId, changes);
    return sendSuccess(res, 200, "Profile updated.", profile);
});

export default router;
