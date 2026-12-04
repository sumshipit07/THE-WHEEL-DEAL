import { Role } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { AppError } from "../../utils/AppError";

export type DashboardName = "owner" | "renter" | "admin";

// Which dashboards can this user open?
export function listDashboards(roles: Role[]): DashboardName[] {
    const dashboards: DashboardName[] = [];
    if (roles.includes("OWNER")) {
        dashboards.push("owner");
    }
    if (roles.includes("RENTER")) {
        dashboards.push("renter");
    }
    if (roles.includes("ADMIN")) {
        dashboards.push("admin");
    }
    return dashboards;
}

// Where should the user go right after login?
//   one dashboard      -> that dashboard
//   more than one      -> "select" (the frontend shows the dashboard picker)
//   none (should not happen) -> "none"
export function chooseDashboard(roles: Role[]): DashboardName | "select" | "none" {
    const dashboards = listDashboards(roles);
    if (dashboards.length === 0) {
        return "none";
    }
    if (dashboards.length === 1) {
        return dashboards[0];
    }
    return "select";
}

// The user asked to open a dashboard: allowed only if they hold the matching role
export function switchDashboard(roles: Role[], dashboard: DashboardName): DashboardName {
    const dashboards = listDashboards(roles);
    if (!dashboards.includes(dashboard)) {
        throw new AppError(403, "ROLE_REQUIRED", `You do not have access to the ${dashboard} dashboard.`);
    }
    return dashboard;
}

// Data for the owner dashboard
export async function getOwnerDashboard(userId: string) {
    // count this owner's vehicles in different states
    const totalVehicles = await prisma.vehicle.count({
        where: { ownerId: userId, archivedAt: null },
    });
    const availableVehicles = await prisma.vehicle.count({
        where: { ownerId: userId, archivedAt: null, isAvailable: true },
    });
    const verifiedVehicles = await prisma.vehicle.count({
        where: { ownerId: userId, archivedAt: null, isVerified: true },
    });

    // the five most recently added vehicles
    const recentVehicles = await prisma.vehicle.findMany({
        where: { ownerId: userId, archivedAt: null },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { id: true, title: true, vehicleType: true, isAvailable: true, isVerified: true, createdAt: true },
    });

    return {
        dashboard: "owner",
        stats: {
            totalVehicles: totalVehicles,
            availableVehicles: availableVehicles,
            verifiedVehicles: verifiedVehicles,
            pendingVerification: totalVehicles - verifiedVehicles,
        },
        recentVehicles: recentVehicles,
    };
}

// Data for the renter dashboard (bookings arrive in a later phase)
export async function getRenterDashboard() {
    const availableVehicles = await prisma.vehicle.count({
        where: { archivedAt: null, isAvailable: true },
    });

    return {
        dashboard: "renter",
        stats: {
            availableVehicles: availableVehicles,
            activeBookings: 0,
            pastBookings: 0,
        },
        bookings: [],
    };
}
