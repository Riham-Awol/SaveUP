import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis;

export const prisma =
  globalForPrisma.__costiqPrisma ||
  new PrismaClient({ log: process.env.PRISMA_LOG === "query" ? ["query", "warn", "error"] : ["warn", "error"] });

if (process.env.NODE_ENV !== "production") globalForPrisma.__costiqPrisma = prisma;
