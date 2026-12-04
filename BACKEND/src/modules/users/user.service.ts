import { Role } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { AppError } from "../../utils/AppError";
import { chooseDashboard, listDashboards } from "../dashboard/dashboard.service";

// Load one user with roles and shape it for API responses
export async function getUserProfile(userId: string) {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        include: { roles: true },
    });

    if (!user) {
        throw new AppError(404, "PROFILE_NOT_FOUND", "User profile not found.");
    }

    // collect role names
    const roles: Role[] = [];
    for (const userRole of user.roles) {
        roles.push(userRole.role);
    }

    return {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        accountStatus: user.accountStatus,
        roles: roles,
        dashboards: listDashboards(roles),
        defaultDashboard: chooseDashboard(roles),
        createdAt: user.createdAt,
    };
}

// Update the signed-in user's own name / phone
export async function updateMyProfile(
    userId: string,
    changes: { fullName?: string; phone?: string | null }
) {
    await prisma.user.update({
        where: { id: userId },
        data: {
            fullName: changes.fullName,
            phone: changes.phone,
        },
    });

    return getUserProfile(userId);
}
