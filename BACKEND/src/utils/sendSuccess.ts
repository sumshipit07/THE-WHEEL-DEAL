import { Response } from "express";

// Every successful response has the same shape: { success: true, message, data }
export function sendSuccess(res: Response, statusCode: number, message: string, data: unknown) {
    return res.status(statusCode).json({
        success: true,
        message: message,
        data: data,
    });
}
