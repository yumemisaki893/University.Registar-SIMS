import { z } from "zod";

export const GENDERS = ["MALE", "FEMALE", "OTHER"] as const;
export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
export const STUDENT_STATUSES = ["ACTIVE", "INACTIVE", "GRADUATED"] as const;
export const RETENTION_CLASSES = ["ACADEMIC_CRITICAL", "TRANSCRIPT_DIPLOMA", "NON_CRITICAL"] as const;

const lrnSchema = z.string().regex(/^\d{12}$/, "LRN must be exactly 12 digits.");

export const studentCreateSchema = z.object({
  lrn: lrnSchema,
  firstName: z.string().trim().min(1),
  middleName: z.string().trim().optional(),
  lastName: z.string().trim().min(1),
  suffix: z.string().trim().optional(),
  email: z.email(),
  phone: z.string().trim().optional(),
  address: z.string().trim().optional(),
  dateOfBirth: z.coerce.date().refine((d) => d.getTime() < Date.now(), { message: "Date of birth must be in the past." }),
  gender: z.enum(GENDERS),
  program: z.string().trim().min(1, "Program is required."),
  curriculumVersion: z.string().trim().min(1, "Curriculum version is required."),
  yearLevel: z.coerce.number().int().min(1).max(6),
  status: z.enum(STUDENT_STATUSES).optional(),
  retentionClass: z.enum(RETENTION_CLASSES).optional(),
});

/**
 * Partial update. `studentId`/`lrn` are accepted only so the action can detect
 * attempted changes and reject them (immutable — use the identifier-correction flow).
 */
export const studentUpdateSchema = studentCreateSchema.partial().extend({
  studentId: z.string().optional(),
  lrn: lrnSchema.optional(),
});

export const correctIdentifierSchema = z.object({
  studentId: z.string().trim().min(1).optional(),
  lrn: lrnSchema.optional(),
  reason: z.string().trim().min(8, "A reason of at least 8 characters is required."),
}).refine((v) => v.studentId !== undefined || v.lrn !== undefined, {
  message: "Provide a new studentId and/or lrn.",
});

export const studentSearchSchema = z.object({
  q: z.string().trim().default(""),
  program: z.string().trim().optional(),
  yearLevel: z.coerce.number().int().min(1).max(6).optional(),
  status: z.enum(STUDENT_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().refine((v) => [10, 25, 50].includes(v), {
    message: "pageSize must be 10, 25, or 50.",
  }).default(10),
});

/** Subset of fields a data subject may ask to rectify. */
export const studentRectifySchema = studentCreateSchema
  .pick({
    firstName: true,
    middleName: true,
    lastName: true,
    suffix: true,
    email: true,
    phone: true,
    address: true,
    dateOfBirth: true,
    gender: true,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "No changes supplied." });

export type StudentCreateInput = z.infer<typeof studentCreateSchema>;
export type StudentUpdateInput = z.infer<typeof studentUpdateSchema>;
export type StudentSearchInput = z.infer<typeof studentSearchSchema>;
export type StudentRectifyInput = z.infer<typeof studentRectifySchema>;
export type CorrectIdentifierInput = z.infer<typeof correctIdentifierSchema>;
