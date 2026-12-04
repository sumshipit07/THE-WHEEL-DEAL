import { PrismaClient } from "@prisma/client";

// one shared database client for the whole app
export const prisma = new PrismaClient();

// open the connection at startup so a bad DATABASE_URL fails early
export async function connectDatabase(): Promise<void> {
    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;
}

// close the connection on shutdown
export async function disconnectDatabase(): Promise<void> {
    await prisma.$disconnect();
}
