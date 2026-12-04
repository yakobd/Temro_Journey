import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// Prisma 7 does not read .env itself. Node's built-in loader keeps us off a dotenv dependency.
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Optional here so `prisma generate` (run on npm install) works before .env exists;
    // migrate, seed and studio need it.
    url: process.env.DATABASE_URL,
  },
});
