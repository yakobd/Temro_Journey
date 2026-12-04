/**
 * Prisma client (Prisma 7 with the node-postgres driver adapter).
 *
 * One client per process. In development Next.js reloads modules on every
 * change, so the client is kept on globalThis to avoid opening a new
 * connection pool on each reload.
 */

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

/** Give up connecting after this long, so a down database fails fast instead of hanging the page. */
const CONNECT_TIMEOUT_MS = 5000;

export function createPrismaClient(connectionString = process.env.DATABASE_URL): PrismaClient {
  if (!connectionString) throw new Error("DATABASE_URL is not set (see .env.example)");
  const adapter = new PrismaPg({
    connectionString,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
    // The adapter writes timestamps as UTC wall-clock time without an offset and drops the
    // offset when reading, so both are only right when the session time zone is UTC.
    // Without this, a server set to Africa/Addis_Ababa stores every instant 3 hours early.
    options: "-c TimeZone=UTC",
  });
  return new PrismaClient({ adapter });
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/** The shared client. Created on first use, so importing this module never throws. */
export function getPrisma(): PrismaClient {
  if (!globalForPrisma.prisma) globalForPrisma.prisma = createPrismaClient();
  return globalForPrisma.prisma;
}
