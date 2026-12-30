import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import type { Role } from "../generated/prisma/client";

/**
 * Local-dev seed: one user per role + one sample Student (for privacy-export tests).
 * Passwords come from env (SEED_*_PASSWORD) with local-only defaults.
 * NEVER run against production with the defaults.
 *   npm run db:seed
 */
const adapter = new PrismaPg(process.env.DATABASE_URL ?? process.env.DIRECT_URL ?? "");
const prisma = new PrismaClient({ adapter });

const SEED_USERS: { email: string; name: string; role: Role; passwordEnv: string; fallback: string }[] = [
  { email: "admin@registrar.local", name: "Ada Admin", role: "ADMIN", passwordEnv: "SEED_ADMIN_PASSWORD", fallback: "Admin123!" },
  { email: "senioradmin@registrar.local", name: "Sam Senior Admin", role: "SENIOR_ADMIN", passwordEnv: "SEED_SENIOR_ADMIN_PASSWORD", fallback: "SeniorAdmin123!" },
  { email: "registrar@registrar.local", name: "Rita Registrar", role: "REGISTRAR", passwordEnv: "SEED_REGISTRAR_PASSWORD", fallback: "Registrar123!" },
  { email: "student@registrar.local", name: "Sam Student", role: "STUDENT", passwordEnv: "SEED_STUDENT_PASSWORD", fallback: "Student123!" },
  { email: "faculty@registrar.local", name: "Fred Faculty", role: "FACULTY", passwordEnv: "SEED_FACULTY_PASSWORD", fallback: "Faculty123!" },
  { email: "dean@registrar.local", name: "Dana Dean", role: "DEAN", passwordEnv: "SEED_DEAN_PASSWORD", fallback: "Dean12345!" },
  { email: "finance@registrar.local", name: "Faye Finance", role: "FINANCE", passwordEnv: "SEED_FINANCE_PASSWORD", fallback: "Finance123!" },
  { email: "library@registrar.local", name: "Lee Library", role: "LIBRARY", passwordEnv: "SEED_LIBRARY_PASSWORD", fallback: "Library123!" },
  { email: "counselor@registrar.local", name: "Cara Counselor", role: "COUNSELOR", passwordEnv: "SEED_COUNSELOR_PASSWORD", fallback: "Counselor123!" },
  { email: "discipline@registrar.local", name: "Dan Discipline", role: "DISCIPLINE_OFFICER", passwordEnv: "SEED_DISCIPLINE_PASSWORD", fallback: "Discipline123!" },
  { email: "parent@registrar.local", name: "Pat Parent", role: "PARENT", passwordEnv: "SEED_PARENT_PASSWORD", fallback: "Parent12345!" },
  { email: "admissions@registrar.local", name: "Ana Admissions", role: "ADMISSIONS_OFFICER", passwordEnv: "SEED_ADMISSIONS_PASSWORD", fallback: "Admissions123!" },
  { email: "evaluator1@registrar.local", name: "Evan Evaluator", role: "ADMISSIONS_EVALUATOR", passwordEnv: "SEED_EVALUATOR1_PASSWORD", fallback: "Evaluator123!" },
  { email: "evaluator2@registrar.local", name: "Ella Evaluator", role: "ADMISSIONS_EVALUATOR", passwordEnv: "SEED_EVALUATOR2_PASSWORD", fallback: "Evaluator123!" },
  { email: "qa@registrar.local", name: "Quinn QA", role: "QUALITY_ASSURANCE_OFFICER", passwordEnv: "SEED_QA_PASSWORD", fallback: "Quality123!" },
  { email: "research@registrar.local", name: "Rhea Researcher", role: "INSTITUTIONAL_RESEARCHER", passwordEnv: "SEED_RESEARCH_PASSWORD", fallback: "Research123!" },
  { email: "chair@registrar.local", name: "Chad Chair", role: "PROGRAM_CHAIR", passwordEnv: "SEED_CHAIR_PASSWORD", fallback: "Chair12345!" },
  { email: "librarian@registrar.local", name: "Lena Librarian", role: "LIBRARIAN", passwordEnv: "SEED_LIBRARIAN_PASSWORD", fallback: "Library1235!" },
  { email: "health@registrar.local", name: "Hana Health", role: "HEALTH_OFFICER", passwordEnv: "SEED_HEALTH_PASSWORD", fallback: "Health1234!" },
  { email: "dorm@registrar.local", name: "Dan Dorm", role: "DORM_MANAGER", passwordEnv: "SEED_DORM_PASSWORD", fallback: "Dorm12345!" },
  { email: "career@registrar.local", name: "Cora Career", role: "CAREER_COUNSELOR", passwordEnv: "SEED_CAREER_PASSWORD", fallback: "Career123!" },
  { email: "studentaffairs@registrar.local", name: "Sara Affairs", role: "STUDENT_AFFAIRS_COORDINATOR", passwordEnv: "SEED_STUDENT_AFFAIRS_PASSWORD", fallback: "Affairs123!" },
  { email: "athletics@registrar.local", name: "Andy Athletics", role: "ATHLETICS_COORDINATOR", passwordEnv: "SEED_ATHLETICS_PASSWORD", fallback: "Athletics1!" },
  { email: "ojt@registrar.local", name: "Olive OJT", role: "OJT_COORDINATOR", passwordEnv: "SEED_OJT_PASSWORD", fallback: "Ojt12345!" },
  { email: "grad@registrar.local", name: "Grace Grad", role: "GRADUATE_STUDIES_DIRECTOR", passwordEnv: "SEED_GRAD_PASSWORD", fallback: "Grad12345!" },
  { email: "thesis@registrar.local", name: "Theo Thesis", role: "THESIS_ADVISOR", passwordEnv: "SEED_THESIS_PASSWORD", fallback: "Thesis123!" },
  { email: "alumni@registrar.local", name: "Ana Alumni", role: "ALUMNI_RELATIONS_OFFICER", passwordEnv: "SEED_ALUMNI_PASSWORD", fallback: "Alumni123!" },
  { email: "employer@registrar.local", name: "Eve Employer", role: "EMPLOYER_PARTNER", passwordEnv: "SEED_EMPLOYER_PASSWORD", fallback: "Employer1!" },
  { email: "lmsadmin@registrar.local", name: "Liam LMS", role: "LMS_INTEGRATION_ADMIN", passwordEnv: "SEED_LMS_PASSWORD", fallback: "LmsAdmin1!" },
  { email: "ceadmin@registrar.local", name: "Carlos CE", role: "CE_ADMINISTRATOR", passwordEnv: "SEED_CE_PASSWORD", fallback: "CEAdmin123!" },
  { email: "prcliaison@registrar.local", name: "Paul PRC", role: "PRC_LIAISON", passwordEnv: "SEED_PRC_PASSWORD", fallback: "PRC12345!" },
  { email: "boardreview@registrar.local", name: "Bea Board", role: "BOARD_REVIEW_COORDINATOR", passwordEnv: "SEED_BOARD_PASSWORD", fallback: "Board1234!" },
  { email: "ictadmin@registrar.local", name: "Ivan ICT", role: "ICT_ADMIN", passwordEnv: "SEED_ICT_ADMIN_PASSWORD", fallback: "ICTAdmin123!" },
  { email: "ictsenior@registrar.local", name: "Irene ICT Senior", role: "ICT_SENIOR", passwordEnv: "SEED_ICT_SENIOR_PASSWORD", fallback: "ICTSenior123!" },
  { email: "regdirector@registrar.local", name: "Ramon Director", role: "REGISTRAR_DIRECTOR", passwordEnv: "SEED_REGDIRECTOR_PASSWORD", fallback: "RegDir12345!" },
  { email: "deptreg.cea@registrar.local", name: "Dana CEA Registrar", role: "DEPARTMENT_REGISTRAR", passwordEnv: "SEED_DEPTREG_CEA_PASSWORD", fallback: "DeptRegCEA123!" },
  { email: "deptreg.cit@registrar.local", name: "Cito CIT Registrar", role: "DEPARTMENT_REGISTRAR", passwordEnv: "SEED_DEPTREG_CIT_PASSWORD", fallback: "DeptRegCIT123!" },
  { email: "deptadmin.ccis@registrar.local", name: "Celia CCIS Admin", role: "DEPARTMENT_ADMIN", passwordEnv: "SEED_DEPTADMIN_PASSWORD", fallback: "DeptAdmin123!" },
  { email: "depthead.cea@registrar.local", name: "Hector CEA Head", role: "DEPARTMENT_HEAD", passwordEnv: "SEED_DEPTHEAD_PASSWORD", fallback: "DeptHead123!" },
  { email: "observer.cea@registrar.local", name: "Olive Observer", role: "OBSERVER", passwordEnv: "SEED_OBSERVER_PASSWORD", fallback: "Observer123!" },
  { email: "researchdir@registrar.local", name: "Rhea Research", role: "RESEARCH_DIRECTOR", passwordEnv: "SEED_RESEARCHDIR_PASSWORD", fallback: "ResearchDir1!" },
  { email: "extdir@registrar.local", name: "Emil Extension", role: "EXTENSION_DIRECTOR", passwordEnv: "SEED_EXTDIR_PASSWORD", fallback: "ExtDir1234!" },
  { email: "irbchair@registrar.local", name: "Ivy IRB Chair", role: "IRB_CHAIR", passwordEnv: "SEED_IRBCHAIR_PASSWORD", fallback: "IRBChair123!" },
  { email: "irbmember@registrar.local", name: "Ian IRB Member", role: "IRB_MEMBER", passwordEnv: "SEED_IRBMEMBER_PASSWORD", fallback: "IRBMember1!" },
  { email: "tto@registrar.local", name: "Tess TTO", role: "TECHNOLOGY_TRANSFER_OFFICER", passwordEnv: "SEED_TTO_PASSWORD", fallback: "TTO123456!" },
  { email: "kmanager@registrar.local", name: "Katrina KM", role: "KNOWLEDGE_MANAGER", passwordEnv: "SEED_KM_PASSWORD", fallback: "KM1234567!" },
  { email: "repolib@registrar.local", name: "Rhea Repository", role: "REPOSITORY_LIBRARIAN", passwordEnv: "SEED_REPOLIB_PASSWORD", fallback: "RepoLib123!" },
];

