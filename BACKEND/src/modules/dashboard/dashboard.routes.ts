import { Router, Request, Response } from "express";
import { z } from "zod";
import { authenticate, getAuth } from "../../middleware/authenticate";
import { requireRole } from "../../middleware/requireRole";
import { parseInput } from "../../utils/parseInput";
import { sendSuccess } from "../../utils/sendSuccess";
import {
    getOwnerDashboard,
    getRenterDashboard,
    listDashboards,
    chooseDashboard,
    switchDashboard,
} from "./dashboard.service";

const router = Router();

// every dashboard route needs a signed-in user
router.use(authenticate);

const switchSchema = z.strictObject({
    dashboard: z.string().trim().toLowerCase().pipe(z.enum(["owner", "renter", "admin"])),
});

// GET /dashboard - which dashboards can I open, and which one first?
router.get("/", async function (req: Request, res: Response) {
    const auth = getAuth(req);
    return sendSuccess(res, 200, "Available dashboards.", {
        dashboards: listDashboards(auth.roles),
        defaultDashboard: chooseDashboard(auth.roles),
    });
});

// POST /dashboard/switch - checks the user really holds the role before switching
router.post("/switch", async function (req: Request, res: Response) {
    const auth = getAuth(req);
    const input = parseInput(switchSchema, req.body);
    const dashboard = switchDashboard(auth.roles, input.dashboard);
    return sendSuccess(res, 200, `Switched to the ${dashboard} dashboard.`, { dashboard: dashboard });
});

// GET /dashboard/owner - owners only
router.get("/owner", requireRole("OWNER"), async function (req: Request, res: Response) {
    const auth = getAuth(req);
    const data = await getOwnerDashboard(auth.userId);
    return sendSuccess(res, 200, "Owner dashboard.", data);
});

// GET /dashboard/renter - renters only
router.get("/renter", requireRole("RENTER"), async function (req: Request, res: Response) {
    const data = await getRenterDashboard();
    return sendSuccess(res, 200, "Renter dashboard.", data);
});

export default router;
