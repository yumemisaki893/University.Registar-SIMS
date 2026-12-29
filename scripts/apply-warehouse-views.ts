/**
 * Applies prisma/warehouse/manual/warehouse-views.sql to the database
 * referenced by DATABASE_URL / DIRECT_URL. Run: npx tsx scripts/apply-warehouse-views.ts
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

async function main() {
  const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "";
  if (!url) throw new Error("DATABASE_URL/DIRECT_URL not set.");
  const sql = readFileSync(join(process.cwd(), "prisma/warehouse/manual/warehouse-views.sql"), "utf8");
  const prisma = new PrismaClient({ adapter: new PrismaPg(url) });
  try {
    await prisma.$executeRawUnsafe(sql);
    console.log("Warehouse views applied.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
