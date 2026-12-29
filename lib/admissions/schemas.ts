import { z } from "zod";

const APPLICANT_TYPES = ["FRESHMEN", "TRANSFER", "SHIFTEE", "SECOND_DEGREE", "INTERNATIONAL", "RETURNEE", "CROSS_ENROLLEE"] as const;
const SEMESTERS = ["FIRST", "SECOND", "SUMMER"] as const;
const GENDERS = ["MALE", "FEMALE", "OTHER"] as const;
const EDUCATION_LEVELS = ["JUNIOR_HIGH", "SENIOR_HIGH", "SHS", "STRAND", "COLLEGE", "GRADUATE"] as const;
const DOCUMENT_CODES = [
  "PSA_BIRTH", "FORM_138", "FORM_137", "GOOD_MORAL", "MEDICAL_CLEARANCE", "ID_PHOTO",
  "ADMISSION_TEST_PERMIT", "APPLICATION_FEE_RECEIPT", "NCAE_RESULT", "TOR",
  "HONORABLE_DISMISSAL", "TRANSFER_CREDENTIAL", "COURSE_DESCRIPTIONS",
  "CURRENT_STUDENT_CLEARANCE", "PASSPORT", "IELTS", "TOEFL", "ENGLISH_PROFICIENCY_WAIVER",
  "STUDENT_VISA_INTENT", "AUTHENTICATED_TOR", "FINANCIAL_CAPACITY", "OTHER",
] as const;
const RELATIONSHIPS = ["Mother", "Father", "Parent", "Guardian", "Sibling", "Spouse", "Relative", "Other"] as const;

const isoDate = z.coerce.date();
const cycleBase = z.object({
  code: z.string().trim().min(1),
  label: z.string().trim().min(1),
  academicYear: z.string().regex(/^\d{4}-\d{4}$/, "academicYear must be YYYY-YYYY."),
  semester: z.enum(SEMESTERS),
  termId: z.string().optional(),
  campusId: z.string().optional(),
  opensAt: isoDate, closesAt: isoDate, decisionBy: isoDate, acceptanceBy: isoDate,
  enrollmentStart: isoDate, enrollmentEnd: isoDate,
  applicantTypesJson: z.array(z.enum(APPLICANT_TYPES)).default(["FRESHMEN", "TRANSFER", "SHIFTEE", "SECOND_DEGREE"]),
  applicationFeeAmount: z.coerce.number().nonnegative().optional(),
  applicationFeeWaived: z.boolean().default(false),
});
const cycleOrderOk = (d: z.infer<typeof cycleBase>) =>
  d.opensAt < d.closesAt && d.closesAt < d.decisionBy && d.decisionBy < d.acceptanceBy &&
  d.acceptanceBy < d.enrollmentStart && d.enrollmentStart < d.enrollmentEnd;
export const applicationCycleCreateSchema = cycleBase.refine(cycleOrderOk,
  { message: "Cycle dates must satisfy opensAt < closesAt < decisionBy < acceptanceBy < enrollmentStart < enrollmentEnd." });
export const applicationCycleUpdateSchema = cycleBase.partial();

const programSlotBase = z.object({
  cycleId: z.string().min(1),
  program: z.string().trim().min(1),
  yearLevel: z.coerce.number().int().min(1).max(6).default(1),
  quota: z.coerce.number().int().min(1),
  reservedSlotsJson: z.record(z.string(), z.coerce.number().int().min(0)).optional(),
  checklistOverridesJson: z.unknown().optional(),
  waitlistEnabled: z.boolean().default(true),
  waitlistMax: z.coerce.number().int().min(0).default(50),
  isActive: z.boolean().default(true),
});
export const programSlotSchema = programSlotBase.refine((s) => {
  const reserved = Object.values(s.reservedSlotsJson ?? {}).reduce((a, b) => a + b, 0);
  return reserved <= s.quota;
}, { message: "Reserved slots must not exceed quota." });
export const programSlotUpdateSchema = programSlotBase.partial();

