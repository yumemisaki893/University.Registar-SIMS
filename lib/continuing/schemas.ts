import { z } from "zod";

export const ETEEAP_MIN_EXPERIENCE_YEARS_DEFAULT = 5;

export function eteeapMinExperienceYears(): number {
  const raw = Number(process.env.ETEEAP_MIN_EXPERIENCE_YEARS ?? ETEEAP_MIN_EXPERIENCE_YEARS_DEFAULT);
  return Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : ETEEAP_MIN_EXPERIENCE_YEARS_DEFAULT;
}

export const ceStudentCreateSchema = z.object({
  email: z.email("A valid email is required."),
  firstName: z.string().trim().min(1),
  middleName: z.string().trim().optional(),
  lastName: z.string().trim().min(1),
  suffix: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  dateOfBirth: z.coerce.date().optional(),
  address: z.string().trim().optional(),
  city: z.string().trim().optional(),
  province: z.string().trim().optional(),
  region: z.string().trim().optional(),
  nationality: z.string().trim().default("Filipino"),
  employer: z.string().trim().optional(),
  jobTitle: z.string().trim().optional(),
  prcLicenseNumber: z.string().trim().min(3).optional(),
  prcLicenseType: z.string().trim().min(1).optional(),
  prcLicenseExpiresAt: z.coerce.date().optional(),
});
export type CEStudentCreateInput = z.infer<typeof ceStudentCreateSchema>;

export const ceStudentUpdateSchema = ceStudentCreateSchema.partial();
export type CEStudentUpdateInput = z.infer<typeof ceStudentUpdateSchema>;

export const prcLicenseUpdateSchema = z.object({
  number: z.string().trim().min(3, "PRC license number is required."),
  type: z.string().trim().min(1, "PRC license type is required."),
  expiresAt: z.coerce.date().optional(),
});
export type PRCLicenseUpdateInput = z.infer<typeof prcLicenseUpdateSchema>;

const CE_CATEGORIES = [
  "PROFESSIONAL_DEVELOPMENT", "TECHNICAL_SKILLS", "BUSINESS_MANAGEMENT", "HEALTHCARE",
  "EDUCATION", "LAW_AND_GOVERNANCE", "LANGUAGE", "ARTS_AND_HUMANITIES", "IT_AND_COMPUTING", "CUSTOM_SHORT_COURSE",
] as const;
const DELIVERY_MODES = ["IN_PERSON", "ONLINE", "HYBRID", "BLENDED", "SELF_PACED"] as const;
const CPD_UNIT_TYPES = ["FORMAL_EDUCATION", "NON_FORMAL_LEARNING", "PROFESSIONAL_WORK", "EXPERIENCE", "SELF_DIRECTED_LEARNING"] as const;

export const ceProgramCreateSchema = z.object({
  code: z.string().trim().min(3),
  title: z.string().trim().min(1),
  description: z.string().trim().optional(),
  category: z.enum(CE_CATEGORIES),
  deliveryMode: z.enum(DELIVERY_MODES).default("ONLINE"),
  durationHours: z.coerce.number().positive("durationHours must be > 0."),
  cpdUnits: z.coerce.number().min(0, "cpdUnits must be >= 0."),
  cpdUnitType: z.enum(CPD_UNIT_TYPES).optional(),
  cpdCompetencyArea: z.string().trim().optional(),
  prcProfession: z.string().trim().optional(),
  targetAudience: z.string().trim().optional(),
  prerequisites: z.string().trim().optional(),
  learningOutcomesJson: z.array(z.object({ outcome: z.string().min(1), assessment: z.string().optional() })).default([]),
  modulesJson: z.array(z.object({ title: z.string().min(1), hours: z.coerce.number().min(0).optional(), topics: z.array(z.string()).optional() })).optional(),
  assessmentMethod: z.string().trim().optional(),
  passingCriteria: z.string().trim().optional(),
  fee: z.coerce.number().min(0),
  currency: z.string().trim().default("PHP"),
  offerStartDate: z.coerce.date().optional(),
  offerEndDate: z.coerce.date().optional(),
  requiresAttendance: z.boolean().default(true),
  minimumAttendancePercent: z.coerce.number().int().min(0).max(100).default(80),
  credentialsEnabled: z.boolean().default(false),
}).refine((v) => !v.assessmentMethod || (v.passingCriteria && v.passingCriteria.trim().length > 0), {
  message: "passingCriteria is required when assessmentMethod is present.",
  path: ["passingCriteria"],
});
export type CEProgramCreateInput = z.infer<typeof ceProgramCreateSchema>;

