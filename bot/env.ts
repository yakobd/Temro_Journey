/**
 * Load .env before any other module reads process.env (same approach as
 * prisma.config.ts, no dotenv dependency). Import this first.
 */

import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");
