/**
 * Phase 15 backfill (idempotent; safe to re-run):
 * 1) Colleges per UA reference (or existing rows win).
 * 2) ProgramCampusOffering rows from distinct (Student.program, Student.campusId)
 *    plus the §5A illustrative mapping.
 * 3) Student/Subject/Section/Faculty departmentId via Program + alias map.
 * 4) AuditLog departmentId/campusId best-effort via Student joins (entity rows
 *    carry entity='Student' with entityId = Student.id for student.* actions).
 * 5) RoleAssignment rows from existing User.role values.
 * Run: DATABASE_URL=... npx tsx scripts/backfill-departments.ts
 * (prisma/seed.ts performs the same writes for fresh environments.)
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is not set.");
const prisma = new PrismaClient({ adapter: new PrismaPg(connectionString) });

export const COLLEGE_DEFS: Array<{ code: string; name: string }> = [
  { code: "CAS", name: "College of Arts and Sciences" },
  { code: "CMG", name: "College of Management and Governance" },
  { code: "CMS", name: "College of Maritime Studies" },
  { code: "CIT", name: "College of Industrial Technology" },
  { code: "CCJE", name: "College of Criminal Justice and Education" },
  { code: "CEA", name: "College of Engineering and Architecture" },
  { code: "CCIS", name: "College of Computing and Information Sciences" },
  { code: "CTE", name: "College of Teacher Education" },
  { code: "GS", name: "Graduate Studies" },
];

export const PROGRAM_ALIAS: Record<string, string> = {
  "College of Technology": "CIT",
  "College of Business and Accountancy": "CMG",
  "College of Computer Studies": "CCIS",
  "Engineering & Architecture": "CEA",
  "College of Criminal Justice Education": "CCJE",
};

/** program name → [departmentCode, campusCodes[]] (UA illustrative mapping, §5A) */
export const PROGRAM_CAMPUS_MAP: Array<{ name: string; dept: string; campuses: string[] }> = [
  { name: "BA Psychology", dept: "CAS", campuses: ["MAIN"] },
  { name: "BA Communication", dept: "CAS", campuses: ["MAIN"] },
  { name: "BA English Language Studies", dept: "CAS", campuses: ["MAIN"] },
  { name: "BS Community Development", dept: "CAS", campuses: ["MAIN"] },
  { name: "BS Accountancy", dept: "CMG", campuses: ["MAIN"] },
  { name: "BS Management Accounting", dept: "CMG", campuses: ["MAIN"] },
  { name: "BS Tourism Management", dept: "CMG", campuses: ["MAIN"] },
  { name: "BS Business Administration", dept: "CMG", campuses: ["MAIN"] },
  { name: "BS Office Administration", dept: "CMG", campuses: ["MAIN"] },
  { name: "BS Cooperatives Management", dept: "CMG", campuses: ["MAIN"] },
  { name: "BS Hospitality Management", dept: "CMG", campuses: ["MAIN", "LIBERTAD", "CALUYA"] },
  { name: "BS Entrepreneurship", dept: "CMG", campuses: ["MAIN", "CALUYA"] },
  { name: "BS Marine Engineering", dept: "CMS", campuses: ["MAIN"] },
  { name: "BS Marine Transportation", dept: "CMS", campuses: ["MAIN"] },
  { name: "BIT Automotive Technology", dept: "CIT", campuses: ["MAIN"] },
  { name: "BIT Electronics Technology", dept: "CIT", campuses: ["MAIN"] },
  { name: "BIT Electrical Technology", dept: "CIT", campuses: ["MAIN", "CALUYA"] },
  { name: "BIT Food Service Technology", dept: "CIT", campuses: ["MAIN", "CALUYA"] },
  { name: "BS Criminology", dept: "CCJE", campuses: ["MAIN"] },
  { name: "BS Industrial Security Management", dept: "CCJE", campuses: ["MAIN"] },
  { name: "BS Civil Engineering", dept: "CEA", campuses: ["MAIN"] },
  { name: "BS Mechanical Engineering", dept: "CEA", campuses: ["MAIN"] },
  { name: "BS Electrical Engineering", dept: "CEA", campuses: ["MAIN"] },
  { name: "BS Electronics Engineering", dept: "CEA", campuses: ["MAIN"] },
  { name: "BS Computer Engineering", dept: "CEA", campuses: ["MAIN"] },
  { name: "BS Architecture", dept: "CEA", campuses: ["MAIN"] },
  { name: "BS Computer Science", dept: "CCIS", campuses: ["MAIN", "HAMTIC"] },
  { name: "BS Information Technology", dept: "CCIS", campuses: ["MAIN", "LIBERTAD"] },
  { name: "BS Information System", dept: "CCIS", campuses: ["MAIN", "TIBIAO"] },
  { name: "Bachelor of Library and Information Science", dept: "CCIS", campuses: ["MAIN"] },
  { name: "Bachelor of Elementary Education", dept: "CTE", campuses: ["MAIN"] },
  { name: "Bachelor of Secondary Education", dept: "CTE", campuses: ["MAIN"] },
  { name: "Bachelor of Physical Education", dept: "CTE", campuses: ["MAIN"] },
  { name: "BSEd English", dept: "CTE", campuses: ["MAIN", "HAMTIC"] },
  { name: "BS Nursing", dept: "CAS", campuses: ["MAIN"] },
  { name: "BS Agriculture", dept: "CAS", campuses: ["HAMTIC"] },
  { name: "BS Fisheries", dept: "CAS", campuses: ["MAIN"] },
];