export const cpeOfferingCreateSchema = z.object({
  offeringCode: z.string().trim().min(3),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  scheduleJson: z.array(z.object({
    date: z.string().min(1), startTime: z.string().optional(), endTime: z.string().optional(),
    topic: z.string().optional(), instructor: z.string().optional(),
  })).optional(),
  venue: z.string().trim().optional(),
  meetingUrl: z.string().url().optional(),
  instructorIdsJson: z.array(z.string()).default([]),
  externalInstructorsJson: z.array(z.object({ name: z.string().min(1), credential: z.string().optional(), affiliation: z.string().optional() })).optional(),
  capacity: z.coerce.number().int().positive("capacity must be > 0."),
  freeOffering: z.boolean().default(false),
  enrollmentOpenAt: z.coerce.date().optional(),
  enrollmentCloseAt: z.coerce.date().optional(),
}).refine((v) => v.startDate < v.endDate, { message: "startDate must be before endDate.", path: ["endDate"] })
  .refine((v) => !v.enrollmentCloseAt || !v.enrollmentOpenAt || v.enrollmentCloseAt >= v.enrollmentOpenAt, {
    message: "enrollmentCloseAt must be >= enrollmentOpenAt.", path: ["enrollmentCloseAt"],
  })
  .refine((v) => !v.enrollmentCloseAt || v.enrollmentCloseAt <= v.startDate, {
    message: "enrollmentCloseAt must be on or before startDate.", path: ["enrollmentCloseAt"],
  });
export type CPEOfferingCreateInput = z.infer<typeof cpeOfferingCreateSchema>;

export const cpeEnrollSchema = z.object({
  ceStudentId: z.string().min(1).optional(),
  studentId: z.string().min(1).optional(),
  feePaid: z.boolean().default(false),
  paymentReference: z.string().trim().optional(),
}).refine((v) => Boolean(v.ceStudentId || v.studentId), { message: "Provide ceStudentId (and studentId when dual-enrolled)." });
export type CPEEnrollInput = z.infer<typeof cpeEnrollSchema>;

const ATTENDANCE_STATUSES = ["PRESENT", "ABSENT", "LATE", "EXCUSED", "PARTIAL"] as const;
export const cpeAttendanceSchema = z.object({
  status: z.enum(ATTENDANCE_STATUSES),
  minutesAttended: z.coerce.number().int().min(0).optional(),
  sessionTopic: z.string().trim().optional(),
  sessionMinutes: z.coerce.number().int().positive().optional(),
}).refine((v) => v.minutesAttended === undefined || v.sessionMinutes === undefined || v.minutesAttended <= v.sessionMinutes, {
  message: "minutesAttended cannot exceed the session duration.",
});

export const cpeAssessmentSchema = z.object({
  score: z.coerce.number().min(0).max(100),
  result: z.enum(["PASSED", "FAILED", "INCOMPLETE"]),
});

export const cpeFeedbackSchema = z.object({
  score: z.coerce.number().int().min(1).max(5),
  text: z.string().trim().max(2000).optional(),
});

export const cpdAccreditationSchema = z.object({
  prcAccreditationNumber: z.string().trim().min(1, "PRC accreditation number is required."),
  prcAccreditedUnits: z.coerce.number().positive("prcAccreditedUnits must be > 0."),
  accreditedDate: z.coerce.date(),
  expiresAt: z.coerce.date(),
  prcProfession: z.string().trim().min(1),
  competencyArea: z.string().trim().optional(),
  accreditationBlobUrl: z.string().trim().optional(),
}).refine((v) => v.expiresAt > v.accreditedDate, { message: "expiresAt must be after accreditedDate.", path: ["expiresAt"] });
export type CPDAccreditationInput = z.infer<typeof cpdAccreditationSchema>;

