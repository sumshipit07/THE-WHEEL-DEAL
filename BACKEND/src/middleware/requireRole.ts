import { NextFunction, Request, Response } from "express";
import { Role } from "@prisma/client";
import { AppError } from "../utils/AppError";

// Middleware factory: the user must hold at least one of the given roles.
// Must be placed AFTER authenticate.
// Examples:
//   requireRole("OWNER")
//   requireRole("OWNER", "RENTER")
export function requireRole(...allowedRoles: Role[]) {
    return function (req: Request, res: Response, next: NextFunction) {
        // authenticate must have run first
        if (!req.auth) {
            throw new AppError(401, "AUTH_REQUIRED", "Please log in to continue.");
        }

        // look for any matching role
        let allowed = false;
        for (const role of req.auth.roles) {
            if (allowedRoles.includes(role)) {
                allowed = true;
            }
        }

        if (!allowed) {
            throw new AppError(
                403,
                "ROLE_REQUIRED",
                `This action needs the ${allowedRoles.join(" or ")} role.`
            );
        }

        next();
    };
}

// Small helper for services: does this user hold this role?
export function hasRole(roles: Role[], role: Role): boolean {
    return roles.includes(role);
}
