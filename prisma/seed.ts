import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import type { Role } from "../generated/prisma/client";

/**
 * TEMPLATE seed — minimal, client-ready.
 *
 * Creates ONLY:
 *   1. One main campus (code MAIN) — the client adds their own campuses,
 *      departments, programs and subjects from ICT → Structure as SENIOR_ADMIN.
 *   2. One login account per role, with generic role-based names.
 *
 * No students, faculty, sections, subjects, dorms, employers or other demo
 * datasets are seeded. Everything else starts empty and is created through
 * the UI.
 *
 * Passwords come from env (SEED_*_PASSWORD) with local-only defaults.
 * NEVER run against production with the defaults.
 *   npm run db:seed
 */
const adapter = new PrismaPg(process.env.DATABASE_URL ?? process.env.DIRECT_URL ?? "");
const prisma = new PrismaClient({ adapter });

const SEED_USERS: { email: string; name: string; role: Role; passwordEnv: string; fallback: string }[] = [
  { email: "admin@registrar.local", name: "Admin", role: "ADMIN", passwordEnv: "SEED_ADMIN_PASSWORD", fallback: "Admin123!" },
  { email: "senioradmin@registrar.local", name: "Senior Admin", role: "SENIOR_ADMIN", passwordEnv: "SEED_SENIOR_ADMIN_PASSWORD", fallback: "SeniorAdmin123!" },
  { email: "registrar@registrar.local", name: "Registrar", role: "REGISTRAR", passwordEnv: "SEED_REGISTRAR_PASSWORD", fallback: "Registrar123!" },
  { email: "student@registrar.local", name: "Student", role: "STUDENT", passwordEnv: "SEED_STUDENT_PASSWORD", fallback: "Student123!" },
  { email: "faculty@registrar.local", name: "Faculty", role: "FACULTY", passwordEnv: "SEED_FACULTY_PASSWORD", fallback: "Faculty123!" },
  { email: "dean@registrar.local", name: "Dean", role: "DEAN", passwordEnv: "SEED_DEAN_PASSWORD", fallback: "Dean12345!" },
  { email: "finance@registrar.local", name: "Finance Officer", role: "FINANCE", passwordEnv: "SEED_FINANCE_PASSWORD", fallback: "Finance123!" },
  { email: "library@registrar.local", name: "Library Officer", role: "LIBRARY", passwordEnv: "SEED_LIBRARY_PASSWORD", fallback: "Library123!" },
  { email: "counselor@registrar.local", name: "Counselor", role: "COUNSELOR", passwordEnv: "SEED_COUNSELOR_PASSWORD", fallback: "Counselor123!" },
  { email: "discipline@registrar.local", name: "Discipline Officer", role: "DISCIPLINE_OFFICER", passwordEnv: "SEED_DISCIPLINE_PASSWORD", fallback: "Discipline123!" },
  { email: "parent@registrar.local", name: "Parent", role: "PARENT", passwordEnv: "SEED_PARENT_PASSWORD", fallback: "Parent12345!" },
  { email: "admissions@registrar.local", name: "Admissions Officer", role: "ADMISSIONS_OFFICER", passwordEnv: "SEED_ADMISSIONS_PASSWORD", fallback: "Admissions123!" },
  { email: "evaluator1@registrar.local", name: "Admissions Evaluator", role: "ADMISSIONS_EVALUATOR", passwordEnv: "SEED_EVALUATOR1_PASSWORD", fallback: "Evaluator123!" },
  { email: "evaluator2@registrar.local", name: "Admissions Evaluator", role: "ADMISSIONS_EVALUATOR", passwordEnv: "SEED_EVALUATOR2_PASSWORD", fallback: "Evaluator123!" },
  { email: "qa@registrar.local", name: "Quality Assurance Officer", role: "QUALITY_ASSURANCE_OFFICER", passwordEnv: "SEED_QA_PASSWORD", fallback: "Quality123!" },
  { email: "research@registrar.local", name: "Institutional Researcher", role: "INSTITUTIONAL_RESEARCHER", passwordEnv: "SEED_RESEARCH_PASSWORD", fallback: "Research123!" },
  { email: "chair@registrar.local", name: "Program Chair", role: "PROGRAM_CHAIR", passwordEnv: "SEED_CHAIR_PASSWORD", fallback: "Chair12345!" },
  { email: "librarian@registrar.local", name: "Librarian", role: "LIBRARIAN", passwordEnv: "SEED_LIBRARIAN_PASSWORD", fallback: "Library1235!" },
  { email: "health@registrar.local", name: "Health Officer", role: "HEALTH_OFFICER", passwordEnv: "SEED_HEALTH_PASSWORD", fallback: "Health1234!" },
  { email: "dorm@registrar.local", name: "Dorm Manager", role: "DORM_MANAGER", passwordEnv: "SEED_DORM_PASSWORD", fallback: "Dorm12345!" },
  { email: "career@registrar.local", name: "Career Counselor", role: "CAREER_COUNSELOR", passwordEnv: "SEED_CAREER_PASSWORD", fallback: "Career123!" },
  { email: "studentaffairs@registrar.local", name: "Student Affairs Coordinator", role: "STUDENT_AFFAIRS_COORDINATOR", passwordEnv: "SEED_STUDENT_AFFAIRS_PASSWORD", fallback: "Affairs123!" },
  { email: "athletics@registrar.local", name: "Athletics Coordinator", role: "ATHLETICS_COORDINATOR", passwordEnv: "SEED_ATHLETICS_PASSWORD", fallback: "Athletics1!" },
  { email: "ojt@registrar.local", name: "OJT Coordinator", role: "OJT_COORDINATOR", passwordEnv: "SEED_OJT_PASSWORD", fallback: "Ojt12345!" },
  { email: "grad@registrar.local", name: "Graduate Studies Director", role: "GRADUATE_STUDIES_DIRECTOR", passwordEnv: "SEED_GRAD_PASSWORD", fallback: "Grad12345!" },
  { email: "thesis@registrar.local", name: "Thesis Advisor", role: "THESIS_ADVISOR", passwordEnv: "SEED_THESIS_PASSWORD", fallback: "Thesis123!" },
  { email: "alumni@registrar.local", name: "Alumni Relations Officer", role: "ALUMNI_RELATIONS_OFFICER", passwordEnv: "SEED_ALUMNI_PASSWORD", fallback: "Alumni123!" },
  { email: "employer@registrar.local", name: "Employer Partner", role: "EMPLOYER_PARTNER", passwordEnv: "SEED_EMPLOYER_PASSWORD", fallback: "Employer1!" },
  { email: "lmsadmin@registrar.local", name: "LMS Integration Admin", role: "LMS_INTEGRATION_ADMIN", passwordEnv: "SEED_LMS_PASSWORD", fallback: "LmsAdmin1!" },
  { email: "ceadmin@registrar.local", name: "CE Administrator", role: "CE_ADMINISTRATOR", passwordEnv: "SEED_CE_PASSWORD", fallback: "CEAdmin123!" },
  { email: "prcliaison@registrar.local", name: "PRC Liaison", role: "PRC_LIAISON", passwordEnv: "SEED_PRC_PASSWORD", fallback: "PRC12345!" },
  { email: "boardreview@registrar.local", name: "Board Review Coordinator", role: "BOARD_REVIEW_COORDINATOR", passwordEnv: "SEED_BOARD_PASSWORD", fallback: "Board1234!" },
  { email: "ictadmin@registrar.local", name: "ICT Admin", role: "ICT_ADMIN", passwordEnv: "SEED_ICT_ADMIN_PASSWORD", fallback: "ICTAdmin123!" },
  { email: "ictsenior@registrar.local", name: "ICT Senior", role: "ICT_SENIOR", passwordEnv: "SEED_ICT_SENIOR_PASSWORD", fallback: "ICTSenior123!" },
  { email: "regdirector@registrar.local", name: "Registrar Director", role: "REGISTRAR_DIRECTOR", passwordEnv: "SEED_REGDIRECTOR_PASSWORD", fallback: "RegDir12345!" },
  { email: "deptreg.cea@registrar.local", name: "Department Registrar", role: "DEPARTMENT_REGISTRAR", passwordEnv: "SEED_DEPTREG_CEA_PASSWORD", fallback: "DeptRegCEA123!" },
  { email: "deptreg.cit@registrar.local", name: "Department Registrar", role: "DEPARTMENT_REGISTRAR", passwordEnv: "SEED_DEPTREG_CIT_PASSWORD", fallback: "DeptRegCIT123!" },
  { email: "deptadmin.ccis@registrar.local", name: "Department Admin", role: "DEPARTMENT_ADMIN", passwordEnv: "SEED_DEPTADMIN_PASSWORD", fallback: "DeptAdmin123!" },
  { email: "depthead.cea@registrar.local", name: "Department Head", role: "DEPARTMENT_HEAD", passwordEnv: "SEED_DEPTHEAD_PASSWORD", fallback: "DeptHead123!" },
  { email: "observer.cea@registrar.local", name: "Observer", role: "OBSERVER", passwordEnv: "SEED_OBSERVER_PASSWORD", fallback: "Observer123!" },
  { email: "researchdir@registrar.local", name: "Research Director", role: "RESEARCH_DIRECTOR", passwordEnv: "SEED_RESEARCHDIR_PASSWORD", fallback: "ResearchDir1!" },
  { email: "extdir@registrar.local", name: "Extension Director", role: "EXTENSION_DIRECTOR", passwordEnv: "SEED_EXTDIR_PASSWORD", fallback: "ExtDir1234!" },
  { email: "irbchair@registrar.local", name: "IRB Chair", role: "IRB_CHAIR", passwordEnv: "SEED_IRBCHAIR_PASSWORD", fallback: "IRBChair123!" },
  { email: "irbmember@registrar.local", name: "IRB Member", role: "IRB_MEMBER", passwordEnv: "SEED_IRBMEMBER_PASSWORD", fallback: "IRBMember1!" },
  { email: "tto@registrar.local", name: "Technology Transfer Officer", role: "TECHNOLOGY_TRANSFER_OFFICER", passwordEnv: "SEED_TTO_PASSWORD", fallback: "TTO123456!" },
  { email: "kmanager@registrar.local", name: "Knowledge Manager", role: "KNOWLEDGE_MANAGER", passwordEnv: "SEED_KM_PASSWORD", fallback: "KM1234567!" },
  { email: "repolib@registrar.local", name: "Repository Librarian", role: "REPOSITORY_LIBRARIAN", passwordEnv: "SEED_REPOLIB_PASSWORD", fallback: "RepoLib123!" },
];

async function main() {
  for (const u of SEED_USERS) {
    const password = process.env[u.passwordEnv] ?? u.fallback;
    const passwordHash = await bcrypt.hash(password, 12);
    await prisma.user.upsert({
      where: { email: u.email },
      update: { name: u.name, role: u.role, passwordHash },
      create: { email: u.email, name: u.name, role: u.role, passwordHash },
    });
  }

  // One placeholder main campus. SENIOR_ADMIN adds the client's real campuses
  // (ICT → Structure), then departments, programs and subjects.
  await prisma.institutionCampus.upsert({
    where: { code: "MAIN" },
    update: {},
    create: {
      code: "MAIN",
      name: "Main Campus",
      region: "—",
      isMain: true,
      isActive: true,
    },
  });

  console.log(`Seeded ${SEED_USERS.length} role accounts + 1 main campus (MAIN).`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    console.error(err);
    await prisma.$disconnect();
    process.exit(1);
  });