export const cpdRecordSchema = z.object({
  programId: z.string().min(1),
  enrollmentId: z.string().optional(),
  externalProviderId: z.string().optional(),
  source: z.enum(["INSTITUTIONAL_PROGRAM", "EXTERNAL_PROVIDER", "SELF_REPORTED", "PROFESSIONAL_WORK", "FORMAL_EDUCATION"]),
  units: z.coerce.number().positive("units must be > 0."),
  unitType: z.enum(CPD_UNIT_TYPES).optional(),
  competencyArea: z.string().trim().optional(),
  prcProfession: z.string().trim().min(1),
  activityDate: z.coerce.date().refine((d) => d.getTime() <= Date.now(), { message: "activityDate cannot be in the future." }),
  title: z.string().trim().min(1),
  description: z.string().trim().optional(),
  certificateBlobUrl: z.string().trim().optional(),
  certificateNumber: z.string().trim().optional(),
  overrideUnverifiedProvider: z.boolean().default(false),
  verificationNote: z.string().trim().optional(),
});
export type CPDRecordInput = z.infer<typeof cpdRecordSchema>;

export const licensureProgramSchema = z.object({
  program: z.string().trim().min(1),
  prcExamName: z.string().trim().min(1),
  prcBoard: z.string().trim().min(1),
  licenseAbbreviation: z.string().trim().min(1),
  examFrequency: z.string().trim().min(1),
  typicalExamMonthsJson: z.array(z.coerce.number().int().min(1).max(12)).min(1),
  reviewProviderIdsJson: z.array(z.string()).optional(),
});
export type LicensureProgramInput = z.infer<typeof licensureProgramSchema>;

export const licensureExamAttemptSchema = z.object({
  licensureProgramId: z.string().min(1),
  examDate: z.coerce.date().refine((d) => d.getTime() <= Date.now() + 86400000, { message: "examDate cannot be in the future." }),
  examVenue: z.string().trim().optional(),
  isFirstTimeTaker: z.boolean().default(true),
});

export const examResultSchema = z.object({
  result: z.enum(["PASSED", "FAILED", "CONDITIONAL", "DEFERRED"]),
  overallRating: z.coerce.number().min(0).max(100).optional(),
  passingScore: z.coerce.number().min(0).max(100).optional(),
  ratingBreakdownJson: z.array(z.object({ subject: z.string().min(1), rating: z.coerce.number() })).optional(),
  licenseNumber: z.string().trim().optional(),
  licenseIssuedAt: z.coerce.date().optional(),
  licenseExpiresAt: z.coerce.date().optional(),
  prcRegistrationDate: z.coerce.date().optional(),
  remarks: z.string().trim().optional(),
});
// NOTE: PASSED-without-licenseNumber is rejected in recordExamResult with
// code LICENSE_NUMBER_REQUIRED (action-level, so the code is stable).
export type ExamResultInput = z.infer<typeof examResultSchema>;

export const reviewProgramCreateSchema = z.object({
  name: z.string().trim().min(1),
  licensureProgramId: z.string().min(1),
  provider: z.string().trim().min(1),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  scheduleJson: z.unknown().optional(),
  fee: z.coerce.number().min(0).optional(),
  instructorIdsJson: z.array(z.string()).optional(),
  venue: z.string().trim().optional(),
  isOnline: z.boolean().default(false),
  capacity: z.coerce.number().int().positive().optional(),
}).refine((v) => v.startDate < v.endDate, { message: "startDate must be before endDate.", path: ["endDate"] });

const priorEducationEntry = z.object({
  level: z.string().min(1),
  institution: z.string().optional(),
  yearGraduated: z.coerce.number().int().optional(),
  credential: z.string().optional(),
});

export const eteeapApplicationSchema = z.object({
  applicantName: z.string().trim().min(1),
  applicantEmail: z.email(),
  applicantPhone: z.string().trim().optional(),
  dateOfBirth: z.coerce.date().refine((d) => d.getTime() < Date.now(), { message: "dateOfBirth must be in the past." }),
  address: z.string().trim().optional(),
  ceStudentId: z.string().optional(),
  targetProgram: z.string().trim().min(1),
  targetCurriculumId: z.string().min(1),
  currentJobTitle: z.string().trim().min(1),
  currentEmployer: z.string().trim().min(1),
  yearsOfWorkExperience: z.coerce.number().int().min(0),
  priorEducationJson: z.array(priorEducationEntry).min(1),
  professionalCertificationsJson: z.array(z.unknown()).optional(),
  priorLearningSummary: z.string().trim().min(20, "priorLearningSummary must describe prior learning (min 20 chars)."),
  portfolioBlobUrl: z.string().trim().optional(),
});
export type ETEEAPApplicationInput = z.infer<typeof eteeapApplicationSchema>;

