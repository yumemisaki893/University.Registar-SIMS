import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

/**
 * TEMPLATE seed — bootstrap only, client-ready.
 *
 * Creates exactly ONE account: the client's first SENIOR_ADMIN, from env:
 *   BOOTSTRAP_ADMIN_EMAIL     (default: senioradmin@registrar.local)
 *   BOOTSTRAP_ADMIN_PASSWORD  (REQUIRED — no default/fallback password)
 *   BOOTSTRAP_ADMIN_NAME      (default: "Senior Admin")
 *
 * No campuses, departments, programs, subjects, students, or role accounts
 * are seeded. After signing in as the bootstrap admin, configure the
 * institution through the UI:
 *   ICT → Structure   campuses, colleges/departments, programs
 *   ICT → Users       one account per real staff member/student
 *   Admin → Terms/Subjects/Sections   academic structure
 *
 *   npm run db:migrate   # (or db:deploy in production)
 *   BOOTSTRAP_ADMIN_PASSWORD=... npm run db:seed
 */
const adapter = new PrismaPg(process.env.DATABASE_URL ?? process.env.DIRECT_URL ?? "");
const prisma = new PrismaClient({ adapter });

async function main() {
  const email = (process.env.BOOTSTRAP_ADMIN_EMAIL ?? "senioradmin@registrar.local").trim().toLowerCase();
  const name = (process.env.BOOTSTRAP_ADMIN_NAME ?? "Senior Admin").trim() || "Senior Admin";
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? "";
  if (!password) {
    throw new Error(
      "BOOTSTRAP_ADMIN_PASSWORD is not set. Set it in .env.local (or the shell env) before seeding — there is intentionally no default password in the template.",
    );
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error(`BOOTSTRAP_ADMIN_EMAIL "${email}" is not a valid email address.`);
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.user.upsert({
    where: { email },
    update: { name, role: "SENIOR_ADMIN", passwordHash, isActive: true },
    create: { email, name, role: "SENIOR_ADMIN", passwordHash, isActive: true },
  });

  console.log(`Bootstrapped SENIOR_ADMIN account: ${email}`);
  console.log("Next: sign in, then configure campuses/departments/programs (ICT → Structure) and create real user accounts (ICT → Users).");
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    console.error(err);
    await prisma.$disconnect();
    process.exit(1);
  });
