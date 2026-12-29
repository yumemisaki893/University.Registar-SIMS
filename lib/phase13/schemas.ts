import { z } from "zod";

// OJT
export const ojtProgramCreateSchema = z.object({
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
  program: z.string().trim().min(1),
  curriculumVersion: z.string().optional(),
  requiredHours: z.coerce.number().int().min(1),
  minUnitsCompleted: z.coerce.number().int().min(0).default(0),
  minGwa: z.coerce.number().min(1).max(5).optional(),
  allowedYearLevelsJson: z.array(z.coerce.number().int()).default([4]),
  academicYear: z.string().regex(/^\d{4}-\d{4}$/),
  semester: z.string().min(1),
  courseCode: z.string().trim().min(1),
  courseUnits: z.coerce.number().int().min(1).default(6),
  startWindowStart: z.coerce.date(), startWindowEnd: z.coerce.date(),
  endWindowStart: z.coerce.date(), endWindowEnd: z.coerce.date(),
});
export const hostCompanyCreateSchema = z.object({
  name: z.string().trim().min(1),
  industry: z.string().trim().min(1),
  address: z.string().trim().min(1),
  city: z.string().trim().min(1),
  province: z.string().trim().min(1),
  region: z.string().trim().min(1),
  contactPersonName: z.string().trim().min(1),
  contactEmail: z.email(),
  contactPhone: z.string().optional(),
  website: z.string().url().optional(),
  description: z.string().optional(),
  moaBlobUrl: z.string().optional(),
  moaSignedAt: z.coerce.date().optional(),
  moaExpiresAt: z.coerce.date().optional(),
  moaContactSignatory: z.string().optional(),
  moaInstitutionSignatory: z.string().optional(),
}).refine((c) => c.moaBlobUrl !== undefined || true, { message: "MOA optional at creation; required for verification." });
export const companySupervisorCreateSchema = z.object({
  companyId: z.string().min(1),
  userId: z.string().optional(),
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  position: z.string().trim().min(1),
  email: z.email(),
  phone: z.string().optional(),
});
export const ojtPlacementProposeSchema = z.object({
  ojtProgramId: z.string().min(1),
  studentId: z.string().min(1),
  companyId: z.string().min(1),
  supervisorId: z.string().optional(),
  facultyAdviserId: z.string().optional(),
  expectedHours: z.coerce.number().int().min(1),
  workMode: z.enum(["ONSITE", "HYBRID", "REMOTE"]).default("ONSITE"),
});
export const dailyLogSchema = z.object({
  logDate: z.coerce.date().refine((d) => d.getTime() <= Date.now(), { message: "logDate cannot be in the future." }),
  timeIn: z.coerce.date().optional(),
  timeOut: z.coerce.date().optional(),
  hoursWorked: z.coerce.number().min(0).max(24).optional(),
  tasksAccomplished: z.string().trim().min(1),
  skillsAppliedJson: z.array(z.string()).optional(),
  challenges: z.string().optional(),
  attachmentsJson: z.array(z.string()).optional(),
});
export const evaluationSchema = z.object({
  evaluatorType: z.enum(["COMPANY_SUPERVISOR", "FACULTY_ADVISER", "STUDENT_SELF"]),
  period: z.enum(["MIDTERM", "FINAL"]),
  criteriaJson: z.array(z.object({
    criterion: z.string(), weight: z.coerce.number().min(0).max(100), rating: z.coerce.number().min(0).max(100), comment: z.string().optional(),
  })).min(1),
  strengths: z.string().optional(),
  areasForImprovement: z.string().optional(),
  recommendation: z.string().optional(),
}).refine((e) => Math.abs(e.criteriaJson.reduce((s, c) => s + c.weight, 0) - 100) < 0.01, {
  message: "Criteria weights must sum to 100.",
});
export const siteVisitSchema = z.object({
  visitDate: z.coerce.date(),
  visitType: z.enum(["REGULAR", "SPOT_CHECK", "FINAL_EVALUATION", "PROBLEM_RESOLUTION"]).default("REGULAR"),
  attendeesJson: z.array(z.object({ name: z.string(), position: z.string().optional() })).optional(),
  observations: z.string().trim().min(1),
  supervisorMeetingNotes: z.string().optional(),
  studentMeetingNotes: z.string().optional(),
  concerns: z.string().optional(),
  actionsRequired: z.string().optional(),
  photoBlobUrlsJson: z.array(z.string()).optional(),
});

