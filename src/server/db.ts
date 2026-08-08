import type { Prisma, PrismaClient } from "@/generated/prisma/client";

/**
 * Every domain function receives its database handle instead of importing the
 * singleton, so the same code runs inside a transaction and against a throwaway
 * database in the tests.
 */
export type Db = PrismaClient | Prisma.TransactionClient;