export const eteeapAssessmentSchema = z.object({
  evidenceReviewedJson: z.array(z.unknown()).default([]),
  assessmentNotes: z.string().trim().min(1),
  recommendations: z.string().trim().optional(),
  score: z.coerce.number().optional(),
  overallRating: z.enum(["EXCELLENT", "SATISFACTORY", "NEEDS_DEVELOPMENT", "NOT_READY"]),
  result: z.enum(["PASSED", "FAILED", "RECOMMENDED_FOR_EQUIVALENCY", "PARTIALLY_RECOMMENDED"]),
  attachmentsJson: z.array(z.string()).optional(),
});
export type ETEEAPAssessmentInput = z.infer<typeof eteeapAssessmentSchema>;

export const eteeapEquivalencySchema = z.object({
  subjectId: z.string().optional(),
  equivalencyDescription: z.string().trim().min(1),
  priorLearningSource: z.enum(["WORK_EXPERIENCE", "PROFESSIONAL_CERT", "NON_FORMAL_TRAINING"]),
  hoursCompleted: z.coerce.number().int().min(0).optional(),
  evidenceBlobUrlsJson: z.array(z.string()).optional(),
  creditUnits: z.coerce.number().int().min(0).optional(),
  gradeEquivalent: z.string().trim().optional(),
});

export const eteeapEquivalencyAssessSchema = z.object({
  assessmentResult: z.enum(["APPROVED", "REJECTED", "PARTIAL", "PARTIAL_CREDIT"]),
  assessmentNotes: z.string().trim().optional(),
  creditUnits: z.coerce.number().int().min(0).optional(),
  gradeEquivalent: z.string().trim().optional(),
  approvedByPanel: z.boolean().default(true),
});

export const eteeapPanelDeliberationSchema = z.object({
  deliberationDate: z.coerce.date(),
  panelMemberIdsJson: z.array(z.string()).min(3, "CHED requires a panel of at least 3 members."),
  deliberationsNotes: z.string().trim().min(1),
  decision: z.enum(["APPROVE_FOR_ENROLLMENT", "APPROVE_WITH_CONDITIONS", "REJECT", "NEED_MORE_EVIDENCE", "DEFER"]),
  approvedCredits: z.coerce.number().int().min(0).default(0),
  rejectedCredits: z.coerce.number().int().min(0).default(0),
  pendingCredits: z.coerce.number().int().min(0).default(0),
  nextSteps: z.string().trim().optional(),
  minutesBlobUrl: z.string().trim().min(1, "Panel minutes must be uploaded (minutesBlobUrl required)."),
});
export type ETEEAPPanelDeliberationInput = z.infer<typeof eteeapPanelDeliberationSchema>;

export const eteeapDecisionSchema = z.object({
  decision: z.enum(["FULL_EQUIVALENCY", "PARTIAL_EQUIVALENCY", "REJECTED", "DEFERRED"]),
  approvedCredits: z.coerce.number().int().min(0).default(0),
  remainingCredits: z.coerce.number().int().min(0).default(0),
  remainingSubjectsJson: z.array(z.object({ subjectId: z.string().optional(), code: z.string().min(1), units: z.coerce.number().int().min(0) })).optional(),
  conditions: z.string().trim().optional(),
  conditionsDeadline: z.coerce.date().optional(),
  decisionNotes: z.string().trim().min(1),
});
export type ETEEAPDecisionInput = z.infer<typeof eteeapDecisionSchema>;

export const externalProviderCreateSchema = z.object({
  name: z.string().trim().min(1),
  description: z.string().trim().optional(),
  contactEmail: z.email(),
  contactPhone: z.string().trim().optional(),
  website: z.string().trim().optional(),
  address: z.string().trim().optional(),
  prcAccreditationNumber: z.string().trim().optional(),
  prcAccreditedUntil: z.coerce.date().optional(),
});

export const prcReportSchema = z.object({
  ceStudentId: z.string().min(1),
  prcProfession: z.string().trim().min(1),
  periodStart: z.coerce.date(),
  periodEnd: z.coerce.date(),
}).refine((v) => v.periodEnd >= v.periodStart, { message: "periodEnd must be >= periodStart." });