// Graduate studies
export const graduateProgramCreateSchema = z.object({
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
  degreeType: z.enum(["MASTER_OF_ARTS", "MASTER_OF_SCIENCE", "MASTER_OF_ENGINEERING", "MASTER_OF_BUSINESS_ADMINISTRATION", "DOCTOR_OF_PHILOSOPHY", "DOCTOR_OF_EDUCATION", "DOCTOR_OF_BUSINESS_ADMINISTRATION", "PROFESSIONAL_DOCTORATE"]),
  program: z.string().trim().min(1),
  thesisRequired: z.boolean().default(true),
  dissertationRequired: z.boolean().default(false),
  comprehensiveExamRequired: z.boolean().default(true),
  minUnitsCoursework: z.coerce.number().int().min(0).default(24),
  maxResidencyYears: z.coerce.number().int().min(1).default(5),
  languageRequirement: z.string().optional(),
  publicationRequirement: z.string().optional(),
});
export const graduateStudentEnrollSchema = z.object({
  studentId: z.string().min(1),
  graduateProgramId: z.string().min(1),
  track: z.string().optional(),
  major: z.string().optional(),
  expectedGraduationAt: z.coerce.date().optional(),
});
export const thesisProposalCreateSchema = z.object({
  title: z.string().trim().min(10, "Title must be at least 10 characters."),
  abstract: z.string().trim().min(100, "Abstract must be at least 100 characters."),
  keywords: z.array(z.string()).optional(),
  researchArea: z.string().optional(),
  methodologySummary: z.string().optional(),
  proposalBlobUrl: z.string().min(1),
});
export const defenseScheduleSchema = z.object({
  defenseType: z.enum(["PROPOSAL", "PRE_DEFENSE", "FINAL_DEFENSE", "COMPREHENSIVE_EXAM"]),
  scheduledAt: z.coerce.date(),
  durationMinutes: z.coerce.number().int().min(15).max(480).default(120),
  venue: z.string().optional(),
  mode: z.enum(["IN_PERSON", "VIDEO_CALL", "HYBRID"]).default("IN_PERSON"),
  meetingUrl: z.string().url().optional(),
  thesisId: z.string().optional(),
  panelistsJson: z.array(z.object({
    facultyId: z.string(), name: z.string(), role: z.enum(["ADVISER", "PANEL_CHAIR", "PANEL_MEMBER", "EXTERNAL_REVIEWER"]),
  })).min(3, "At least 3 panelists required (plus adviser)."),
});
export const defenseOutcomeSchema = z.object({
  outcome: z.enum(["PASSED", "PASSED_WITH_REVISIONS", "FAILED", "DEFERRED"]),
  outcomeNotes: z.string().optional(),
});
export const publicationSchema = z.object({
  title: z.string().trim().min(1),
  venue: z.string().trim().min(1),
  venueType: z.enum(["INTERNATIONAL_JOURNAL", "NATIONAL_JOURNAL", "INTERNATIONAL_CONFERENCE", "NATIONAL_CONFERENCE", "BOOK_CHAPTER", "PATENT"]),
  issnOrIsbn: z.string().optional(),
  doi: z.string().regex(/^10\.\d{4,9}\/\S+$/i, "Invalid DOI format.").optional(),
  publicationDate: z.coerce.date(),
  authorsJson: z.array(z.object({ name: z.string(), affiliation: z.string().optional(), corresponding: z.boolean().optional() })).min(1),
  abstract: z.string().optional(),
  proofBlobUrl: z.string().optional(),
  indexation: z.string().optional(),
});

// Credentials
export const credentialDefinitionCreateSchema = z.object({
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
  description: z.string().trim().min(1),
  credentialType: z.enum(["MICRO_CREDENTIAL", "DIGITAL_BADGE", "CERTIFICATE", "PROFESSIONAL_CERTIFICATION", "STACKABLE_CERTIFICATE"]),
  issuerName: z.string().trim().min(1),
  issuerUrl: z.string().url().optional(),
  criteriaJson: z.array(z.object({ criterion: z.string(), evidenceRequired: z.string().optional() })).min(1),
  evidenceRequiredJson: z.array(z.string()).optional(),
  validityMonths: z.coerce.number().int().positive().optional(),
  transferable: z.boolean().default(true),
  stackableIntoJson: z.array(z.string()).optional(),
  issuerRolesJson: z.array(z.string()).optional(),
  badgeImageBlobUrl: z.string().optional(),
});
export const credentialIssueSchema = z.object({
  studentId: z.string().min(1),
  credentialDefinitionId: z.string().min(1),
  evidenceJson: z.record(z.string(), z.unknown()).default({}),
  validFrom: z.coerce.date().optional(),
  expirationDate: z.coerce.date().optional(),
  linkedEvidenceBlobUrlsJson: z.array(z.string()).optional(),
});
export const credentialRevokeSchema = z.object({ reason: z.string().trim().min(1, "Revocation reason required.") });
export const revocationListSchema = z.object({
  listId: z.string().trim().min(1),
  purpose: z.string().trim().default("revocation"),
});

