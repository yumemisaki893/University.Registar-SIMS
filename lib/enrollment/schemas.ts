import { z } from "zod";

export const SEMESTERS = ["FIRST", "SECOND", "SUMMER"] as const;
export const TERM_OFFERED = ["FIRST", "SECOND", "SUMMER", "BOTH"] as const;
export const DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const;

const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;

export const scheduleSlotSchema = z.object({
  day: z.enum(DAYS),
  start: z.string().regex(timeRe, "Use HH:MM (24h)."),
  end: z.string().regex(timeRe, "Use HH:MM (24h)."),
}).refine((s) => s.end > s.start, { message: "End must be after start." });

export const scheduleSchema = z.array(scheduleSlotSchema).min(1, "At least one schedule slot is required.");

const termBase = z.object({
  code: z.string().trim().min(1),
  label: z.string().trim().min(1),
  academicYear: z.string().trim().min(1),
  semester: z.enum(SEMESTERS),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
});

export const termSchema = termBase.refine((t) => t.endDate >= t.startDate, { message: "endDate must be >= startDate.", path: ["endDate"] });

export const termUpdateSchema = termBase.partial();

export const subjectCreateSchema = z.object({
  code: z.string().trim().min(1),
  title: z.string().trim().min(1),
  description: z.string().trim().optional(),
  units: z.coerce.number().int().min(1).max(12),
  lectureHours: z.coerce.number().int().min(0).default(0),
  labHours: z.coerce.number().int().min(0).default(0),
  program: z.string().trim().min(1),
  curriculumVersion: z.string().trim().min(1),
  yearLevel: z.coerce.number().int().min(1).max(6),
  termOffered: z.enum(TERM_OFFERED).default("BOTH"),
});

export const subjectUpdateSchema = subjectCreateSchema.partial();

export const sectionCreateSchema = z.object({
  subjectId: z.string().min(1),
  termId: z.string().min(1),
  sectionCode: z.string().trim().min(1),
  instructor: z.string().trim().optional(),
  room: z.string().trim().optional(),
  scheduleJson: scheduleSchema,
  capacity: z.coerce.number().int().min(1),
});

export const sectionUpdateSchema = sectionCreateSchema.partial().extend({
  scheduleJson: scheduleSchema.optional(),
});

export const prerequisiteItemSchema = z.object({
  prereqSubjectId: z.string().min(1),
  minGrade: z.string().trim().optional().nullable().transform((v) => v ?? undefined),
  isCorequisite: z.boolean().default(false),
});

export const prerequisitesSchema = z.object({
  subjectId: z.string().min(1),
  prereqs: z.array(prerequisiteItemSchema).max(20).default([]),
});

export const outcomeMappingSchema = z.object({
  courseOutcome: z.string().trim().min(1),
  programOutcomes: z.array(z.string().trim().min(1)).min(1),
});

export const outcomeMappingsInputSchema = z.object({
  subjectId: z.string().min(1),
  mappings: z.array(outcomeMappingSchema).max(30),
});

export const enrollmentWindowSchema = z.object({
  termId: z.string().min(1),
  opensAt: z.coerce.date(),
  closesAt: z.coerce.date(),
  maxUnits: z.coerce.number().int().min(1).max(60).default(24),
  minUnits: z.coerce.number().int().min(0).max(60).default(12),
  allowOverload: z.boolean().default(false),
  overloadMaxUnits: z.coerce.number().int().min(1).max(60).optional(),
}).refine((w) => w.opensAt < w.closesAt, { message: "opensAt must be before closesAt.", path: ["closesAt"] })
  .refine((w) => w.minUnits <= w.maxUnits, { message: "minUnits must be <= maxUnits.", path: ["minUnits"] });

const enrollmentCreateBase = z.object({
  studentId: z.string().min(1),
  sectionIds: z.array(z.string().min(1)).min(1, "Select at least one section."),
  termId: z.string().min(1),
});

export const enrollmentCreateSchema = enrollmentCreateBase.transform((v) => ({
  ...v,
  sectionIds: [...new Set(v.sectionIds)],
}));

export const enrollmentDropSchema = z.object({
  enrollmentId: z.string().min(1),
  reason: z.string().trim().min(1, "A drop reason is required."),
});

const gradeValueSchema = z.string().trim().refine(
  (g) => ["PASS", "FAIL", "INC"].includes(g) || /^\d\.\d{2}$/.test(g),
  { message: "Grade must be 1.00–5.00 or PASS/FAIL/INC." },
).refine((g) => {
  if (["PASS", "FAIL", "INC"].includes(g)) return true;
  const n = Number(g);
  return n >= 1 && n <= 5;
}, { message: "Numeric grade must be between 1.00 and 5.00." });

export const gradeSchema = z.object({
  enrollmentId: z.string().min(1),
  grade: gradeValueSchema,
  remarks: z.string().trim().optional(),
});

export const overrideEnrollSchema = enrollmentCreateBase.extend({
  overrideReason: z.string().trim().min(8, "Override reason (min 8 chars) is required."),
}).transform((v) => ({ ...v, sectionIds: [...new Set(v.sectionIds)] }));

export type TermInput = z.infer<typeof termSchema>;
export type SubjectCreateInput = z.infer<typeof subjectCreateSchema>;
export type SectionCreateInput = z.infer<typeof sectionCreateSchema>;
export type SectionUpdateInput = z.infer<typeof sectionUpdateSchema>;
export type PrerequisitesInput = z.infer<typeof prerequisitesSchema>;
export type OutcomeMappingsInput = z.infer<typeof outcomeMappingsInputSchema>;
export type EnrollmentWindowInput = z.infer<typeof enrollmentWindowSchema>;
export type EnrollmentCreateInput = z.infer<typeof enrollmentCreateSchema>;
export type EnrollmentDropInput = z.infer<typeof enrollmentDropSchema>;
export type GradeInput = z.infer<typeof gradeSchema>;
export type ScheduleSlot = z.infer<typeof scheduleSlotSchema>;
