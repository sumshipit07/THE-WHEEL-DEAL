import app from "./app";
import { env } from "./config/env";
import { connectDatabase, disconnectDatabase } from "./config/prisma";
import { logger } from "./shared/logging/logger";

async function startServer() {
    try {
        // 1. make sure PostgreSQL is reachable before accepting requests
        await connectDatabase();
        logger.info("PostgreSQL (Supabase) connected");

        // 2. start listening
        const server = app.listen(env.PORT, function () {
            logger.info(`Server running on port ${env.PORT}`);
        });

        // 3. on Ctrl+C or a platform shutdown: stop new requests, close the DB, exit
        const shutdown = async function () {
            logger.info("Shutting down...");
            server.close();
            await disconnectDatabase();
            process.exit(0);
        };
        process.on("SIGINT", shutdown);
        process.on("SIGTERM", shutdown);
    } catch (error) {
        logger.error({ err: error }, "Failed to start server");
        process.exit(1);
    }
}

startServer();