const dobSchema = z.coerce.date().refine((d) => {
  const now = new Date();
  if (d >= now) return false;
  const age = now.getFullYear() - d.getFullYear() - (now < new Date(now.getFullYear(), d.getMonth(), d.getDate()) ? 1 : 0);
  return age >= 15;
}, { message: "Applicant must be at least 15 years old." });

export const applicantCreateSchema = z.object({
  email: z.email(),
  firstName: z.string().trim().min(1),
  middleName: z.string().trim().optional(),
  lastName: z.string().trim().min(1),
  suffix: z.string().trim().optional(),
  dateOfBirth: dobSchema,
  gender: z.enum(GENDERS),
  mobileNumber: z.string().trim().optional(),
  address: z.string().trim().optional(),
  city: z.string().trim().optional(),
  province: z.string().trim().optional(),
  region: z.string().trim().min(1, "Region is required."),
  nationality: z.string().trim().default("Filipino"),
  lrn: z.string().regex(/^\d{12}$/, "LRN must be 12 digits.").optional(),
  isInternational: z.boolean().default(false),
  passportNumber: z.string().trim().optional(),
  visaStatus: z.string().trim().optional(),
  photoUrl: z.string().url().optional(),
});
export const applicantUpdateSchema = applicantCreateSchema.partial().omit({ email: true });

export const applicantGuardianSchema = z.object({
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  relationship: z.string().trim().min(1),
  email: z.email().optional(),
  phone: z.string().regex(/^[+0-9][0-9\s-]{6,19}$/, "Invalid phone number.").optional(),
  address: z.string().trim().optional(),
  isPrimary: z.boolean().default(false),
});

export const applicantEducationSchema = z.object({
  level: z.enum(EDUCATION_LEVELS),
  institutionName: z.string().trim().min(1),
  institutionAddress: z.string().trim().optional(),
  programCompleted: z.string().trim().optional(),
  yearGraduated: z.coerce.number().int().min(new Date().getFullYear() - 60).max(new Date().getFullYear()).optional(),
  generalAverage: z.coerce.number().min(0).max(100).optional(),
  honors: z.string().trim().optional(),
  documentBlobUrl: z.string().optional(),
});

export const applicationCreateSchema = z.object({
  cycleId: z.string().min(1),
  program: z.string().trim().min(1),
  applicantType: z.enum(APPLICANT_TYPES),
  yearLevel: z.coerce.number().int().min(1).max(6).default(1),
});

export const applicationDocumentUploadSchema = z.object({
  documentCode: z.enum(DOCUMENT_CODES),
  mimeType: z.enum(["application/pdf", "image/jpeg", "image/png"]),
  sizeBytes: z.number().int().positive().max(10 * 1024 * 1024, "File exceeds 10 MB."),
});

export const entranceExamCreateSchema = z.object({
  cycleId: z.string().min(1),
  name: z.string().trim().min(1),
  examDate: isoDate,
  startTime: isoDate,
  endTime: isoDate,
  venue: z.string().trim().min(1),
  capacity: z.coerce.number().int().min(1),
  maxScore: z.coerce.number().positive().default(100),
  passingScore: z.coerce.number().nonnegative().default(60),
  instructions: z.string().optional(),
}).refine((e) => e.startTime < e.endTime, { message: "startTime must be before endTime." })
  .refine((e) => e.passingScore <= e.maxScore, { message: "passingScore must not exceed maxScore." });

export const examScheduleSchema = z.object({
  applicationId: z.string().min(1),
  seatNumber: z.string().trim().optional(),
  room: z.string().trim().optional(),
});

export const examScoreSchema = z.object({
  applicationId: z.string().min(1),
  verbalScore: z.coerce.number().min(0).optional(),
  quantitativeScore: z.coerce.number().min(0).optional(),
  scienceScore: z.coerce.number().min(0).optional(),
  readingScore: z.coerce.number().min(0).optional(),
  totalScore: z.coerce.number().min(0),
  percentile: z.coerce.number().min(0).max(100).optional(),
}).refine((s) => {
  const parts = [s.verbalScore, s.quantitativeScore, s.scienceScore, s.readingScore];
  if (parts.every((p) => p !== undefined)) {
    return Math.abs(parts.reduce((a, b) => a + (b ?? 0), 0) - s.totalScore) < 0.01;
  }
  return true;
}, { message: "totalScore must equal the sum of component scores when all components are present." });

