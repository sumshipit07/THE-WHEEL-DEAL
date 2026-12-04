import pino from "pino";
import { isProduction } from "../../config/env";

// pretty logs on your machine, plain JSON logs in production
export const logger = pino({
    level: isProduction ? "info" : "debug",
    // never write tokens or keys into the logs
    redact: [
        "req.headers.authorization",
        "req.headers.cookie",
        "req.body.password",
        "req.body.refreshToken",
    ],
    transport: isProduction ? undefined : { target: "pino-pretty" },
});
