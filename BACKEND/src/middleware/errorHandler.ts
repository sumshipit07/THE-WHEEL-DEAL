import { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import multer from "multer";
import { AppError } from "../utils/AppError";
import { logger } from "../shared/logging/logger";

// send every error in the same shape: { success: false, code, message, errors }
function sendError(res: Response, statusCode: number, code: string, message: string, errors?: unknown) {
    return res.status(statusCode).json({
        success: false,
        code: code,
        message: message,
        errors: errors || [],
    });
}

// Unknown route
export function notFound(req: Request, res: Response) {
    return sendError(res, 404, "ROUTE_NOT_FOUND", `Route not found: ${req.method} ${req.originalUrl}`);
}

// Central error handler. Express 5 sends errors from async handlers here automatically.
export function errorHandler(err: unknown, req: Request, res: Response, next: NextFunction) {
    // 1. errors we threw on purpose
    if (err instanceof AppError) {
        return sendError(res, err.statusCode, err.code, err.message, err.details);
    }

    // 2. database errors we can explain
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
        if (err.code === "P2002") {
            return sendError(res, 409, "ALREADY_EXISTS", "A record with this value already exists.");
        }
        if (err.code === "P2025") {
            return sendError(res, 404, "NOT_FOUND", "Record not found.");
        }
        if (err.code === "P2003") {
            return sendError(res, 409, "IN_USE", "This record is linked to other data and cannot be changed.");
        }
    }

    // 3. file upload errors
    if (err instanceof multer.MulterError) {
        return sendError(res, 400, "UPLOAD_FAILED", err.message);
    }

    // 4. broken JSON in the request body
    const maybeBodyError = err as { type?: string };
    if (maybeBodyError && maybeBodyError.type === "entity.parse.failed") {
        return sendError(res, 400, "INVALID_JSON", "The request body is not valid JSON.");
    }

    // 5. anything else: log the details, hide them from the client
    logger.error({ err }, "Unhandled error");
    return sendError(res, 500, "INTERNAL_ERROR", "Something went wrong. Please try again.");
}
