/**
 * Phase 15 capability matrix (spec §2). ICT_ADMIN is technical, not academic:
 * it manages accounts/roles/colleges/programs but CANNOT approve grades, read
 * medical records, sign documents, or issue credentials. Server Actions check
 * capabilities via assertCapability in addition to requireRole.
 */
export const CAPABILITIES = {
  userCreate: "user.create",
  userDeactivate: "user.deactivate",
  roleAssign: "role.assign",
  roleApprove: "role.approve",
  scopeAssign: "scope.assign",
  departmentCreate: "department.create",
  programCreate: "program.create",
  programCampusMap: "program.campus.map",
  collegeHeadAssign: "college.head.assign",
  passwordReset: "password.reset",
  systemConfig: "system.config",
  auditView: "audit.view",
  readLogView: "readlog.view",
  footprintRegistrar: "footprint.registrar",
  footprintInstructor: "footprint.instructor",
  footprintIct: "footprint.ict",
  subjectEdit: "subject.edit",
  gradeApprove: "grade.approve",
  gradeOverride: "grade.override",
  credentialIssue: "credential.issue",
  medicalRead: "medical.read",
  documentSign: "document.sign",
} as const;
export type Capability = (typeof CAPABILITIES)[keyof typeof CAPABILITIES];

/** Global (unscoped) capability holders by role. Scoped roles pass only inside scope (asserted separately). */
const GLOBAL_MATRIX: Record<string, Capability[]> = {
  ICT_ADMIN: [
    CAPABILITIES.userCreate, CAPABILITIES.userDeactivate, CAPABILITIES.roleAssign, CAPABILITIES.scopeAssign,
    CAPABILITIES.departmentCreate, CAPABILITIES.programCreate, CAPABILITIES.programCampusMap,
    CAPABILITIES.passwordReset, CAPABILITIES.systemConfig, CAPABILITIES.auditView, CAPABILITIES.readLogView,
    CAPABILITIES.footprintRegistrar, CAPABILITIES.footprintInstructor, CAPABILITIES.footprintIct,
  ],
  ICT_SENIOR: [
    CAPABILITIES.auditView, CAPABILITIES.readLogView,
    CAPABILITIES.footprintRegistrar, CAPABILITIES.footprintInstructor, CAPABILITIES.footprintIct,
  ],
  ADMIN: [
    CAPABILITIES.userCreate, CAPABILITIES.userDeactivate, CAPABILITIES.roleAssign, CAPABILITIES.roleApprove, CAPABILITIES.scopeAssign,
    CAPABILITIES.departmentCreate, CAPABILITIES.programCreate, CAPABILITIES.programCampusMap, CAPABILITIES.collegeHeadAssign,
    CAPABILITIES.passwordReset, CAPABILITIES.systemConfig, CAPABILITIES.auditView, CAPABILITIES.readLogView,
    CAPABILITIES.footprintRegistrar, CAPABILITIES.footprintInstructor, CAPABILITIES.footprintIct,
    CAPABILITIES.subjectEdit, CAPABILITIES.gradeApprove, CAPABILITIES.gradeOverride, CAPABILITIES.credentialIssue,
    CAPABILITIES.medicalRead, CAPABILITIES.documentSign,
  ],
  SENIOR_ADMIN: [
    CAPABILITIES.userCreate, CAPABILITIES.userDeactivate, CAPABILITIES.roleAssign, CAPABILITIES.roleApprove, CAPABILITIES.scopeAssign,
    CAPABILITIES.departmentCreate, CAPABILITIES.programCreate, CAPABILITIES.programCampusMap, CAPABILITIES.collegeHeadAssign,
    CAPABILITIES.passwordReset, CAPABILITIES.systemConfig, CAPABILITIES.auditView, CAPABILITIES.readLogView,
    CAPABILITIES.footprintRegistrar, CAPABILITIES.footprintInstructor, CAPABILITIES.footprintIct,
    CAPABILITIES.subjectEdit, CAPABILITIES.gradeApprove, CAPABILITIES.gradeOverride, CAPABILITIES.credentialIssue,
    CAPABILITIES.medicalRead, CAPABILITIES.documentSign,
  ],
  REGISTRAR_DIRECTOR: [
    CAPABILITIES.auditView, CAPABILITIES.footprintRegistrar, CAPABILITIES.footprintInstructor,
    CAPABILITIES.subjectEdit, CAPABILITIES.gradeApprove, CAPABILITIES.credentialIssue,
    CAPABILITIES.medicalRead, CAPABILITIES.documentSign,
  ],
  REGISTRAR: [
    CAPABILITIES.auditView, CAPABILITIES.subjectEdit, CAPABILITIES.gradeApprove, CAPABILITIES.credentialIssue, CAPABILITIES.documentSign,
  ],
  // Scoped roles: capability exists but callers must also assertDepartmentAccess/assertCampusAccess.
  DEPARTMENT_ADMIN: [CAPABILITIES.auditView, CAPABILITIES.programCreate, CAPABILITIES.programCampusMap, CAPABILITIES.subjectEdit, CAPABILITIES.footprintInstructor],
  DEPARTMENT_REGISTRAR: [CAPABILITIES.auditView, CAPABILITIES.gradeApprove, CAPABILITIES.credentialIssue],
  DEPARTMENT_HEAD: [CAPABILITIES.auditView, CAPABILITIES.footprintInstructor],
  OBSERVER: [CAPABILITIES.auditView],
  FACULTY: [],
  STUDENT: [],
};

export function can(role: string, capability: Capability): boolean {
  return (GLOBAL_MATRIX[role] ?? []).includes(capability);
}

/** Roles that are global for department access (see assertDepartmentAccess). */
export const GLOBAL_DEPARTMENT_ROLES = ["ADMIN", "SENIOR_ADMIN", "REGISTRAR", "REGISTRAR_DIRECTOR"] as const;
/** Roles that are global for campus access via the Phase 9/12 campus scope. */
export const GLOBAL_CAMPUS_ROLES = ["ADMIN", "SENIOR_ADMIN", "REGISTRAR", "REGISTRAR_DIRECTOR", "ICT_ADMIN", "ICT_SENIOR"] as const;

/** Roles only an existing ADMIN or SENIOR_ADMIN may grant (SoD rule 2). */
export const ADMIN_ONLY_GRANT_ROLES = ["ADMIN", "SENIOR_ADMIN", "REGISTRAR_DIRECTOR", "ICT_SENIOR"] as const;
/** Roles ICT_ADMIN may grant only via PENDING_APPROVAL (dual-approval flow). */
export const ICT_ADMIN_APPROVAL_ROLES = ["DEPARTMENT_REGISTRAR", "DEPARTMENT_ADMIN", "DEPARTMENT_HEAD"] as const;
/** Roles ICT_ADMIN may grant directly (ACTIVE). */
export const ICT_ADMIN_DIRECT_GRANT_ROLES = ["OBSERVER", "FACULTY", "STUDENT", "EXAMINER"] as const;

export function isIctAdmin(actorRole: string): boolean { return actorRole === "ICT_ADMIN"; }
