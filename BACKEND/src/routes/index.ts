import { Router, Request, Response } from "express";
import { prisma } from "../config/prisma";
import authRoutes from "../modules/auth/auth.routes";
import userRoutes from "../modules/users/user.routes";
import dashboardRoutes from "../modules/dashboard/dashboard.routes";
import vehicleRoutes from "../modules/vehicles/vehicle.routes";

const router = Router();

// GET /api/v1/health - is the API up and can it reach the database?
router.get("/health", async function (req: Request, res: Response) {
    let database = "connected";
    try {
        await prisma.$queryRaw`SELECT 1`;
    } catch (error) {
        database = "unreachable";
    }

    let statusCode = 200;
    if (database !== "connected") {
        statusCode = 503;
    }

    return res.status(statusCode).json({
        success: statusCode === 200,
        message: "THE WHEEL DEAL API",
        data: { api: "running", database: database },
    });
});

router.use("/auth", authRoutes);
router.use("/users", userRoutes);
router.use("/dashboard", dashboardRoutes);
router.use("/vehicles", vehicleRoutes);

export default router;