async function main() {
  const main = await prisma.institutionCampus.findFirst({ where: { isMain: true } })
    ?? await prisma.institutionCampus.findFirst({ where: { code: "MAIN" } });
  if (!main) throw new Error("No MAIN campus found — seed campuses first.");
  const campuses = await prisma.institutionCampus.findMany({ select: { id: true, code: true } });
  const campusByCode = new Map(campuses.map((c) => [c.code, c.id]));

  const deptByCode = new Map<string, string>();
  for (const def of COLLEGE_DEFS) {
    const row = await prisma.department.upsert({
      where: { code: def.code },
      update: {},
      create: { code: def.code, name: def.name, type: "COLLEGE", campusId: main.id },
      select: { id: true },
    });
    deptByCode.set(def.code, row.id);
  }

  const programByName = new Map<string, { id: string; departmentId: string }>();
  for (const entry of PROGRAM_CAMPUS_MAP) {
    const deptId = deptByCode.get(entry.dept);
    if (!deptId) continue;
    const code = entry.name.replace(/[^A-Za-z0-9]+/g, "-").toUpperCase().slice(0, 40);
    const program = await prisma.program.upsert({
      where: { code },
      update: {},
      create: { code, name: entry.name, departmentId: deptId },
      select: { id: true, departmentId: true },
    });
    programByName.set(entry.name, program);
    for (const campusCode of entry.campuses) {
      const campusId = campusByCode.get(campusCode);
      if (!campusId) continue;
      await prisma.programCampusOffering.upsert({
        where: { programId_campusId: { programId: program.id, campusId } },
        update: {},
        create: { programId: program.id, campusId },
      }).catch(() => undefined);
    }
  }

  // 2b) Offerings from existing student rows.
  const pairs: Array<{ program: string; campusId: string }> = await prisma.$queryRaw`
    SELECT DISTINCT program, "campusId" FROM "Student" WHERE "campusId" IS NOT NULL`;
  for (const pair of pairs) {
    const deptCode = PROGRAM_ALIAS[pair.program];
    let program = programByName.get(pair.program) ?? null;
    if (!program) {
      const deptId = deptCode ? deptByCode.get(deptCode) : main ? deptByCode.get("CAS") : undefined;
      if (!deptId) continue;
      const code = pair.program.replace(/[^A-Za-z0-9]+/g, "-").toUpperCase().slice(0, 40);
      program = await prisma.program.upsert({
        where: { code },
        update: {},
        create: { code, name: pair.program, departmentId: deptId },
        select: { id: true, departmentId: true },
      });
      programByName.set(pair.program, program);
    }
    await prisma.programCampusOffering.upsert({
      where: { programId_campusId: { programId: program.id, campusId: pair.campusId } },
      update: {},
      create: { programId: program.id, campusId: pair.campusId },
    }).catch(() => undefined);
  }

  // 3) Backfills.
  for (const [name, program] of programByName) {
    await prisma.student.updateMany({ where: { program: name, departmentId: null }, data: { departmentId: program.departmentId } });
    await prisma.subject.updateMany({ where: { program: name, departmentId: null }, data: { departmentId: program.departmentId } });
  }
  for (const [alias, deptCode] of Object.entries(PROGRAM_ALIAS)) {
    const deptId = deptByCode.get(deptCode);
    if (!deptId) continue;
    await prisma.student.updateMany({ where: { program: alias, departmentId: null }, data: { departmentId: deptId } });
  }
  const sections = await prisma.section.findMany({
    where: { departmentId: null },
    select: { id: true, subject: { select: { departmentId: true } } },
    take: 5000,
  });
  for (const s of sections) {
    if (s.subject.departmentId) await prisma.section.update({ where: { id: s.id }, data: { departmentId: s.subject.departmentId } }).catch(() => undefined);
  }
  for (const [name, program] of programByName) {
    await prisma.faculty.updateMany({ where: { department: { contains: name, mode: "insensitive" }, departmentId: null }, data: { departmentId: program.departmentId } }).catch(() => undefined);
  }

  // 4) AuditLog best-effort via Student entity rows.
  // NOTE: the Phase 1 append-only trigger REJECTS AuditLog UPDATEs by design —
  // historical rows keep null departmentId/campusId and surface in the
  // /admin/audit?departmentId=null report instead of being rewritten.
  let updated = 0;
  try {
    updated = await prisma.$executeRaw`
      UPDATE "AuditLog" a SET "departmentId" = s."departmentId", "campusId" = s."campusId"
      FROM "Student" s
      WHERE a.entity = 'Student' AND a."entityId" = s.id AND a."departmentId" IS NULL`;
  } catch {
    console.warn("AuditLog backfill skipped: append-only trigger rejected UPDATE (expected). Historical rows remain null-scoped.");
  }
  const orphans = await prisma.auditLog.count({ where: { departmentId: null } });

  // 5) RoleAssignment ledger from existing roles.
  const users = await prisma.user.findMany({ select: { id: true, role: true } });
  for (const u of users) {
    const exists = await prisma.roleAssignment.findFirst({ where: { userId: u.id, role: u.role, status: "ACTIVE" } });
    if (!exists) {
      await prisma.roleAssignment.create({
        data: { userId: u.id, role: u.role, reason: "Phase 15 backfill from User.role", status: "ACTIVE", assignedById: u.id },
      }).catch(() => undefined);
    }
  }

  console.log(`Backfill done. AuditLog rows updated: ${updated}; still null departmentId: ${orphans} (see /admin/audit?departmentId=null).`);
}

main().then(() => prisma.$disconnect()).catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