// Employer portal
export const employerAccountCreateSchema = z.object({
  employerId: z.string().min(1),
  userId: z.string().min(1),
  role: z.enum(["HR_REPRESENTATIVE", "HIRING_MANAGER", "OJT_SUPERVISOR", "ADMIN"]).default("HR_REPRESENTATIVE"),
});
export const applicationStatusUpdateSchema = z.object({
  status: z.enum(["UNDER_REVIEW", "SHORTLISTED", "INTERVIEWED", "OFFERED", "HIRED", "REJECTED"]),
  feedback: z.string().optional(),
});

// Alumni
export const alumniEventCreateSchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().optional(),
  eventType: z.enum(["HOMECOMING", "REUNION", "CAREER_TALK", "NETWORKING", "GIVING_CAMPAIGN", "WEBINAR", "CHAPTER_MEETING", "AWARDS_NIGHT", "SPORTS_ALUMNI", "OTHER"]),
  eventDate: z.coerce.date(),
  endDate: z.coerce.date().optional(),
  venue: z.string().optional(),
  isOnline: z.boolean().default(false),
  meetingUrl: z.string().url().optional(),
  capacity: z.coerce.number().int().positive().optional(),
  fee: z.coerce.number().nonnegative().optional(),
});
export const donationSchema = z.object({
  campaignId: z.string().optional(),
  alumniId: z.string().optional(),
  donorName: z.string().trim().min(1),
  donorEmail: z.email().optional(),
  donorPhone: z.string().optional(),
  donorAddress: z.string().optional(),
  isAnonymous: z.boolean().default(false),
  amount: z.coerce.number().positive("Amount must be positive."),
  currency: z.string().default("PHP"),
  paymentMethod: z.enum(["CASH", "BANK_TRANSFER", "GCASH", "MAYA", "CHECK", "ONLINE_GATEWAY", "IN_KIND"]),
  paymentReference: z.string().optional(),
  purpose: z.string().optional(),
  notes: z.string().optional(),
});
export const givingCampaignSchema = z.object({
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
  description: z.string().optional(),
  goalAmount: z.coerce.number().positive("Goal amount must be positive."),
  currency: z.string().default("PHP"),
  startDate: z.coerce.date(),
  endDate: z.coerce.date().optional(),
  purpose: z.string().trim().min(1),
  beneficiaryProgram: z.string().optional(),
});
export const mentorshipRequestSchema = z.object({
  mentorAlumniId: z.string().min(1),
  focusArea: z.string().trim().min(1),
});
export const chapterCreateSchema = z.object({
  name: z.string().trim().min(1),
  region: z.string().trim().min(1),
  country: z.string().trim().default("Philippines"),
  city: z.string().optional(),
  description: z.string().optional(),
  coordinatorAlumniId: z.string().optional(),
});

// LMS
export const lmsIntegrationCreateSchema = z.object({
  provider: z.enum(["CANVAS", "MOODLE", "BLACKBOARD", "GOOGLE_CLASSROOM", "MICROSOFT_TEAMS_EDUCATION", "SCHOOLOGY", "OTHER"]),
  name: z.string().trim().min(1),
  baseUrl: z.string().url(),
  apiKey: z.string().min(1),
  apiSecret: z.string().optional(),
  webhookSecret: z.string().optional(),
});
export const lmsCourseMappingSchema = z.object({
  lmsIntegrationId: z.string().min(1),
  sectionId: z.string().min(1),
  lmsCourseId: z.string().trim().min(1),
  lmsCourseName: z.string().trim().min(1),
});
export const lmsSyncSchema = z.object({
  lmsIntegrationId: z.string().min(1),
  sectionId: z.string().optional(),
  dateRange: z.object({ from: z.coerce.date(), to: z.coerce.date() }).optional(),
});

// Predictive analytics
export const predictiveRunSchema = z.object({
  modelName: z.enum(["attrition-risk-v1", "graduation-prediction-v1"]).default("attrition-risk-v1"),
  cohortFilter: z.object({
    program: z.string().optional(),
    yearLevel: z.coerce.number().int().optional(),
    campusId: z.string().optional(),
  }).default({}),
});
export const predictiveAlertAcknowledgeSchema = z.object({ note: z.string().optional() });
export const predictiveAlertDismissSchema = z.object({ reason: z.string().trim().min(1, "Dismissal reason required.") });

export type OjtProgramInput = z.infer<typeof ojtProgramCreateSchema>;
export type HostCompanyInput = z.infer<typeof hostCompanyCreateSchema>;
export type DailyLogInput = z.infer<typeof dailyLogSchema>;
export type EvaluationInput = z.infer<typeof evaluationSchema>;
export type GraduateProgramInput = z.infer<typeof graduateProgramCreateSchema>;
export type ThesisProposalInput = z.infer<typeof thesisProposalCreateSchema>;
export type DefenseScheduleInput = z.infer<typeof defenseScheduleSchema>;
export type CredentialDefinitionInput = z.infer<typeof credentialDefinitionCreateSchema>;
export type DonationInput = z.infer<typeof donationSchema>;