async function main() {
  const printed: { email: string; password: string; role: Role }[] = [];

  for (const u of SEED_USERS) {
    const password = process.env[u.passwordEnv] ?? u.fallback;
    const passwordHash = await bcrypt.hash(password, 12);
    await prisma.user.upsert({
      where: { email: u.email },
      update: { name: u.name, role: u.role, passwordHash },
      create: { email: u.email, name: u.name, role: u.role, passwordHash },
    });
    printed.push({ email: u.email, password, role: u.role });
  }

  const adminUser = await prisma.user.findUniqueOrThrow({ where: { email: "admin@registrar.local" } });
  const year = new Date().getFullYear();
  const student = await prisma.student.upsert({
    where: { lrn: "123456789012" },
    update: {},
    create: {
      studentId: `${year}-0001`,
      lrn: "123456789012",
      firstName: "Juan",
      lastName: "Dela Cruz",
      email: "juan.delacruz@example.edu",
      dateOfBirth: new Date("2008-05-01"),
      gender: "MALE",
      program: "BS Computer Science",
      curriculumVersion: "2024",
      yearLevel: 1,
      createdById: adminUser.id,
    },
  });
  await prisma.studentIdCounter.upsert({
    where: { year },
    update: { lastValue: { increment: 0 } },
    create: { year, lastValue: 1 },
  });
  // Link the STUDENT login to this record so self-read checks work.
  await prisma.user.update({
    where: { email: "student@registrar.local" },
    data: { linkedStudentId: student.id },
  });

  // Phase 3: Program Outcome catalog + retention policies.
  const OUTCOMES: [string, string][] = [
    ["PO1", "Knowledgeable in the major discipline"],
    ["PO2", "Can apply knowledge and skills in professional practice"],
    ["PO3", "Can communicate effectively in local and global contexts"],
    ["PO4", "Can work effectively in team settings"],
    ["PO5", "Committed to ethical and professional standards"],
    ["PO6", "Recognizes the need for lifelong learning"],
  ];
  for (const [code, label] of OUTCOMES) {
    await prisma.programOutcome.upsert({
      where: { program_code: { program: "*", code } },
      update: { label, description: label },
      create: { program: "*", code, label, description: label },
    });
  }
  // Phase 6 backfill: every PO code referenced by Subject.outcomeMappingsJson must exist;
  // missing codes are created INACTIVE for admin review.
  const subjectsWithMappings = await prisma.subject.findMany({ select: { program: true, outcomeMappingsJson: true } });
  const referenced = new Set<string>();
  for (const s of subjectsWithMappings) {
    const mappings = (Array.isArray(s.outcomeMappingsJson) ? s.outcomeMappingsJson : []) as { programOutcomes?: string[] }[];
    for (const m of mappings) for (const code of m.programOutcomes ?? []) referenced.add(`${s.program}|${code}`);
  }
  for (const key of referenced) {
    const [program, code] = key.split("|") as [string, string];
    const exists = await prisma.programOutcome.findUnique({ where: { program_code: { program, code } } });
    const wildcard = await prisma.programOutcome.findUnique({ where: { program_code: { program: "*", code } } });
    if (!exists && !wildcard) {
      await prisma.programOutcome.create({
        data: { program, code, label: code, description: "Imported from subject mappings — review needed", isActive: false },
      });
      console.log(`Backfilled inactive ProgramOutcome ${program}/${code} from Subject mappings.`);
    }
  }
  // Phase 5 retention classes: Student/Enrollment/AuditLog ACADEMIC_CRITICAL (archive-only),
  // GeneratedId NON_CRITICAL 2y, Transcript TRANSCRIPT_DIPLOMA permanent.
  const POLICIES = [
    { entityType: "Student", recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: true },
    { entityType: "Enrollment", recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: true },
    { entityType: "GeneratedId", recordClass: "NON_CRITICAL", minimumRetentionYears: 2, retentionDays: 730, permanentArchive: false },
    { entityType: "Transcript", recordClass: "TRANSCRIPT_DIPLOMA", minimumRetentionYears: null, retentionDays: 0, permanentArchive: true },
    { entityType: "AuditLog", recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: true },
    { entityType: "Faculty", recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: true },
    { entityType: "GradeSubmission", recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: true },
    { entityType: "Assessment", recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: true },
    { entityType: "AssessmentScore", recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: true },
    { entityType: "GeneratedDocument", recordClass: "NON_CRITICAL", minimumRetentionYears: 2, retentionDays: 730, permanentArchive: false },
    { entityType: "GraduationApplication", recordClass: "TRANSCRIPT_DIPLOMA", minimumRetentionYears: null, retentionDays: 0, permanentArchive: true },
    { entityType: "AlumniRecord", recordClass: "TRANSCRIPT_DIPLOMA", minimumRetentionYears: null, retentionDays: 0, permanentArchive: true },
    { entityType: "TransferCredit", recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: true },
    { entityType: "DocumentRequest", recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: true },
  ] as const;
  for (const p of POLICIES) {
    await prisma.retentionPolicy.upsert({
      where: { entityType: p.entityType },
      update: { ...p, enabled: true },
      create: { ...p, enabled: true },
    });
  }
  // Phase 5 backfill: every student gets a public verify token (22-char URL-safe).
  const { randomBytes } = await import("node:crypto");
  const missing = await prisma.student.findMany({ where: { publicVerifyToken: null }, select: { id: true } });
  for (const s of missing) {
    await prisma.student.update({
      where: { id: s.id },
      data: { publicVerifyToken: randomBytes(16).toString("base64url") },
    });
  }

  // Phase 6: linked Faculty record for the faculty login.
  const facultyUser = await prisma.user.findUniqueOrThrow({ where: { email: "faculty@registrar.local" } });
  await prisma.faculty.upsert({
    where: { employeeId: "EMP-2026-001" },
    update: { userId: facultyUser.id, email: facultyUser.email },
    create: {
      employeeId: "EMP-2026-001",
      firstName: "Fred",
      lastName: "Faculty",
      email: facultyUser.email,
      department: "Computer Science",
      position: "Instructor I",
      userId: facultyUser.id,
    },
  });

  // Phase 7: placeholder Curriculum per program present in Student/Subject (Registrar edits next).
  const programs = new Set<string>();
  for (const s of await prisma.student.findMany({ select: { program: true, curriculumVersion: true } })) programs.add(s.program);
  for (const s of await prisma.subject.findMany({ select: { program: true } })) programs.add(s.program);
  for (const program of programs) {
    const version = (await prisma.student.findFirst({ where: { program }, select: { curriculumVersion: true } }))?.curriculumVersion ?? "2024";
    const subjects = await prisma.subject.findMany({ where: { program }, select: { id: true, units: true } });
    const totalUnits = subjects.reduce((n, s) => n + s.units, 0);
    const curriculum = await prisma.curriculum.upsert({
      where: { program_version: { program, version } },
      update: {},
      create: {
        program,
        version,
        effectiveFrom: new Date(`${year}-06-01T00:00:00.000Z`),
        totalUnits: Math.max(totalUnits, 1),
        gwaMinimum: 3.0,
        residencyUnits: 30,
      },
    });
    const existingReqs = await prisma.curriculumRequirement.count({ where: { curriculumId: curriculum.id } });
    if (existingReqs === 0) {
      await prisma.curriculumRequirement.createMany({
        data: subjects.map((s) => ({ curriculumId: curriculum.id, subjectId: s.id, category: "MAJOR" as const, isRequired: true, minGrade: "3.0" })),
      });
    }
  }

  // Phase 8 finance defaults.
  const FINANCE_DISCOUNTS = [
    { code: "SIBLING", name: "Sibling Discount", type: "PERCENTAGE" as const, value: "10", appliesTo: "TUITION_ONLY" as const, requiresApproval: false, isActive: true },
    { code: "EARLY_BIRD", name: "Early Bird Discount", type: "PERCENTAGE" as const, value: "5", appliesTo: "TOTAL_FEES" as const, requiresApproval: false, isActive: true },
    { code: "ALUMNI", name: "Alumni Dependent Discount", type: "PERCENTAGE" as const, value: "10", appliesTo: "TUITION_ONLY" as const, requiresApproval: true, isActive: false },
    { code: "DEAN_LISTER", name: "Dean's Lister Discount", type: "PERCENTAGE" as const, value: "25", appliesTo: "TUITION_ONLY" as const, requiresApproval: true, isActive: false },
  ];
  for (const d of FINANCE_DISCOUNTS) {
    await prisma.discount.upsert({
      where: { code: d.code },
      update: {},
      create: { ...d, value: d.value as never, effectiveFrom: new Date() },
    });
  }
  const FINANCE_SCHOLARSHIPS = [
    { code: "TES", name: "Tertiary Education Subsidy", sponsor: "CHED", type: "SUBSIDY" as const, coverageJson: { tuition: 0, stipend: 60000, bookAllowance: 5000 } },
    { code: "TDP", name: "Tulong Dunong Program", sponsor: "CHED", type: "GRANT" as const, coverageJson: { grantPerTerm: 15000 } },
    { code: "CHED-MERIT", name: "CHED Merit Scholarship", sponsor: "CHED", type: "FULL" as const, coverageJson: { tuition: "full", fees: "full" } },
    { code: "INST-ACADEMIC", name: "Institutional Academic Scholarship", sponsor: "UNIVERSITY", type: "PARTIAL" as const, coverageJson: { tuition: "full" } },
    { code: "DOST-SEI", name: "DOST-SEI Junior Level Science Scholarship", sponsor: "DOST", type: "SCHOLARSHIP" as const, coverageJson: { tuition: "full", stipend: 40000 } },
  ];
  for (const s of FINANCE_SCHOLARSHIPS) {
    await prisma.scholarship.upsert({
      where: { code: s.code },
      update: {},
      create: { code: s.code, name: s.name, sponsor: s.sponsor, type: s.type, coverageJson: s.coverageJson as never, isActive: false, effectiveFrom: new Date() },
    });
  }
  const HOLD_RULES = [
    { trigger: "BALANCE_THRESHOLD", thresholdAmount: "5000", gracePeriodDays: 30, blocksJson: ["enrollment", "graduation"] },
    { trigger: "PAST_DUE_INSTALLMENT", thresholdAmount: null, gracePeriodDays: 0, blocksJson: ["enrollment", "graduation"] },
    { trigger: "UNLIQUIDATED_GRANT", thresholdAmount: null, gracePeriodDays: 0, blocksJson: ["documents"] },
  ];
  for (const rule of HOLD_RULES) {
    const existing = await prisma.financialHoldConfig.findFirst({ where: { trigger: rule.trigger } });
    if (!existing) {
      await prisma.financialHoldConfig.create({
        data: {
          trigger: rule.trigger,
          thresholdAmount: rule.thresholdAmount as never,
          gracePeriodDays: rule.gracePeriodDays,
          blocksJson: rule.blocksJson as never,
          createdById: adminUser.id,
        },
      });
    }
  }
  // Fee-structure placeholders per program (Registrar edits amounts; see PHASE8_FINANCE.md).
  for (const program of programs) {
    const ay = `${year}-${year + 1}`;
    const existing = await prisma.feeStructure.findFirst({ where: { program, academicYear: ay } });
    if (!existing) {
      await prisma.feeStructure.create({
        data: {
          program,
          academicYear: ay,
          tuitionPerUnit: "1500" as never,
          effectiveFrom: new Date(`${year}-06-01T00:00:00.000Z`),
          createdById: adminUser.id,
          feeItems: {
            create: [
              { code: "MISC", name: "Miscellaneous Fee", amount: "2000" as never, category: "MISC" },
              { code: "LIB", name: "Library Fee", amount: "500" as never, category: "LIBRARY" },
            ],
          },
        },
      });
    }
  }
  for (const [entityType, retentionDays] of [["Payment", 3650], ["FeeAssessment", 3650], ["ScholarshipGrant", 1825]] as const) {
    await prisma.retentionPolicy.upsert({
      where: { entityType },
      update: { retentionDays, recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: Math.round(retentionDays / 365), permanentArchive: true, enabled: true },
      create: { entityType, retentionDays, recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: Math.round(retentionDays / 365), permanentArchive: true, enabled: true },
    });
  }

  // Phase 9: MAIN campus + backfills.
  const mainCampus = await prisma.institutionCampus.upsert({
    where: { code: "MAIN" },
    update: {},
    create: { code: "MAIN", name: "Main Campus", region: "NCR", isMain: true },
  });
  await prisma.student.updateMany({ where: { campusId: null }, data: { campusId: mainCampus.id } });
  await prisma.section.updateMany({ where: { campusId: null }, data: { campusId: mainCampus.id } });
  await prisma.faculty.updateMany({ where: { campusId: null }, data: { campusId: mainCampus.id } });
  // campusScopeJson backfill: Admin [] (all), Registrar/Faculty/others [MAIN].
  const scopeUsers = await prisma.user.findMany({ select: { id: true, role: true } });
  for (const u of scopeUsers) {
    if (u.role === "ADMIN") {
      await prisma.user.update({ where: { id: u.id }, data: { campusScopeJson: [] as never } });
    } else if (["REGISTRAR", "FACULTY", "DEAN", "FINANCE", "LIBRARY", "COUNSELOR", "DISCIPLINE_OFFICER"].includes(u.role)) {
      await prisma.user.update({ where: { id: u.id }, data: { campusScopeJson: [mainCampus.id] as never } });
    }
  }
  // Sample parent guardian linked to the seeded student (consent granted for grades+attendance).
  const parentUser = await prisma.user.findUniqueOrThrow({ where: { email: "parent@registrar.local" } });
  const guardian = await prisma.parentGuardian.upsert({
    where: { userId: parentUser.id },
    update: {},
    create: { userId: parentUser.id, firstName: "Pat", lastName: "Dela Cruz", relationship: "MOTHER", email: parentUser.email },
  });
  await prisma.studentGuardian.upsert({
    where: { studentId_guardianId: { studentId: student.id, guardianId: guardian.id } },
    update: {},
    create: {
      studentId: student.id,
      guardianId: guardian.id,
      isPrimary: true,
      consentToShare: true,
      sharedResourcesJson: ["grades", "attendance"] as never,
      consentGivenAt: new Date(),
    },
  });
  await prisma.user.update({ where: { id: parentUser.id }, data: { campusScopeJson: [mainCampus.id] as never } });
  // Sample evaluation period for the active term.
  const activeTerm = await prisma.term.findFirst({ where: { active: true } });
  if (activeTerm) {
    const existingPeriod = await prisma.facultyEvaluationPeriod.findFirst({ where: { termId: activeTerm.id } });
    if (!existingPeriod) {
      await prisma.facultyEvaluationPeriod.create({
        data: {
          termId: activeTerm.id,
          opensAt: new Date(),
          closesAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          instrumentJson: { version: "v1", items: [{ id: "Q1", category: "Teaching Effectiveness", text: "The instructor explains concepts clearly.", scale: "1-5" }] } as never,
          createdById: adminUser.id,
        },
      });
    }
  }
  for (const entityType of ["DisciplinaryIncident", "DisciplinaryCase", "DisciplinarySanction", "AttendanceRecord", "FacultyEvaluationResponse", "EarlyWarningAlert", "InterventionRecord"]) {
    await prisma.retentionPolicy.upsert({
      where: { entityType },
      update: { recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: true, enabled: true },
      create: { entityType, recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: true, enabled: true },
    });
  }
  await prisma.retentionPolicy.upsert({
    where: { entityType: "DigitalSignature" },
    update: { recordClass: "TRANSCRIPT_DIPLOMA", minimumRetentionYears: null, retentionDays: 0, permanentArchive: true, enabled: true },
    create: { entityType: "DigitalSignature", recordClass: "TRANSCRIPT_DIPLOMA", minimumRetentionYears: null, retentionDays: 0, permanentArchive: true, enabled: true },
  });
  await prisma.retentionPolicy.upsert({
    where: { entityType: "ApiRequestLog" },
    update: { recordClass: "NON_CRITICAL", minimumRetentionYears: 1, retentionDays: 365, permanentArchive: false, enabled: true },
    create: { entityType: "ApiRequestLog", recordClass: "NON_CRITICAL", minimumRetentionYears: 1, retentionDays: 365, permanentArchive: false, enabled: true },
  });

  // Phase 10: admissions retention policies.
  // ApplicationDocument scans: NON_CRITICAL 2y after the application closes/converts.
  for (const entityType of ["Application", "Applicant", "AdmissionDecision", "Offer", "EntranceExamScore", "Interview"]) {
    await prisma.retentionPolicy.upsert({
      where: { entityType },
      update: { recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: true, enabled: true },
      create: { entityType, recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: true, enabled: true },
    });
  }
  for (const entityType of ["ApplicationDocument", "WaitlistEntry", "ApplicantCampaign"]) {
    await prisma.retentionPolicy.upsert({
      where: { entityType },
      update: { recordClass: "NON_CRITICAL", minimumRetentionYears: 2, retentionDays: 730, permanentArchive: false, enabled: true },
      create: { entityType, recordClass: "NON_CRITICAL", minimumRetentionYears: 2, retentionDays: 730, permanentArchive: false, enabled: true },
    });
  }

  // Phase 10: campus scope for admissions users + sample cycle/slots.
  for (const u of await prisma.user.findMany({ where: { role: { in: ["ADMISSIONS_OFFICER", "ADMISSIONS_EVALUATOR"] } }, select: { id: true } })) {
    await prisma.user.update({ where: { id: u.id }, data: { campusScopeJson: [mainCampus.id] as never } });
  }
  const nextTerm = await prisma.term.findFirst({ where: { code: { startsWith: "2027" } } }) ?? await prisma.term.findFirst({ orderBy: { startDate: "desc" } });
  const cycle = await prisma.applicationCycle.upsert({
    where: { code: "AY2027-2028-SEM1" },
    update: {},
    create: {
      code: "AY2027-2028-SEM1",
      label: "First Semester AY 2027-2028 Admissions",
      academicYear: "2027-2028",
      semester: "FIRST",
      termId: nextTerm?.id ?? null,
      campusId: mainCampus.id,
      opensAt: new Date("2027-01-01T00:00:00Z"),
      closesAt: new Date("2027-06-30T23:59:59Z"),
      decisionBy: new Date("2027-07-15T23:59:59Z"),
      acceptanceBy: new Date("2027-08-15T23:59:59Z"),
      enrollmentStart: new Date("2027-08-16T00:00:00Z"),
      enrollmentEnd: new Date("2027-09-30T23:59:59Z"),
      applicantTypesJson: ["FRESHMEN", "TRANSFER", "SHIFTEE", "SECOND_DEGREE"] as never,
      applicationFeeWaived: true,
      createdById: adminUser.id,
    },
  });
  const seededPrograms = await prisma.student.findMany({ select: { program: true }, distinct: ["program"] });
  const programList = seededPrograms.length ? seededPrograms.map((p) => p.program) : ["BS Computer Science", "BS Information Technology"];
  for (const program of programList) {
    await prisma.programSlot.upsert({
      where: { cycleId_program_yearLevel: { cycleId: cycle.id, program, yearLevel: 1 } },
      update: {},
      create: {
        cycleId: cycle.id, program, yearLevel: 1, quota: 50,
        reservedSlotsJson: { scholar: 5, transfer: 10 } as never,
        waitlistEnabled: true, waitlistMax: 50,
      },
    });
  }

  // Phase 11: accreditation bodies/standards (starter JSON) + retention + chair assignment.
  for (const entityType of ["AccreditationCycle", "SelfStudy", "AccreditationEvidence", "ProgramReview", "CurriculumRevision", "ContinuousImprovementCycle"]) {
    await prisma.retentionPolicy.upsert({
      where: { entityType },
      update: { recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: true, enabled: true },
      create: { entityType, recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: true, enabled: true },
    });
  }
  await prisma.retentionPolicy.upsert({
    where: { entityType: "WarehouseRefreshLog" },
    update: { recordClass: "NON_CRITICAL", minimumRetentionYears: null, retentionDays: 90, permanentArchive: false, enabled: true },
    create: { entityType: "WarehouseRefreshLog", recordClass: "NON_CRITICAL", minimumRetentionYears: null, retentionDays: 90, permanentArchive: false, enabled: true },
  });
  {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const starter = JSON.parse(readFileSync(join(process.cwd(), "prisma/seed/accreditation/starter.json"), "utf8")) as Record<string, {
      name: string; level: "PROGRAM" | "INSTITUTIONAL";
      standards: { code: string; name: string; requirements: { code: string; statement: string }[] }[];
    }>;
    for (const [code, def] of Object.entries(starter)) {
      const body = await prisma.accreditationBody.upsert({
        where: { code },
        update: { name: def.name, level: def.level },
        create: { code, name: def.name, level: def.level },
      });
      let order = 0;
      for (const std of def.standards) {
        const standard = await prisma.accreditationStandard.upsert({
          where: { bodyId_code: { bodyId: body.id, code: std.code } },
          update: { name: std.name, orderIndex: order },
          create: { bodyId: body.id, code: std.code, name: std.name, orderIndex: order },
        });
        order++;
        for (const req of std.requirements) {
          await prisma.accreditationRequirement.upsert({
            where: { standardId_code: { standardId: standard.id, code: req.code } },
            update: { statement: req.statement },
            create: { standardId: standard.id, code: req.code, statement: req.statement },
          });
        }
      }
    }
    // Program chair: linked Faculty row + assignment to the first seeded program.
    const chairUser = await prisma.user.findUniqueOrThrow({ where: { email: "chair@registrar.local" } });
    const chairFaculty = await prisma.faculty.upsert({
      where: { employeeId: "EMP-CHAIR-001" },
      update: { userId: chairUser.id, email: chairUser.email },
      create: {
        employeeId: "EMP-CHAIR-001", firstName: "Chad", lastName: "Chair",
        email: chairUser.email, department: "Computer Science", position: "Program Chair", userId: chairUser.id,
      },
    });
    const firstProgram = (await prisma.student.findFirst({ select: { program: true } }))?.program ?? "BS Computer Science";
    const existing = await prisma.programAssignment.findFirst({
      where: { facultyId: chairFaculty.id, program: firstProgram, role: "PROGRAM_CHAIR", isActive: true },
    });
    if (!existing) {
      await prisma.programAssignment.create({
        data: { facultyId: chairFaculty.id, program: firstProgram, role: "PROGRAM_CHAIR", assignedById: adminUser.id },
      });
    }
    for (const u of await prisma.user.findMany({ where: { role: { in: ["QUALITY_ASSURANCE_OFFICER", "INSTITUTIONAL_RESEARCHER", "PROGRAM_CHAIR"] } }, select: { id: true } })) {
      await prisma.user.update({ where: { id: u.id }, data: { campusScopeJson: [mainCampus.id] as never } });
    }
  }

  // Phase 12: patron types, sample dormitories (5 rooms each), retention policies.
  for (const pt of [
    { code: "STUDENT", name: "Student", maxActiveBorrows: 3, maxBorrowDays: 14, maxRenewals: 2, finePerDay: 5, reservationLimit: 3 },
    { code: "FACULTY", name: "Faculty", maxActiveBorrows: 10, maxBorrowDays: 30, maxRenewals: 3, finePerDay: 10, reservationLimit: 10 },
    { code: "STAFF", name: "Staff", maxActiveBorrows: 5, maxBorrowDays: 21, maxRenewals: 2, finePerDay: 5, reservationLimit: 5 },
    { code: "ALUMNI", name: "Alumni", maxActiveBorrows: 2, maxBorrowDays: 14, maxRenewals: 1, finePerDay: 10, reservationLimit: 2 },
    { code: "GUEST", name: "Guest", maxActiveBorrows: 1, maxBorrowDays: 7, maxRenewals: 0, finePerDay: 20, reservationLimit: 1 },
  ]) {
    await prisma.libraryPatronType.upsert({
      where: { code: pt.code },
      update: { name: pt.name, maxActiveBorrows: pt.maxActiveBorrows, maxBorrowDays: pt.maxBorrowDays, maxRenewals: pt.maxRenewals, finePerDay: pt.finePerDay, reservationLimit: pt.reservationLimit },
      create: pt,
    });
  }
  for (const d of [
    { code: "MALE-DORM-A", name: "Male Dormitory A", gender: "MALE" as const, capacity: 20, monthlyRate: 3500 },
    { code: "FEMALE-DORM-B", name: "Female Dormitory B", gender: "FEMALE" as const, capacity: 20, monthlyRate: 3500 },
  ]) {
    const dorm = await prisma.dormitory.upsert({
      where: { code: d.code },
      update: {},
      create: { code: d.code, name: d.name, gender: d.gender, capacity: d.capacity, monthlyRate: d.monthlyRate, campusId: mainCampus.id },
    });
    for (let i = 1; i <= 5; i++) {
      await prisma.dormitoryRoom.upsert({
        where: { dormitoryId_roomNumber: { dormitoryId: dorm.id, roomNumber: `10${i}` } },
        update: {},
        create: { dormitoryId: dorm.id, roomNumber: `10${i}`, capacity: 4, roomType: "QUAD" },
      });
    }
  }
  for (const entityType of ["LibraryBorrowing", "LibraryFine", "DormitoryBilling", "PlacementRecord"]) {
    await prisma.retentionPolicy.upsert({
      where: { entityType },
      update: { recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: true, enabled: true },
      create: { entityType, recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: true, enabled: true },
    });
  }
  for (const entityType of ["HealthRecord", "HealthConsultation", "ImmunizationRecord"]) {
    await prisma.retentionPolicy.upsert({
      where: { entityType },
      update: { recordClass: "MEDICAL_PRIVILEGED", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: true, enabled: true },
      create: { entityType, recordClass: "MEDICAL_PRIVILEGED", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: true, enabled: true },
    });
  }

  for (const u of await prisma.user.findMany({ where: { role: { in: ["LIBRARIAN", "HEALTH_OFFICER", "DORM_MANAGER", "CAREER_COUNSELOR", "STUDENT_AFFAIRS_COORDINATOR", "ATHLETICS_COORDINATOR"] } }, select: { id: true } })) {
    await prisma.user.update({ where: { id: u.id }, data: { campusScopeJson: [mainCampus.id] as never } });
  }

  // Phase 13 employer portal: verified employer + gated account for the seeded EMPLOYER_PARTNER user.
  {
    const employerUser = await prisma.user.findFirst({ where: { email: "employer@registrar.local" }, select: { id: true } });
    if (employerUser) {
      const employer = await prisma.employer.upsert({
        where: { id: "seed-employer-acme" },
        update: {},
        create: {
          id: "seed-employer-acme",
          name: "Acme Technologies Inc.",
          industry: "Information Technology",
          contactPersonName: "Eve Employer",
          contactEmail: "hr@acme.example",
          isVerified: true,
          verifiedAt: new Date(),
          verifiedById: adminUser.id,
        },
      });
      await prisma.employerAccount.upsert({
        where: { userId: employerUser.id },
        update: { employerId: employer.id, isActive: true },
        create: { employerId: employer.id, userId: employerUser.id, role: "HR_REPRESENTATIVE", isActive: true },
      });
    }
  }

  // Phase 13: OJT programs, graduate programs, credential definitions, LMS stub, revocation list, retention.
  {
    const firstProgram = (await prisma.student.findFirst({ select: { program: true } }))?.program ?? "BS Computer Science";
    const ojtPrograms = [
      { code: "OJT-BSCS-2026", name: "BS Computer Science Practicum", program: firstProgram },
    ];
    for (const p of ojtPrograms) {
      await prisma.ojtProgram.upsert({
        where: { code: p.code },
        update: {},
        create: {
          code: p.code, name: p.name, program: p.program,
          requiredHours: 486, minUnitsCompleted: 90,
          allowedYearLevelsJson: [4] as never,
          academicYear: "2026-2027", semester: "SECOND",
          courseCode: "CS-OJT", courseUnits: 6,
          startWindowStart: new Date("2027-01-05T00:00:00Z"), startWindowEnd: new Date("2027-02-15T00:00:00Z"),
          endWindowStart: new Date("2027-05-01T00:00:00Z"), endWindowEnd: new Date("2027-06-15T00:00:00Z"),
          createdById: adminUser.id,
        },
      });
    }
    for (const gp of [
      { code: "MS-CS", name: "Master of Science in Computer Science", degreeType: "MASTER_OF_SCIENCE" as const, program: firstProgram, minUnitsCoursework: 30, publicationRequirement: "1 peer-reviewed paper or conference proceeding" },
      { code: "PHD-ED", name: "Doctor of Education", degreeType: "DOCTOR_OF_EDUCATION" as const, program: "Education", minUnitsCoursework: 48, publicationRequirement: "1 international peer-reviewed paper" },
    ]) {
      await prisma.graduateProgram.upsert({
        where: { code: gp.code },
        update: {},
        create: { ...gp, thesisRequired: true, comprehensiveExamRequired: true, maxResidencyYears: 5 },
      });
    }
    for (const cd of [
      { code: "CERT-PYTHON-BASIC", name: "Python Basics", credentialType: "MICRO_CREDENTIAL" as const, description: "Foundational Python programming competency." },
      { code: "CERT-WEB-DEV", name: "Web Development", credentialType: "MICRO_CREDENTIAL" as const, description: "Modern web development fundamentals." },
      { code: "CERT-DATA-ANALYTICS", name: "Data Analytics", credentialType: "MICRO_CREDENTIAL" as const, description: "Data analysis with common tooling." },
    ]) {
      await prisma.credentialDefinition.upsert({
        where: { code: cd.code },
        update: {},
        create: {
          ...cd,
          issuerName: "University Registrar",
          criteriaJson: [{ criterion: "Passes the associated assessment with required evidence." }] as never,
          evidenceRequiredJson: ["assessment"] as never,
          issuerRolesJson: ["ADMIN", "REGISTRAR"] as never,
        },
      });
    }
    const lmsExisting = await prisma.lmsIntegration.findFirst({ where: { provider: "CANVAS" } });
    if (!lmsExisting) {
      await prisma.lmsIntegration.create({
        data: {
          provider: "CANVAS", name: "Canvas (stub — no credentials)",
          baseUrl: "https://canvas.example.edu",
          apiKeyEncrypted: "stub-not-configured",
          configuredById: adminUser.id, syncEnabled: false,
        },
      });
    }
    const zeroBits = Buffer.alloc(131072 / 8).toString("base64url");
    await prisma.revocationList.upsert({
      where: { listId: "revocation-2026-1" },
      update: {},
      create: { listId: "revocation-2026-1", purpose: "revocation", encodedList: zeroBits, totalEntries: 131072, usedEntries: 0 },
    });
    for (const entityType of ["OjtPlacement", "OjtDailyLog", "OjtEvaluation", "OjtSiteVisit", "Donation"]) {
      await prisma.retentionPolicy.upsert({
        where: { entityType },
        update: { recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: true, enabled: true },
        create: { entityType, recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: true, enabled: true },
      });
    }
    for (const entityType of ["GraduateStudent", "Thesis", "ThesisProposal", "DefenseSchedule", "Publication", "IssuedCredential"]) {
      await prisma.retentionPolicy.upsert({
        where: { entityType },
        update: { recordClass: "TRANSCRIPT_DIPLOMA", minimumRetentionYears: null, retentionDays: 0, permanentArchive: true, enabled: true },
        create: { entityType, recordClass: "TRANSCRIPT_DIPLOMA", minimumRetentionYears: null, retentionDays: 0, permanentArchive: true, enabled: true },
      });
    }
    await prisma.retentionPolicy.upsert({
      where: { entityType: "LmsSyncLog" },
      update: { recordClass: "NON_CRITICAL", minimumRetentionYears: 1, retentionDays: 365, permanentArchive: false, enabled: true },
      create: { entityType: "LmsSyncLog", recordClass: "NON_CRITICAL", minimumRetentionYears: 1, retentionDays: 365, permanentArchive: false, enabled: true },
    });
    for (const entityType of ["PredictiveModelRun", "PredictiveAlert"]) {
      await prisma.retentionPolicy.upsert({
        where: { entityType },
        update: { recordClass: "NON_CRITICAL", minimumRetentionYears: 2, retentionDays: 730, permanentArchive: false, enabled: true },
        create: { entityType, recordClass: "NON_CRITICAL", minimumRetentionYears: 2, retentionDays: 730, permanentArchive: false, enabled: true },
      });
    }
    for (const entityType of ["AlumniEvent", "AlumniEventRegistration", "AlumniMentorship", "GivingCampaign", "AlumniChapter"]) {
      await prisma.retentionPolicy.upsert({
        where: { entityType },
        update: { recordClass: "NON_CRITICAL", minimumRetentionYears: 5, retentionDays: 1825, permanentArchive: false, enabled: true },
        create: { entityType, recordClass: "NON_CRITICAL", minimumRetentionYears: 5, retentionDays: 1825, permanentArchive: false, enabled: true },
      });
    }
    // Thesis-advisor faculty flag for the seeded faculty member.
    await prisma.faculty.updateMany({
      where: { employeeId: "EMP-2026-001" },
      data: { isThesisAdvisor: true, maxThesisLoad: 5 },
    });
  }

  // Phase 14: CE programs, licensure programs, external provider, ETEEAP assessor flag, retention.
  {
    const adminId = adminUser.id;
    const cePrograms = [
      { code: "CPE-NURSING-CPD-2026", title: "Nursing CPD — Critical Care", category: "HEALTHCARE" as const, deliveryMode: "HYBRID" as const, durationHours: 30, cpdUnits: 30, cpdUnitType: "NON_FORMAL_LEARNING" as const, cpdCompetencyArea: "Critical Care Nursing", prcProfession: "NURSING", fee: 3500, assessmentMethod: "EXAM", passingCriteria: "Score >= 75% on the post-test." },
      { code: "CPE-IT-FULLSTACK", title: "IT Full Stack Bootcamp", category: "IT_AND_COMPUTING" as const, deliveryMode: "ONLINE" as const, durationHours: 240, cpdUnits: 0, prcProfession: "INFORMATION_TECHNOLOGY", fee: 45000, assessmentMethod: "PROJECT", passingCriteria: "Deliver a passing capstone project." },
      { code: "CPE-TEACHING-2026", title: "Teaching Strategies Workshop", category: "EDUCATION" as const, deliveryMode: "IN_PERSON" as const, durationHours: 15, cpdUnits: 15, cpdUnitType: "NON_FORMAL_LEARNING" as const, cpdCompetencyArea: "Teaching Strategies", prcProfession: "PROFESSIONAL_TEACHING", fee: 1500, assessmentMethod: "ATTENDANCE", passingCriteria: "Attendance >= 80%." },
    ];
    for (const cp of cePrograms) {
      await prisma.continuingEducationProgram.upsert({
        where: { code: cp.code },
        update: {},
        create: {
          code: cp.code, title: cp.title, category: cp.category, deliveryMode: cp.deliveryMode,
          durationHours: cp.durationHours, cpdUnits: cp.cpdUnits,
          cpdUnitType: cp.cpdUnitType ?? null, cpdCompetencyArea: cp.cpdCompetencyArea ?? null,
          prcProfession: cp.prcProfession, fee: cp.fee,
          learningOutcomesJson: [{ outcome: `Complete ${cp.title}.`, assessment: cp.assessmentMethod }] as never,
          assessmentMethod: cp.assessmentMethod, passingCriteria: cp.passingCriteria,
          createdById: adminId,
        },
      });
    }
    for (const lp of [
      { program: "BS Nursing", prcExamName: "Nurse Licensure Examination", prcBoard: "Board of Nursing", licenseAbbreviation: "RN", examFrequency: "TWICE_YEARLY", typicalExamMonthsJson: [5, 11] },
      { program: "BS Civil Engineering", prcExamName: "Civil Engineering Licensure Examination", prcBoard: "Board of Civil Engineering", licenseAbbreviation: "CE", examFrequency: "TWICE_YEARLY", typicalExamMonthsJson: [5, 11] },
      { program: "BS Accountancy", prcExamName: "Certified Public Accountant Licensure Examination", prcBoard: "Board of Accountancy", licenseAbbreviation: "CPA", examFrequency: "TWICE_YEARLY", typicalExamMonthsJson: [5, 10] },
    ]) {
      const existing = await prisma.licensureProgram.findFirst({ where: { program: lp.program } });
      if (!existing) {
        await prisma.licensureProgram.create({ data: { ...lp, typicalExamMonthsJson: lp.typicalExamMonthsJson as never } });
      }
    }
    const provider = await prisma.externalCPDProvider.findFirst({ where: { name: "Philippine Nurses Association (test)" } });
    if (!provider) {
      await prisma.externalCPDProvider.create({
        data: {
          name: "Philippine Nurses Association (test)",
          description: "Seed external CPD provider for testing.",
          contactEmail: "cpd@pna.example",
          isVerified: true,
          verifiedAt: new Date(),
          verifiedById: adminId,
          prcAccreditationNumber: "CPD-TEST-2026-001",
          prcAccreditedUntil: new Date("2028-12-31T00:00:00Z"),
        },
      });
    }
    await prisma.faculty.updateMany({ where: { employeeId: "EMP-2026-001" }, data: { isEteeapAssessor: true } });
    const p14Retention: Array<[string, string, number, number, boolean]> = [
      ["ContinuingEducationStudent", "NON_CRITICAL", 5, 1825, false],
      ["CPEEnrollment", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["CPEAttendance", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["CPDCertificate", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["CPDRecord", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["CPDAccreditationRecord", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["LicensureExamAttempt", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["LicensureReviewEnrollment", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["LicensureProgram", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["LicensureReviewProgram", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["ContinuingEducationProgram", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["CPEOffering", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["ETEEAPApplication", "TRANSCRIPT_DIPLOMA", 0, 36500, true],
      ["ETEEAPAssessment", "TRANSCRIPT_DIPLOMA", 0, 36500, true],
      ["ETEEAPEquivalencyEntry", "TRANSCRIPT_DIPLOMA", 0, 36500, true],
      ["ETEEAPPanelDeliberation", "TRANSCRIPT_DIPLOMA", 0, 36500, true],
      ["ETEEAPDecision", "TRANSCRIPT_DIPLOMA", 0, 36500, true],
      ["ExternalCPDProvider", "NON_CRITICAL", 5, 1825, false],
    ];
    for (const [entityType, recordClass, minimumRetentionYears, retentionDays, permanentArchive] of p14Retention) {
      await prisma.retentionPolicy.upsert({
        where: { entityType },
        update: { recordClass, minimumRetentionYears, retentionDays, permanentArchive, enabled: true },
        create: { entityType, recordClass, minimumRetentionYears, retentionDays, permanentArchive, enabled: true },
      });
    }
  }

  // Phase 15: UA campuses/colleges/programs/scopes + backfills + retention.
  {
    const main = await prisma.institutionCampus.upsert({
      where: { code: "MAIN" },
      update: { name: "Tario Lim Memorial Campus (TLMC)", city: "Sibalom", region: "MIMAROPA", isMain: true },
      create: { code: "MAIN", name: "Tario Lim Memorial Campus (TLMC)", city: "Sibalom", region: "MIMAROPA", isMain: true },
    });
    const campusDefs = [
      { code: "HAMTIC", name: "Hamtic Campus", city: "Hamtic" },
      { code: "TIBIAO", name: "Tibiao Campus", city: "Tibiao" },
      { code: "LIBERTAD", name: "Libertad Campus", city: "Libertad" },
      { code: "CALUYA", name: "Caluya Campus", city: "Caluya" },
    ];
    const campusByCode = new Map<string, string>([["MAIN", main.id]]);
    for (const c of campusDefs) {
      const row = await prisma.institutionCampus.upsert({
        where: { code: c.code },
        update: {},
        create: { code: c.code, name: c.name, city: c.city, region: "MIMAROPA" },
        select: { id: true },
      });
      campusByCode.set(c.code, row.id);
    }
    const collegeDefs = [
      ["CAS", "College of Arts and Sciences"], ["CMG", "College of Management and Governance"],
      ["CMS", "College of Maritime Studies"], ["CIT", "College of Industrial Technology"],
      ["CCJE", "College of Criminal Justice and Education"], ["CEA", "College of Engineering and Architecture"],
      ["CCIS", "College of Computing and Information Sciences"], ["CTE", "College of Teacher Education"],
      ["GS", "Graduate Studies"],
    ] as const;
    const deptByCode = new Map<string, string>();
    for (const [code, name] of collegeDefs) {
      const row = await prisma.department.upsert({
        where: { code },
        update: {},
        create: { code, name, type: "COLLEGE", campusId: main.id },
        select: { id: true },
      });
      deptByCode.set(code, row.id);
    }
    const programMap: Array<[string, string, string[]]> = [
      ["BA Psychology", "CAS", ["MAIN"]], ["BA Communication", "CAS", ["MAIN"]], ["BA English Language Studies", "CAS", ["MAIN"]], ["BS Community Development", "CAS", ["MAIN"]],
      ["BS Accountancy", "CMG", ["MAIN"]], ["BS Management Accounting", "CMG", ["MAIN"]], ["BS Tourism Management", "CMG", ["MAIN"]], ["BS Business Administration", "CMG", ["MAIN"]], ["BS Office Administration", "CMG", ["MAIN"]], ["BS Cooperatives Management", "CMG", ["MAIN"]],
      ["BS Hospitality Management", "CMG", ["MAIN", "LIBERTAD", "CALUYA"]], ["BS Entrepreneurship", "CMG", ["MAIN", "CALUYA"]],
      ["BS Marine Engineering", "CMS", ["MAIN"]], ["BS Marine Transportation", "CMS", ["MAIN"]],
      ["BIT Automotive Technology", "CIT", ["MAIN"]], ["BIT Electronics Technology", "CIT", ["MAIN"]], ["BIT Electrical Technology", "CIT", ["MAIN", "CALUYA"]], ["BIT Food Service Technology", "CIT", ["MAIN", "CALUYA"]],
      ["BS Criminology", "CCJE", ["MAIN"]], ["BS Industrial Security Management", "CCJE", ["MAIN"]],
      ["BS Civil Engineering", "CEA", ["MAIN"]], ["BS Mechanical Engineering", "CEA", ["MAIN"]], ["BS Electrical Engineering", "CEA", ["MAIN"]], ["BS Electronics Engineering", "CEA", ["MAIN"]], ["BS Computer Engineering", "CEA", ["MAIN"]], ["BS Architecture", "CEA", ["MAIN"]],
      ["BS Computer Science", "CCIS", ["MAIN", "HAMTIC"]], ["BS Information Technology", "CCIS", ["MAIN", "LIBERTAD"]], ["BS Information System", "CCIS", ["MAIN", "TIBIAO"]], ["Bachelor of Library and Information Science", "CCIS", ["MAIN"]],
      ["Bachelor of Elementary Education", "CTE", ["MAIN"]], ["Bachelor of Secondary Education", "CTE", ["MAIN"]], ["Bachelor of Physical Education", "CTE", ["MAIN"]], ["BSEd English", "CTE", ["MAIN", "HAMTIC"]],
      ["BS Nursing", "CAS", ["MAIN"]], ["BS Agriculture", "CAS", ["HAMTIC"]], ["BS Fisheries", "CAS", ["MAIN"]],
      ["BS Information Technology", "CCIS", ["MAIN", "LIBERTAD"]],
    ];
    const programByName = new Map<string, { id: string; departmentId: string }>();
    for (const [name, deptCode, campuses] of programMap) {
      const deptId = deptByCode.get(deptCode);
      if (!deptId) continue;
      const code = name.replace(/[^A-Za-z0-9]+/g, "-").toUpperCase().slice(0, 40);
      const program = await prisma.program.upsert({
        where: { code },
        update: {},
        create: { code, name, departmentId: deptId },
        select: { id: true, departmentId: true },
      });
      programByName.set(name, program);
      for (const campusCode of campuses) {
        const campusId = campusByCode.get(campusCode);
        if (!campusId) continue;
        await prisma.programCampusOffering.upsert({
          where: { programId_campusId: { programId: program.id, campusId } },
          update: {},
          create: { programId: program.id, campusId },
        }).catch(() => undefined);
      }
    }
    // Backfills (idempotent; only nulls).
    for (const [name, program] of programByName) {
      await prisma.student.updateMany({ where: { program: name, departmentId: null }, data: { departmentId: program.departmentId } });
      await prisma.subject.updateMany({ where: { program: name, departmentId: null }, data: { departmentId: program.departmentId } });
    }
    const alias: Array<[string, string]> = [["College of Technology", "CIT"], ["College of Business and Accountancy", "CMG"], ["College of Computer Studies", "CCIS"], ["Engineering & Architecture", "CEA"], ["College of Criminal Justice Education", "CCJE"]];
    for (const [programName, deptCode] of alias) {
      const deptId = deptByCode.get(deptCode);
      if (deptId) await prisma.student.updateMany({ where: { program: programName, departmentId: null }, data: { departmentId: deptId } });
    }
    const unassignedSections = await prisma.section.findMany({ where: { departmentId: null }, select: { id: true, subject: { select: { departmentId: true } } }, take: 5000 });
    for (const s of unassignedSections) {
      if (s.subject.departmentId) await prisma.section.update({ where: { id: s.id }, data: { departmentId: s.subject.departmentId } }).catch(() => undefined);
    }
    for (const [name, program] of programByName) {
      await prisma.faculty.updateMany({ where: { department: { contains: name, mode: "insensitive" }, departmentId: null }, data: { departmentId: program.departmentId } }).catch(() => undefined);
    }
    // Test scopes.
    const scopeDefs: Array<[string, string, string, string | null, string]> = [
      ["deptreg.cea@registrar.local", "CEA", "REGISTRAR", "MAIN", "ADMIN"],
      ["deptreg.cit@registrar.local", "CIT", "REGISTRAR", "MAIN", "ADMIN"],
      ["deptadmin.ccis@registrar.local", "CCIS", "ADMIN", "MAIN", "ADMIN"],
      ["depthead.cea@registrar.local", "CEA", "HEAD", null, "ADMIN"],
      ["observer.cea@registrar.local", "CEA", "OBSERVER", "MAIN", "ADMIN"],
    ];
    for (const [email, deptCode, roleInDept, campusCode, _g] of scopeDefs) {
      const user = await prisma.user.findUnique({ where: { email }, select: { id: true } }).catch(() => null);
      const deptId = deptByCode.get(deptCode);
      if (!user || !deptId) continue;
      const scopeCampusId = campusCode ? campusByCode.get(campusCode) ?? null : null;
      const existingScope = await prisma.userDepartmentScope.findFirst({ where: { userId: user.id, departmentId: deptId, roleInDepartment: roleInDept, campusId: scopeCampusId } }).catch(() => null);
      if (!existingScope) {
        await prisma.userDepartmentScope.create({ data: { userId: user.id, departmentId: deptId, roleInDepartment: roleInDept, campusId: scopeCampusId, grantedById: adminUser.id, isDefault: true } }).catch(() => undefined);
      }
      await prisma.user.update({ where: { id: user.id }, data: { defaultDepartmentId: deptId } }).catch(() => undefined);
    }
    // RoleAssignment ledger backfill for the new seeded users.
    for (const u of await prisma.user.findMany({ select: { id: true, role: true } })) {
      const exists = await prisma.roleAssignment.findFirst({ where: { userId: u.id, role: u.role, status: "ACTIVE" } });
      if (!exists) await prisma.roleAssignment.create({ data: { userId: u.id, role: u.role, reason: "Phase 15 seed ledger", status: "ACTIVE", assignedById: adminUser.id } }).catch(() => undefined);
    }
    const p15Retention: Array<[string, string, number, number, boolean]> = [
      ["UserDepartmentScope", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["RoleAssignment", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["ReadAccessLog", "ACADEMIC_CRITICAL", 0, 36500, true],
      ["UserAccessLimit", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["AccessLimitViolation", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["ProgramCampusOffering", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["FootprintViewLog", "ACADEMIC_CRITICAL", 0, 36500, true],
      ["Department", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["Program", "ACADEMIC_CRITICAL", 10, 3650, false],
    ];
    for (const [entityType, recordClass, minimumRetentionYears, retentionDays, permanentArchive] of p15Retention) {
      await prisma.retentionPolicy.upsert({
        where: { entityType },
        update: { recordClass, minimumRetentionYears, retentionDays, permanentArchive, enabled: true },
        create: { entityType, recordClass, minimumRetentionYears, retentionDays, permanentArchive, enabled: true },
      });
    }
  }

  // Phase 16: enterprise identity defaults, zero-trust networks/policies, federation partners,
  // warehouse catalog + cubes, signature policies, compliance starter, trusted admin device.
  {
    const fs = await import("node:fs");
    const campusRows = await prisma.institutionCampus.findMany({ select: { id: true, code: true } });
    const campusByCode16 = new Map(campusRows.map((c) => [c.code, c.id]));
    const main16 = campusByCode16.get("MAIN") ?? campusRows[0]?.id;

    // Trusted networks (placeholder CIDRs — replace with real subnet ranges).
    const networkDefs: Array<[string, string, string]> = [
      ["Sibalom Main LAN", "10.160.1.0/24", "MAIN"], ["Hamtic Campus LAN", "10.160.2.0/24", "HAMTIC"],
      ["Tibiao Campus LAN", "10.160.3.0/24", "TIBIAO"], ["Libertad Campus LAN", "10.160.4.0/24", "LIBERTAD"],
      ["Caluya Campus LAN", "10.160.5.0/24", "CALUYA"],
    ];
    for (const [label, cidr, campusCode] of networkDefs) {
      const exists = await prisma.trustedNetwork.findFirst({ where: { label } }).catch(() => null);
      if (!exists) await prisma.trustedNetwork.create({ data: { label, cidr, campusId: campusByCode16.get(campusCode) ?? null, isInternal: true } }).catch(() => undefined);
    }

    // Federation partners.
    const partnerDefs: Array<{ code: string; name: string; kind: string; institutionName: string; campusCode?: string; trustLevel?: string; isActive?: boolean }> = [
      { code: "UA-MAIN", name: "UA Main (Sibalom)", kind: "INTERNAL_CAMPUS", institutionName: "University of Antique", campusCode: "MAIN", trustLevel: "INTERNAL" },
      { code: "UA-HAMTIC", name: "UA Hamtic", kind: "INTERNAL_CAMPUS", institutionName: "University of Antique", campusCode: "HAMTIC", trustLevel: "INTERNAL" },
      { code: "UA-TIBIAO", name: "UA Tibiao", kind: "INTERNAL_CAMPUS", institutionName: "University of Antique", campusCode: "TIBIAO", trustLevel: "INTERNAL" },
      { code: "UA-LIBERTAD", name: "UA Libertad", kind: "INTERNAL_CAMPUS", institutionName: "University of Antique", campusCode: "LIBERTAD", trustLevel: "INTERNAL" },
      { code: "UA-CALUYA", name: "UA Caluya", kind: "INTERNAL_CAMPUS", institutionName: "University of Antique", campusCode: "CALUYA", trustLevel: "INTERNAL" },
      { code: "DEPED", name: "DepEd (LRN verification)", kind: "DEPED", institutionName: "Department of Education", trustLevel: "STANDARD", isActive: false },
      { code: "CHED", name: "CHED", kind: "CHED", institutionName: "Commission on Higher Education", trustLevel: "HIGH", isActive: false },
      { code: "PRC", name: "PRC", kind: "PRC", institutionName: "Professional Regulation Commission", trustLevel: "STANDARD", isActive: false },
    ];
    for (const pd of partnerDefs) {
      await prisma.federationPartner.upsert({
        where: { code: pd.code },
        update: {},
        create: {
          code: pd.code, name: pd.name, kind: pd.kind as never, institutionName: pd.institutionName,
          campusId: pd.campusCode ? campusByCode16.get(pd.campusCode) ?? null : null,
          trustLevel: (pd.trustLevel ?? "EXTERNAL") as never,
          isActive: pd.isActive ?? true,
        },
      }).catch(() => undefined);
    }

    // Identity providers (inactive placeholders; UA-SSO only when env-configured).
    const idpDefs = [
      { code: "GOOGLE-WORKSPACE", name: "Google Workspace", protocol: "OIDC", kind: "INTERNAL_EXTERNAL", issuerUrl: "https://accounts.google.com" },
      { code: "MICROSOFT-ENTRA", name: "Microsoft Entra ID", protocol: "OIDC", kind: "INTERNAL_EXTERNAL", issuerUrl: "https://login.microsoftonline.com/common/v2.0" },
    ];
    for (const idp of idpDefs) {
      await prisma.identityProvider.upsert({
        where: { code: idp.code },
        update: {},
        create: {
          code: idp.code, name: idp.name, protocol: idp.protocol as never, kind: idp.kind as never,
          issuerUrl: idp.issuerUrl, scopesJson: ["openid", "email", "profile"] as never,
          attributeMappingJson: { email: "email", firstName: "given_name", lastName: "family_name", name: "name" } as never,
          isActive: false, createdById: adminUser.id,
        },
      }).catch(() => undefined);
    }
    if (process.env.SSO_ISSUER_URL) {
      await prisma.identityProvider.upsert({
        where: { code: "UA-SSO" },
        update: {},
        create: {
          code: "UA-SSO", name: "UA SSO", protocol: "OIDC", kind: "INTERNAL_EXTERNAL",
          issuerUrl: process.env.SSO_ISSUER_URL,
          attributeMappingJson: { email: "email", firstName: "given_name", lastName: "family_name" } as never,
          isActive: true, createdById: adminUser.id,
        },
      }).catch(() => undefined);
    }

    // Default conditional access policies (INACTIVE until an admin enables them).
    const policyDefs: Array<{ code: string; name: string; priority: number; roles: string[] | null; actions: string[] | null; conditionJson: Record<string, unknown>; effect: string }> = [
      { code: "REQUIRE_MFA_FOR_ADMIN", name: "Require MFA for privileged roles", priority: 10, roles: ["ADMIN", "ICT_ADMIN", "ICT_SENIOR", "REGISTRAR_DIRECTOR", "REGISTRAR"], actions: null, conditionJson: { requires: { mfa: true } }, effect: "REQUIRE_STEP_UP" },
      { code: "REQUIRE_TRUSTED_DEVICE_FOR_FINANCE", name: "Trusted device for finance actions", priority: 20, roles: ["FINANCE"], actions: ["payment.record", "financial.view"], conditionJson: { requires: { trustedDevice: true } }, effect: "REQUIRE_STEP_UP" },
      { code: "BLOCK_MEDICAL_EXTERNAL", name: "Medical reads internal-network only", priority: 15, roles: null, actions: ["medical.view"], conditionJson: { requires: { network: "internal" } }, effect: "BLOCK" },
      { code: "DENY_GRADE_OVERRIDE_OUTSIDE_HOURS", name: "No grade overrides outside 08:00-18:00 PHT", priority: 10, roles: null, actions: ["grades.override"], conditionJson: { requires: { timeOfDayRange: [8, 18] } }, effect: "BLOCK" },
      { code: "DENY_APIDOCS_UNTRUSTED", name: "API docs require trusted device", priority: 30, roles: null, actions: ["/admin/api-docs"], conditionJson: { requires: { trustedDevice: true } }, effect: "BLOCK" },
    ];
    for (const pd of policyDefs) {
      await prisma.conditionalAccessPolicy.upsert({
        where: { code: pd.code },
        update: {},
        create: {
          code: pd.code, name: pd.name, priority: pd.priority,
          appliesToRolesJson: pd.roles as never, appliesToActionsJson: pd.actions as never,
          conditionJson: pd.conditionJson as never, effect: pd.effect as never,
          isActive: false, createdById: adminUser.id,
        },
      }).catch(() => undefined);
    }

    // Signature policies (inactive until Registrar activates).
    for (const [kind, required, total] of [["DIPLOMA", 3, 5], ["TRANSCRIPT_OF_RECORDS", 2, 3]] as const) {
      const exists = await prisma.signaturePolicy.findFirst({ where: { documentKind: kind } }).catch(() => null);
      if (!exists) {
        await prisma.signaturePolicy.create({
          data: {
            documentKind: kind, requiredSigners: required, totalSignerSlots: total,
            eligibleSignerRolesJson: ["REGISTRAR", "REGISTRAR_DIRECTOR", "ADMIN"] as never,
            requireDistinctDepartments: true, isActive: false, createdById: adminUser.id,
          },
        }).catch(() => undefined);
      }
    }

    // Warehouse catalog from Phase 11 views + lineage parsed from SQL.
    const domainDefs: Array<[string, string, string, boolean, boolean]> = [
      ["STUDENT", "Student domain", "PII", true, false],
      ["ACADEMIC", "Academic domain", "CONFIDENTIAL", false, false],
      ["FINANCE", "Finance domain", "RESTRICTED", true, false],
      ["HR", "HR domain", "CONFIDENTIAL", true, false],
      ["ADMISSIONS", "Admissions domain", "PII", true, false],
      ["HEALTH", "Health domain", "PHI", true, true],
    ];
    const domainByCode = new Map<string, string>();
    for (const [code, name, classification, pii, phi] of domainDefs) {
      void pii; void phi;
      const row = await prisma.dataDomain.upsert({
        where: { code },
        update: {},
        create: { code, name, ownerUserId: adminUser.id, classification: classification as never, defaultRetentionYears: 10 },
        select: { id: true },
      }).catch(() => null);
      if (row) domainByCode.set(code, row.id);
    }
    const viewDomains: Record<string, string> = {
      vw_student_cohort: "STUDENT", vw_retention_cohort: "STUDENT",
      vw_enrollment_term_summary: "ACADEMIC", vw_grade_distribution: "ACADEMIC",
      vw_obe_attainment_cohort: "ACADEMIC", vw_accreditation_progress: "ACADEMIC",
      vw_finance_collections: "FINANCE", vw_faculty_workload: "HR", vw_admissions_funnel: "ADMISSIONS",
    };
    const viewClass: Record<string, string> = {
      vw_student_cohort: "PII", vw_retention_cohort: "PII", vw_admissions_funnel: "PII",
      vw_finance_collections: "RESTRICTED",
    };
    let viewsSql = "";
    try { viewsSql = fs.readFileSync("prisma/warehouse/manual/warehouse-views.sql", "utf8"); } catch { viewsSql = ""; }
    const datasetByCode = new Map<string, string>();
    for (const [code, domainCode] of Object.entries(viewDomains)) {
      const domainId = domainByCode.get(domainCode);
      if (!domainId) continue;
      const ds = await prisma.dataDataset.upsert({
        where: { code },
        update: {},
        create: {
          domainId, code, kind: "MATERIALIZED_VIEW", classification: (viewClass[code] ?? "CONFIDENTIAL") as never,
          pii: (viewClass[code] ?? "") === "PII", refreshCadence: "daily", ownerUserId: adminUser.id,
        },
        select: { id: true },
      }).catch(() => null);
      if (ds) datasetByCode.set(code, ds.id);
    }
    // Lineage: parse FROM/JOIN quoted tables per view block.
    const blocks = viewsSql.split(/CREATE MATERIALIZED VIEW\s+/).slice(1);
    for (const block of blocks) {
      const viewName = /^([a-z_]+)/.exec(block)?.[1];
      if (!viewName || !datasetByCode.has(viewName)) continue;
      const tables = [...block.matchAll(/(?:FROM|JOIN)\s+"([A-Za-z]+)"/g)].map((m) => m[1]!);
      for (const table of [...new Set(tables)]) {
        const srcCode = `raw_${table.toLowerCase()}`;
        const domainId = domainByCode.get("ACADEMIC");
        if (!domainId) continue;
        const src = await prisma.dataDataset.upsert({
          where: { code: srcCode },
          update: {},
          create: { domainId, code: srcCode, kind: "RAW_TABLE", classification: "CONFIDENTIAL", refreshCadence: "static", ownerUserId: adminUser.id },
          select: { id: true },
        }).catch(() => null);
        if (src) {
          await prisma.datasetLineage.upsert({
            where: { sourceDatasetId_targetDatasetId: { sourceDatasetId: src.id, targetDatasetId: datasetByCode.get(viewName)! } },
            update: {},
            create: { sourceDatasetId: src.id, targetDatasetId: datasetByCode.get(viewName)!, transformation: `SQL in prisma/warehouse/manual/warehouse-views.sql (${viewName})` },
          }).catch(() => undefined);
        }
      }
    }
    const cubeDefsSeed: Array<[string, string, string, Array<[string, string]>, Array<[string, string, string]>]> = [
      ["enrollment_cube", "Enrollment Cube", "vw_enrollment_term_summary", [["term", "term_code"], ["academicYear", "academic_year"], ["semester", "semester"], ["program", "program"], ["yearLevel", "subject_year_level"]], [["enrolledCount", "SUM", "enrolled_count"], ["averageUnits", "AVG", "average_units"], ["newEntrants", "SUM", "new_entrants"], ["dropouts", "SUM", "dropouts"]]],
      ["finance_cube", "Finance Cube", "vw_finance_collections", [["term", "term_code"], ["academicYear", "academic_year"], ["program", "program"]], [["assessedTotal", "SUM", "assessed"], ["collectedTotal", "SUM", "collected"], ["outstanding", "SUM", "outstanding"], ["collectionRate", "AVG", "collection_rate"]]],
      ["obe_cube", "OBE Attainment Cube", "vw_obe_attainment_cohort", [["program", "program"], ["academicYear", "academic_year"], ["programOutcome", "outcome_code"]], [["belowThresholdCount", "SUM", "students_below_threshold"], ["attainmentAvg", "AVG", "average_score_ratio"]]],
      ["academic_cube", "Academic Grades Cube", "vw_grade_distribution", [["term", "term_code"], ["academicYear", "academic_year"], ["program", "program"], ["subject", "subject_code"]], [["passRate", "AVG", "pass_rate"], ["averageGrade", "AVG", "average_grade"], ["gradedCount", "SUM", "graded_count"]]],
    ];
    for (const [code, name, fact, dims, measures] of cubeDefsSeed) {
      await prisma.olapCube.upsert({
        where: { code },
        update: {},
        create: {
          code, name, factDatasetCode: fact,
          dimensionsJson: dims.map(([n, f]) => ({ name: n, keyField: f })) as never,
          measuresJson: measures.map(([n, a, f]) => ({ name: n, aggregation: a, field: f })) as never,
          classification: "CONFIDENTIAL", refreshCadence: "daily",
        },
      }).catch(() => undefined);
    }

    // Compliance starter controls (subset; officers extend in /compliance).
    const controlDefs: Array<[string, string, string, string]> = [
      ["ISO27001:2022", "A.5.15", "Access control", "Organizational"],
      ["ISO27001:2022", "A.5.17", "Authentication information", "Organizational"],
      ["ISO27001:2022", "A.8.2", "Privileged access rights", "Technological"],
      ["ISO27001:2022", "A.8.3", "Information access restriction", "Technological"],
      ["ISO27001:2022", "A.8.5", "Secure authentication", "Technological"],
      ["ISO27001:2022", "A.8.9", "Configuration management", "Technological"],
      ["ISO27001:2022", "A.8.13", "Information backup", "Technological"],
      ["ISO27001:2022", "A.8.15", "Logging", "Technological"],
      ["ISO27001:2022", "A.8.32", "Change management", "Technological"],
      ["ISO27001:2022", "A.8.34", "Protection of information systems during audit testing", "Technological"],
      ["SOC2:2017", "CC6.1", "Logical access security", "Common Criteria"],
      ["SOC2:2017", "CC6.6", "Boundary protection", "Common Criteria"],
      ["SOC2:2017", "CC7.2", "System monitoring", "Common Criteria"],
      ["SOC2:2017", "CC7.3", "Change detection", "Common Criteria"],
      ["SOC2:2017", "CC8.1", "Change management", "Common Criteria"],
    ];
    for (const [frameworkCode, controlId, title, category] of controlDefs) {
      await prisma.complianceControl.upsert({
        where: { frameworkCode_controlId: { frameworkCode, controlId } },
        update: {},
        create: { frameworkCode, controlId, title, description: `${title} — ${frameworkCode} control ${controlId}.`, category, implementationStatus: "NOT_STARTED" },
      }).catch(() => undefined);
    }
    const evidenceLinks: Array<[string, string, string, string]> = [
      ["A.8.15", "AuditLog + ReadAccessLog + SIEM forwarding", "AuditLog", "lib/audit/writeAudit + lib/siem/forwarder"],
      ["CC6.1", "Conditional access + MFA + device trust", "ConditionalAccessPolicy", "lib/security/conditional-access"],
      ["A.5.15", "Access control policy enforcement", "RoleAssignment", "lib/governance/accounts"],
    ];
    for (const [controlId, desc, artifactType, artifactRef] of evidenceLinks) {
      const ctrl = await prisma.complianceControl.findFirst({ where: { controlId }, select: { id: true } }).catch(() => null);
      if (ctrl) await prisma.systemEvidenceLink.upsert({
        where: { controlId_artifactRef: { controlId: ctrl.id, artifactRef } },
        update: {},
        create: { controlId: ctrl.id, artifactType, artifactRef, description: desc },
      }).catch(() => undefined);
    }

    // Trusted device for the seeded admin (first sign-in convenience in dev).
    const deviceExists = await prisma.deviceRegistration.findFirst({ where: { userId: adminUser.id, deviceFingerprint: "seed-admin-device" } }).catch(() => null);
    if (!deviceExists) {
      await prisma.deviceRegistration.create({
        data: { userId: adminUser.id, deviceFingerprint: "seed-admin-device", deviceName: "Seed admin device", isTrusted: true, trustedAt: new Date(), trustedById: adminUser.id },
      }).catch(() => undefined);
    }

    const p16Retention = ["IdentityProvider", "UserIdentityLink", "ScimConfiguration", "ScimSyncLog", "DeviceRegistration", "ConditionalAccessPolicy", "StepUpChallenge", "TrustedNetwork", "FederationPartner", "TransferAgreement", "DataDomain", "DataDataset", "DatasetLineage", "OlapCube", "SiemConfiguration", "SiemForwardQueue", "SignaturePolicy", "MultiSignatureRequest", "MultiSignatureContribution", "HardwareDevice", "HardwareJob", "ComplianceControl", "ComplianceAssessment", "IncidentResponseRecord", "DataAccessRequest", "SystemEvidenceLink", "ChedSubmission", "ChedSubmissionLog"];
    for (const entityType of p16Retention) {
      await prisma.retentionPolicy.upsert({
        where: { entityType },
        update: { recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: false, enabled: true },
        create: { entityType, recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 10, retentionDays: 3650, permanentArchive: false, enabled: true },
      }).catch(() => undefined);
    }
    for (const entityType of ["ExportAudit", "FederationTransaction"]) {
      await prisma.retentionPolicy.upsert({
        where: { entityType },
        update: { recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 0, retentionDays: 36500, permanentArchive: true, enabled: true },
        create: { entityType, recordClass: "ACADEMIC_CRITICAL", minimumRetentionYears: 0, retentionDays: 36500, permanentArchive: true, enabled: true },
      }).catch(() => undefined);
    }
  }

  // Phase 17: funding agencies, research centers, knowledge starters, warehouse datasets/cubes, retention.
  {
    const agencies: Array<[string, string, string]> = [
      ["DOST-PCIEERD", "DOST Philippine Council for Industry, Energy and Emerging Technology R&D", "GOVERNMENT_EXTERNAL"],
      ["DOST-PCAARRD", "DOST Philippine Council for Agriculture, Aquatic and Natural Resources R&D", "GOVERNMENT_EXTERNAL"],
      ["DOST-PCHRD", "DOST Philippine Council for Health Research and Development", "GOVERNMENT_EXTERNAL"],
      ["DOST-NRCP", "DOST National Research Council of the Philippines", "GOVERNMENT_EXTERNAL"],
      ["CHED-GIA", "CHED Grants-in-Aid", "GOVERNMENT_EXTERNAL"],
      ["CHED-K12", "CHED K to 12 Transition Program", "GOVERNMENT_EXTERNAL"],
      ["DA-BAR", "Department of Agriculture Bureau of Agricultural Research", "GOVERNMENT_EXTERNAL"],
      ["DA-BFAR", "DA Bureau of Fisheries and Aquatic Resources", "GOVERNMENT_EXTERNAL"],
      ["DENR", "Department of Environment and Natural Resources", "GOVERNMENT_EXTERNAL"],
      ["DICT", "Department of Information and Communications Technology", "GOVERNMENT_EXTERNAL"],
      ["NEDA", "National Economic and Development Authority", "GOVERNMENT_EXTERNAL"],
      ["UA-INTERNAL", "University Internal Research Fund", "UNIVERSITY_INTERNAL"],
      ["USAID", "USAID Philippines", "INTERNATIONAL"],
      ["Fulbright", "Fulbright Philippines", "INTERNATIONAL"],
      ["AUSAID", "Australian Aid (DFAT)", "INTERNATIONAL"],
    ];
    for (const [code, name, type] of agencies) {
      await prisma.fundingAgency.upsert({
        where: { code },
        update: {},
        create: { code, name, type: type as never },
      }).catch(() => undefined);
    }
    // Centers (minimal; research director fills the rest).
    const ccisDept = await prisma.department.findFirst({ where: { code: "CCIS" }, select: { id: true } }).catch(() => null);
    const centerDefs: Array<[string, string, string]> = [
      ["RIC-MAIN", "Research and Innovation Center", "INSTITUTIONAL_CENTER"],
      ["RIC-CULTURE", "Research Center for Culture and Arts", "RESEARCH_INSTITUTE"],
      ["RIC-IK", "Research Center for Indigenous Knowledge", "RESEARCH_INSTITUTE"],
      ["ICT-HUB", "ICT Innovation Hub", "INNOVATION_HUB"],
    ];
    for (const [code, name, type] of centerDefs) {
      await prisma.researchCenter.upsert({
        where: { code },
        update: {},
        create: {
          code, name, type: type as never,
          departmentId: code === "ICT-HUB" ? ccisDept?.id ?? null : null,
          campusId: mainCampus.id, focusAreasJson: [] as never,
        },
      }).catch(() => undefined);
    }
    // Faculty flags: EMP-2026-001 research faculty + IRB member; chair faculty as IRB chair.
    await prisma.faculty.updateMany({ where: { employeeId: "EMP-2026-001" }, data: { isResearchFaculty: true, isIRBMember: true } });
    const chairFaculty = await prisma.faculty.findFirst({ where: { employeeId: { not: "EMP-2026-001" } }, select: { id: true } }).catch(() => null);
    if (chairFaculty) {
      await prisma.faculty.update({ where: { id: chairFaculty.id }, data: { isIRBChair: true, isIRBMember: true, isResearchFaculty: true } }).catch(() => undefined);
    }
    // Knowledge starter drafts.
    const kmUser = await prisma.user.findUnique({ where: { email: "kmanager@registrar.local" }, select: { id: true } }).catch(() => null);
    if (kmUser) {
      const starters: Array<[string, string, string]> = [
        ["How to apply for a DOST grant", "GUIDELINE", "DRAFT: outline the DOST PCIEERD/PCAARRD/PCHRD call-for-proposals cycle, concept note, full proposal, and accounting requirements."],
        ["How to submit an IRB application", "PROCEDURE", "DRAFT: protocol documents, consent forms, risk classification, and review types (exempt/expedited/full board)."],
        ["How to disclose an invention", "PROCEDURE", "DRAFT: IP disclosure form, inventor shares (RA 9500 60/40 default), prior-art search, and TTC review."],
        ["How to submit a publication to the repository", "GUIDELINE", "DRAFT: metadata requirements, licenses (SPDX), DOI minting via DataCite, embargo handling."],
      ];
      for (const [title, category, content] of starters) {
        const existing = await prisma.knowledgeArticle.findFirst({ where: { title } }).catch(() => null);
        if (!existing) {
          await prisma.knowledgeArticle.create({
            data: {
              code: `KB-SEED-${title.length}-${Math.abs(title.split("").reduce((a, c) => a + c.charCodeAt(0), 0)) % 100000}`,
              title, content, category: category as never, tagsJson: ["seed", "draft"] as never,
              authorId: kmUser.id, visibility: "INSTITUTION", status: "DRAFT",
            },
          }).catch(() => undefined);
        }
      }
    }
    // Warehouse datasets + cubes for Phase 17 views.
    const acadDomain = await prisma.dataDomain.findFirst({ where: { code: "ACADEMIC" }, select: { id: true } }).catch(() => null);
    if (acadDomain) {
      for (const [code, kind] of [["vw_research_outputs_by_year", "MATERIALIZED_VIEW"], ["vw_extension_beneficiaries_by_program", "MATERIALIZED_VIEW"]] as const) {
        await prisma.dataDataset.upsert({
          where: { code },
          update: {},
          create: { domainId: acadDomain.id, code, kind: kind as never, classification: "CONFIDENTIAL", refreshCadence: "daily", ownerUserId: adminUser.id },
        }).catch(() => undefined);
      }
    }
    const cube17: Array<[string, string, string, Array<[string, string]>, Array<[string, string, string]>]> = [
      ["research_cube", "Research Outputs Cube", "vw_research_outputs_by_year", [["year", "year"], ["department", "department_id"], ["projectType", "project_type"], ["outputType", "output_type"]], [["outputCount", "SUM", "output_count"], ["publicationCount", "SUM", "publication_count"], ["ipDisclosureCount", "SUM", "ip_disclosure_count"]]],
      ["extension_cube", "Extension Beneficiaries Cube", "vw_extension_beneficiaries_by_program", [["program", "program_name"], ["thematicArea", "thematic_area"], ["province", "province"], ["year", "year"]], [["beneficiaryCount", "SUM", "beneficiary_count"], ["activityCount", "SUM", "activity_count"], ["targetBeneficiaries", "SUM", "target_beneficiaries"], ["actualBeneficiaries", "SUM", "actual_beneficiaries"]]],
    ];
    for (const [code, name, fact, dims, measures] of cube17) {
      await prisma.olapCube.upsert({
        where: { code },
        update: {},
        create: {
          code, name, factDatasetCode: fact,
          dimensionsJson: dims.map(([n, f]) => ({ name: n, keyField: f })) as never,
          measuresJson: measures.map(([n, a, f]) => ({ name: n, aggregation: a, field: f })) as never,
          classification: "CONFIDENTIAL", refreshCadence: "daily",
        },
      }).catch(() => undefined);
    }
    const p17Retention: Array<[string, string, number, number, boolean]> = [
      ["ResearchGrant", "ACADEMIC_CRITICAL", 10, 3650, false], ["GrantDisbursement", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["GrantUtilization", "ACADEMIC_CRITICAL", 10, 3650, false], ["GrantReport", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["ResearchProject", "ACADEMIC_CRITICAL", 10, 3650, false], ["ResearchOutput", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["IPDisclosure", "ACADEMIC_CRITICAL", 10, 3650, false], ["IPApplication", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["IPCommercialization", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["ExtensionProgram", "ACADEMIC_CRITICAL", 10, 3650, false], ["ExtensionActivity", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["ExtensionBeneficiaryAttendance", "ACADEMIC_CRITICAL", 10, 3650, false], ["ExtensionImpactAssessment", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["FacultyDevelopmentGrant", "ACADEMIC_CRITICAL", 10, 3650, false], ["PublicationIncentive", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["KnowledgeArticle", "ACADEMIC_CRITICAL", 10, 3650, false], ["PolicyDocument", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["DocumentControlRecord", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["EthicsAmendment", "ACADEMIC_CRITICAL", 15, 5475, false], ["EthicsContinuingReview", "ACADEMIC_CRITICAL", 15, 5475, false],
      ["EthicsAdverseEvent", "ACADEMIC_CRITICAL", 15, 5475, false],
      ["EthicsReviewApplication", "TRANSCRIPT_DIPLOMA", 15, 5475, true],
      ["RepositoryItem", "TRANSCRIPT_DIPLOMA", 0, 36500, true], ["RepositoryFile", "TRANSCRIPT_DIPLOMA", 0, 36500, true],
      ["ExtensionBeneficiary", "NON_CRITICAL", 5, 1825, false],
      ["ResearchCenter", "ACADEMIC_CRITICAL", 10, 3650, false], ["FacultyResearchProfile", "ACADEMIC_CRITICAL", 10, 3650, false],
      ["FundingAgency", "ACADEMIC_CRITICAL", 10, 3650, false],
    ];
    for (const [entityType, recordClass, minimumRetentionYears, retentionDays, permanentArchive] of p17Retention) {
      await prisma.retentionPolicy.upsert({
        where: { entityType },
        update: { recordClass, minimumRetentionYears, retentionDays, permanentArchive, enabled: true },
        create: { entityType, recordClass, minimumRetentionYears, retentionDays, permanentArchive, enabled: true },
      }).catch(() => undefined);
    }
  }

  console.log("\nSeed complete. Local test credentials (override via SEED_*_PASSWORD):");
  for (const u of printed) console.log(`  ${u.role.padEnd(9)} ${u.email}  /  ${u.password}`);
  console.log(`\nSample student for privacy/SIS tests: id=${student.id} studentId=${student.studentId} lrn=${student.lrn}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
