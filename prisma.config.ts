import "dotenv/config";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Migrations use the direct (unpooled) URL when available.
    url: process.env.DIRECT_URL ?? env("DATABASE_URL"),
    // Required for `prisma migrate diff --from-migrations` (Phase 2 migration).
    shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL,
  },
});
