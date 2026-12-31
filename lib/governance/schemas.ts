import { z } from "zod";
import { optionalUsernameSchema } from "@/lib/auth/username";

export const ALL_ROLES = [
  "ADMIN", "SENIOR_ADMIN", "REGISTRAR", "STUDENT", "FACULTY", "DEAN", "FINANCE", "LIBRARY", "PARENT", "COUNSELOR",
  "DISCIPLINE_OFFICER", "APPLICANT", "ADMISSIONS_OFFICER", "ADMISSIONS_EVALUATOR", "QUALITY_ASSURANCE_OFFICER",
  "INSTITUTIONAL_RESEARCHER", "PROGRAM_CHAIR", "LIBRARIAN", "HEALTH_OFFICER", "DORM_MANAGER", "CAREER_COUNSELOR",
  "STUDENT_AFFAIRS_COORDINATOR", "ATHLETICS_COORDINATOR", "OJT_COORDINATOR", "GRADUATE_STUDIES_DIRECTOR",
  "THESIS_ADVISOR", "ALUMNI_RELATIONS_OFFICER", "EMPLOYER_PARTNER", "LMS_INTEGRATION_ADMIN", "CE_ADMINISTRATOR",
  "PRC_LIAISON", "BOARD_REVIEW_COORDINATOR", "ICT_ADMIN", "ICT_SENIOR", "REGISTRAR_DIRECTOR",
  "DEPARTMENT_REGISTRAR", "DEPARTMENT_ADMIN", "DEPARTMENT_HEAD", "OBSERVER",
] as const;

export const createUserSchema = z.object({
  email: z.email(),
  username: optionalUsernameSchema,
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  role: z.enum(ALL_ROLES),
  departmentIds: z.array(z.string()).optional(),
  campusId: z.string().optional(),
  reason: z.string().trim().min(5, "A reason (min 5 chars) is required for account creation."),
  sendSetupLink: z.boolean().default(true),
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const assignRoleSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(ALL_ROLES),
  departmentId: z.string().optional(),
  reason: z.string().trim().min(5, "A reason (min 5 chars) is required."),
  requiresApproval: z.boolean().optional(),
});

export const assignScopeSchema = z.object({
  userId: z.string().min(1),
  departmentId: z.string().min(1),
  roleInDepartment: z.enum(["REGISTRAR", "ADMIN", "FACULTY", "HEAD", "OBSERVER", "ICT_SUPPORT"]),
  campusId: z.string().optional(),
  reason: z.string().trim().min(5),
  expiresAt: z.coerce.date().optional(),
});

export const collegeCreateSchema = z.object({
  code: z.string().trim().min(2).max(20),
  name: z.string().trim().min(1),
  shortName: z.string().trim().optional(),
  campusId: z.string().min(1),
  contactEmail: z.email().optional(),
  contactPhone: z.string().trim().optional(),
  officeLocation: z.string().trim().optional(),
  headId: z.string().optional(),
  reason: z.string().trim().min(5),
});
export type CollegeCreateInput = z.infer<typeof collegeCreateSchema>;

export const subDepartmentCreateSchema = collegeCreateSchema.extend({
  parentCollegeId: z.string().min(1),
});

export const programCreateSchema = z.object({
  code: z.string().trim().min(2),
  name: z.string().trim().min(1),
  departmentId: z.string().min(1),
  degreeType: z.string().trim().optional(),
});