export const interviewScheduleSchema = z.object({
  scheduledAt: isoDate.refine((d) => d.getTime() > Date.now(), { message: "Interview must be scheduled in the future." }),
  durationMinutes: z.coerce.number().int().min(15).max(120).default(30),
  interviewerIds: z.array(z.string().min(1)).min(1, "At least one interviewer is required."),
  venue: z.string().trim().optional(),
  mode: z.enum(["IN_PERSON", "VIDEO_CALL", "PHONE"]).default("IN_PERSON"),
  meetingUrl: z.string().url().optional(),
});

export const interviewResultSchema = z.object({
  attended: z.boolean(),
  noShow: z.boolean().default(false),
  scoreJson: z.object({
    communication: z.coerce.number().min(0).max(100).optional(),
    motivation: z.coerce.number().min(0).max(100).optional(),
    aptitude: z.coerce.number().min(0).max(100).optional(),
    overall: z.coerce.number().min(0).max(100).optional(),
  }).optional(),
  overallScore: z.coerce.number().min(0).max(100).optional(),
  notes: z.string().optional(),
  recommendation: z.enum(["STRONGLY_RECOMMEND", "RECOMMEND", "NEUTRAL", "NOT_RECOMMEND"]).optional(),
});

export const DECISIONS = ["ADMIT", "REJECT", "WAITLIST", "CONDITIONAL_ADMIT", "DEFER", "TRANSFER_TO_ANOTHER_PROGRAM"] as const;
export const decisionSchema = z.object({
  decision: z.enum(DECISIONS),
  rationale: z.string().trim().min(20, "Rationale must be at least 20 characters."),
  conditions: z.string().trim().optional(),
  override: z.boolean().default(false),
  targetProgram: z.string().trim().optional(),
}).refine((d) => d.decision !== "CONDITIONAL_ADMIT" || (d.conditions && d.conditions.trim().length > 0),
  { message: "Conditions are required for CONDITIONAL_ADMIT decisions." })
  .refine((d) => d.decision !== "TRANSFER_TO_ANOTHER_PROGRAM" || (d.targetProgram && d.targetProgram.trim().length > 0),
  { message: "targetProgram is required for TRANSFER_TO_ANOTHER_PROGRAM." });

export const offerAcceptSchema = z.object({
  signedAcceptance: z.boolean().default(false),
});
export const offerDeclineSchema = z.object({
  reason: z.string().trim().min(1, "A decline reason is required."),
});
export const withdrawSchema = z.object({
  reason: z.string().trim().min(1, "A withdrawal reason is required."),
});
export const reasonSchema = z.object({ reason: z.string().trim().min(1, "A reason is required.") });

export const conversionOptionsSchema = z.object({
  lrnOverride: z.string().regex(/^\d{12}$/, "LRN must be 12 digits.").optional(),
  campusId: z.string().optional(),
  curriculumVersion: z.string().optional(),
});

export type ApplicationCycleCreateInput = z.infer<typeof applicationCycleCreateSchema>;
export type ProgramSlotInput = z.infer<typeof programSlotSchema>;
export type ApplicantCreateInput = z.infer<typeof applicantCreateSchema>;
export type ApplicantUpdateInput = z.infer<typeof applicantUpdateSchema>;
export type ApplicantGuardianInput = z.infer<typeof applicantGuardianSchema>;
export type ApplicantEducationInput = z.infer<typeof applicantEducationSchema>;
export type ApplicationCreateInput = z.infer<typeof applicationCreateSchema>;
export type EntranceExamCreateInput = z.infer<typeof entranceExamCreateSchema>;
export type ExamScoreInput = z.infer<typeof examScoreSchema>;
export type InterviewScheduleInput = z.infer<typeof interviewScheduleSchema>;
export type DecisionInput = z.infer<typeof decisionSchema>;
export type ConversionOptionsInput = z.infer<typeof conversionOptionsSchema>;
export { APPLICANT_TYPES, DOCUMENT_CODES, RELATIONSHIPS };
