import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * Builds a Prisma client backed by the local SQLite file. Prisma 7 no longer
 * connects on its own: a driver adapter is required.
 */
function createPrismaClient(): PrismaClient {
  const url = process.env.DATABASE_URL;

  if (!url) {
    throw new Error("DATABASE_URL is not set. Check the .env file.");
  }

  return new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
}

/**
 * Next.js re-evaluates modules on every change in development, which would open
 * a new SQLite connection each time. Caching the instance on globalThis keeps a
 * single connection across reloads.
 */
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
