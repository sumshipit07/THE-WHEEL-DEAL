// An error we expect and want to show to the client with a clear status code.
// Example: throw new AppError(403, "ROLE_REQUIRED", "Only owners can do this");
export class AppError extends Error {
    statusCode: number;
    code: string;
    details?: unknown;

    constructor(statusCode: number, code: string, message: string, details?: unknown) {
        super(message);
        this.statusCode = statusCode;
        this.code = code;
        this.details = details;
    }
}
