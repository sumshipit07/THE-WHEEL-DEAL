import express from "express";
import cors from "cors";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { env } from "./config/env";
import { logger } from "./shared/logging/logger";
import router from "./routes";
import { errorHandler, notFound } from "./middleware/errorHandler";

const app = express();

// trust the first proxy (Render/Railway/Vercel) so rate limiting sees the real client IP
app.set("trust proxy", 1);

// security headers
app.use(helmet());

// allow only our frontend(s) to call the API from a browser
app.use(
    cors({
        origin: function (origin, callback) {
            // tools like Postman/curl send no origin: allow them
            if (!origin) {
                callback(null, true);
                return;
            }
            if (env.CORS_ORIGINS.includes(origin)) {
                callback(null, true);
                return;
            }
            callback(null, false);
        },
        credentials: true,
    })
);

// read JSON bodies (max 1 MB)
app.use(express.json({ limit: "1mb" }));

// log every request
app.use(pinoHttp({ logger: logger }));

// all API routes live under /api/v1
app.use("/api/v1", router);

// root check, same as before
app.get("/", function (req, res) {
    res.send("🚗 THE WHEEL DEAL Backend is Running...");
});

// unknown routes, then the central error handler (must be last)
app.use(notFound);
app.use(errorHandler);

export default app;
