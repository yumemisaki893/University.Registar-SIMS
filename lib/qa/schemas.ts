import { z } from "zod";

export const ACCREDITATION_LEVELS = ["INSTITUTIONAL", "PROGRAM", "CONSTITUENT", "AREA"] as const;

export const accreditationBodySchema = z.object({
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
  description: z.string().optional(),
  level: z.enum(ACCREDITATION_LEVELS),
  country: z.string().trim().default("PH"),
  isActive: z.boolean().default(true),
});

export const accreditationStandardSchema = z.object({
  bodyId: z.string().min(1),
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
  description: z.string().optional(),
  parentId: z.string().optional(),
  orderIndex: z.coerce.number().int().default(0),
});

export const accreditationRequirementSchema = z.object({
  standardId: z.string().min(1),
  code: z.string().trim().min(1),
  statement: z.string().trim().min(1),
  evidenceHints: z.string().optional(),
  required: z.boolean().default(true),
});

const cycleBase = z.object({
  bodyId: z.string().min(1),
  program: z.string().trim().optional(),
  academicYear: z.string().regex(/^\d{4}-\d{4}$/, "academicYear must be YYYY-YYYY."),
  cycleLabel: z.string().trim().optional(),
  level: z.enum(ACCREDITATION_LEVELS),
  targetSubmissionAt: z.coerce.date().optional(),
  visitAt: z.coerce.date().optional(),
  visitEndAt: z.coerce.date().optional(),
  leadOfficerId: z.string().min(1),
});
export const accreditationCycleSchema = cycleBase.refine((c) => {
  if (c.targetSubmissionAt && c.visitAt && !(c.targetSubmissionAt < c.visitAt)) return false;
  if (c.visitAt && c.visitEndAt && !(c.visitAt <= c.visitEndAt)) return false;
  return true;
}, { message: "targetSubmissionAt must precede visitAt; visitAt must be <= visitEndAt." });
export const accreditationCycleUpdateSchema = cycleBase.partial();

export const EVIDENCE_MIME = [
  "application/pdf", "image/jpeg", "image/png",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/msword", "application/vnd.ms-excel",
] as const;

export const evidenceUploadSchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().optional(),
  mimeType: z.enum(EVIDENCE_MIME),
  sizeBytes: z.number().int().positive().max(50 * 1024 * 1024, "File exceeds 50 MB."),
  sourceType: z.enum(["UPLOADED", "SYSTEM_GENERATED", "LINKED_REPORT", "LINKED_DOCUMENT", "EXTERNAL_LINK"]).default("UPLOADED"),
  sourceReference: z.string().optional(),
});

export const selfStudySectionSchema = z.object({
  narrative: z.string().max(20000, "Narrative exceeds 20,000 characters."),
});

export const programReviewSchema = z.object({
  program: z.string().trim().min(1),
  reviewType: z.enum(["INTERNAL", "PERIODIC", "EXTERNAL", "ACCREDITATION_VISIT", "CHED_EVALUATION"]),
  academicYear: z.string().regex(/^\d{4}-\d{4}$/, "academicYear must be YYYY-YYYY."),
  leadReviewerId: z.string().optional(),
  cycleId: z.string().optional(),
});

export const curriculumRevisionSchema = z.object({
  program: z.string().trim().min(1),
  currentCurriculumId: z.string().min(1),
  proposedCurriculumId: z.string().optional(),
  triggerReason: z.string().trim().min(1, "Trigger reason is required."),
  triggerDocumentBlobUrl: z.string().optional(),
  proposedVersion: z.string().trim().optional(),
});

export const ciPlanSchema = z.object({
  goals: z.array(z.object({
    goal: z.string(),
    metric: z.string().optional(),
    target: z.union([z.string(), z.number()]).optional(),
  })).optional(),
  outcomes: z.array(z.string()).optional(),
  metrics: z.array(z.string()).optional(),
  owner: z.string().optional(),
  timeline: z.string().optional(),
}).passthrough();

export const ciCycleSchema = z.object({
  program: z.string().trim().min(1),
  academicYear: z.string().regex(/^\d{4}-\d{4}$/, "academicYear must be YYYY-YYYY."),
  ownerId: z.string().min(1),
  linkedOutcomeCode: z.string().optional(),
  planJson: ciPlanSchema,
});

export const warehouseRefreshSchema = z.object({
  viewName: z.string().min(1),
});

export const reasonSchemaSafe = z.object({ reason: z.string().trim().min(1, "A reason is required.") });

export type AccreditationBodyInput = z.infer<typeof accreditationBodySchema>;
export type AccreditationStandardInput = z.infer<typeof accreditationStandardSchema>;
export type AccreditationRequirementInput = z.infer<typeof accreditationRequirementSchema>;
export type AccreditationCycleInput = z.infer<typeof accreditationCycleSchema>;
export type EvidenceUploadInput = z.infer<typeof evidenceUploadSchema>;
export type ProgramReviewInput = z.infer<typeof programReviewSchema>;
export type CurriculumRevisionInput = z.infer<typeof curriculumRevisionSchema>;
export type CICycleInput = z.infer<typeof ciCycleSchema>;
