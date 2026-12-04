import { z } from "zod";
import { AppError } from "./AppError";

// Check incoming data against a Zod schema.
// Returns the cleaned data, or throws a 400 error listing every bad field.
export function parseInput<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
    const result = schema.safeParse(data);

    if (result.success) {
        return result.data;
    }

    // turn Zod's issues into a simple list: [{ field, message }]
    const errors: { field: string; message: string }[] = [];
    for (const issue of result.error.issues) {
        errors.push({
            field: issue.path.join("."),
            message: issue.message,
        });
    }

    throw new AppError(400, "VALIDATION_FAILED", "Validation failed.", errors);
}
