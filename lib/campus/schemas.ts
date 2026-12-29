import { z } from "zod";

const FINE_THRESHOLD = () => Number(process.env.LIBRARY_FINE_BLOCK_THRESHOLD ?? 500);

// Library
export const libraryItemCreateSchema = z.object({
  accessionNumber: z.string().trim().min(1),
  title: z.string().trim().min(1),
  subtitle: z.string().optional(),
  author: z.string().optional(),
  publisher: z.string().optional(),
  publicationYear: z.coerce.number().int().min(1400).max(new Date().getFullYear() + 1).optional(),
  edition: z.string().optional(),
  isbn: z.string().regex(/^\d{13}$/, "ISBN must be 13 digits.").optional(),
  category: z.enum(["GENERAL_REFERENCE", "FILIPINIANA", "RESERVE_TEXTBOOK", "PERIODICAL", "THESIS_DISSERTATION", "MULTIMEDIA", "E_RESOURCE", "CHILDREN_YOUNG_ADULT", "SPECIAL_COLLECTION"]),
  subCategory: z.string().optional(),
  language: z.string().trim().default("English"),
  pages: z.coerce.number().int().positive().optional(),
  description: z.string().optional(),
  coverImageUrl: z.string().url().optional(),
  format: z.enum(["PHYSICAL_BOOK", "E_BOOK", "JOURNAL", "DVD", "AUDIO", "OTHER"]).default("PHYSICAL_BOOK"),
  digitalResourceUrl: z.string().optional(),
  replacementCost: z.coerce.number().nonnegative().optional(),
  tagsJson: z.array(z.string()).default([]),
  isReferenceOnly: z.boolean().default(false),
});
export const libraryCopyCreateSchema = z.object({
  itemId: z.string().min(1),
  copyNumber: z.string().trim().min(1),
  barcodeValue: z.string().trim().min(1),
  acquisitionDate: z.coerce.date().optional(),
  acquisitionSource: z.string().optional(),
  condition: z.enum(["NEW", "GOOD", "FAIR", "POOR", "DAMAGED", "LOST"]).default("GOOD"),
  location: z.string().optional(),
  isReferenceOnly: z.boolean().default(false),
});
export const borrowingCreateSchema = z.object({
  copyId: z.string().min(1),
  patronTypeId: z.string().min(1),
  studentId: z.string().optional(),
  facultyId: z.string().optional(),
  guestName: z.string().optional(),
  guestContact: z.string().optional(),
}).refine((b) => [b.studentId, b.facultyId, b.guestName].filter(Boolean).length === 1, {
  message: "Exactly one of studentId, facultyId, or guestName is required.",
});
export const fineAssessmentSchema = z.object({
  borrowingId: z.string().min(1),
  type: z.enum(["OVERDUE", "DAMAGE", "LOST_ITEM", "PROCESSING", "REPLACEMENT"]),
  amount: z.coerce.number().positive(),
  notes: z.string().optional(),
});
export const fineWaiverSchema = z.object({ reason: z.string().trim().min(1, "Waiver reason required.") });
export const reservationSchema = z.object({
  itemId: z.string().min(1),
  studentId: z.string().optional(),
  facultyId: z.string().optional(),
  guestName: z.string().optional(),
  guestContact: z.string().optional(),
});

// Health (vitals bounded for safety; height/weight used for BMI in UI only)
const vital = (min: number, max: number) => z.coerce.number().min(min).max(max).optional();
export const healthRecordUpdateSchema = z.object({
  bloodType: z.string().trim().optional(),
  allergies: z.string().optional(),
  chronicConditions: z.string().optional(),
  medications: z.string().optional(),
  emergencyContactName: z.string().optional(),
  emergencyContactPhone: z.string().optional(),
  emergencyContactRelation: z.string().optional(),
  insuranceProvider: z.string().optional(),
  insuranceNumber: z.string().optional(),
});
export const consultationCreateSchema = z.object({
  studentId: z.string().min(1),
  chiefComplaint: z.string().trim().min(1, "Chief complaint required."),
  vitalSigns: z.object({
    temperature: vital(30, 45), bpSystolic: vital(60, 260), bpDiastolic: vital(30, 180),
    pulse: vital(20, 250), resp: vital(4, 60), spo2: vital(50, 100),
    weightKg: vital(1, 500), heightCm: vital(30, 300),
  }).optional(),
  diagnosis: z.string().optional(),
  treatment: z.string().optional(),
  notes: z.string().optional(),
  consultationType: z.enum(["WALK_IN", "SCHEDULED", "EMERGENCY", "FOLLOW_UP", "VACCINATION_SCREENING"]).default("WALK_IN"),
  referredTo: z.string().optional(),
  followUpAt: z.coerce.date().optional(),
});
export const immunizationCreateSchema = z.object({
  studentId: z.string().min(1),
  vaccineName: z.string().trim().min(1),
  doseNumber: z.coerce.number().int().min(1).default(1),
  administeredAt: z.coerce.date(),
  facility: z.string().optional(),
  lotNumber: z.string().optional(),
  nextDoseDueAt: z.coerce.date().optional(),
  proofBlobUrl: z.string().optional(),
  notes: z.string().optional(),
});
export const referralCreateSchema = z.object({
  studentId: z.string().min(1),
  consultationId: z.string().optional(),
  referredToFacility: z.string().trim().min(1),
  referredToDoctor: z.string().optional(),
  reason: z.string().trim().min(1),
  urgency: z.enum(["NORMAL", "URGENT", "EMERGENCY"]).default("NORMAL"),
});

// Dormitory
export const dormitoryCreateSchema = z.object({
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
  gender: z.enum(["MALE", "FEMALE", "COED"]),
  address: z.string().optional(),
  capacity: z.coerce.number().int().min(1),
  monthlyRate: z.coerce.number().nonnegative(),
  securityDeposit: z.coerce.number().nonnegative().default(0),
  wardenId: z.string().optional(),
  campusId: z.string().optional(),
  isActive: z.boolean().optional(),
});
export const roomCreateSchema = z.object({
  dormitoryId: z.string().min(1),
  roomNumber: z.string().trim().min(1),
  floor: z.coerce.number().int().default(1),
  capacity: z.coerce.number().int().min(1),
  roomType: z.enum(["REGULAR", "DOUBLE", "SINGLE", "QUAD", "SUITE"]).default("REGULAR"),
  hasAircon: z.boolean().default(false),
  hasPrivateBath: z.boolean().default(false),
  monthlyRate: z.coerce.number().nonnegative().optional(),
});
export const assignmentCreateSchema = z.object({
  studentId: z.string().min(1),
  roomId: z.string().min(1),
  academicYear: z.string().regex(/^\d{4}-\d{4}$/),
  semester: z.string().min(1),
  bedNumber: z.string().optional(),
  expectedCheckOutAt: z.coerce.date().optional(),
  securityDepositPaid: z.boolean().default(false),
});
export const checkInSchema = z.object({ checkInAt: z.coerce.date().refine((d) => d.getTime() <= Date.now() + 86400000, { message: "checkInAt cannot be in the future." }).optional() });
export const checkOutSchema = z.object({ damageNotes: z.string().optional() });
export const billingGenerateSchema = z.object({
  academicYear: z.string().regex(/^\d{4}-\d{4}$/),
  semester: z.string().min(1),
  month: z.coerce.date(),
});
export const incidentCreateSchema = z.object({
  dormitoryId: z.string().min(1),
  studentId: z.string().min(1),
  occurredAt: z.coerce.date(),
  category: z.enum(["CURFEW_VIOLATION", "NOISE", "COMPLAINT", "UNAUTHORIZED_GUEST", "PROPERTY_DAMAGE", "SUBSTANCE_VIOLATION", "SAFETY_VIOLATION", "OTHER"]),
  severity: z.enum(["MINOR", "MODERATE", "SERIOUS", "CRITICAL"]).default("MINOR"),
  description: z.string().trim().min(1),
  actionTaken: z.string().optional(),
});

// Career
export const employerCreateSchema = z.object({
  name: z.string().trim().min(1),
  industry: z.string().trim().min(1),
  website: z.string().url().optional(),
  description: z.string().optional(),
  contactPersonName: z.string().trim().min(1),
  contactEmail: z.email(),
  contactPhone: z.string().optional(),
  address: z.string().optional(),
});
export const jobPostingCreateSchema = z.object({
  employerId: z.string().min(1),
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  requirements: z.string().optional(),
  location: z.string().optional(),
  employmentType: z.enum(["FULL_TIME", "PART_TIME", "INTERNSHIP", "CONTRACT", "PROJECT_BASED", "VOLUNTEER"]).default("FULL_TIME"),
  salaryRangeMin: z.coerce.number().nonnegative().optional(),
  salaryRangeMax: z.coerce.number().nonnegative().optional(),
  targetProgramsJson: z.array(z.string()).optional(),
  targetYearLevelsJson: z.array(z.coerce.number().int()).optional(),
  closesAt: z.coerce.date().optional(),
  status: z.enum(["DRAFT", "ACTIVE"]).default("ACTIVE"),
}).refine((j) => j.salaryRangeMin === undefined || j.salaryRangeMax === undefined || j.salaryRangeMin <= j.salaryRangeMax, {
  message: "salaryRangeMin must be <= salaryRangeMax.",
});
export const jobApplicationSchema = z.object({
  resumeBlobUrl: z.string().min(1),
  coverLetter: z.string().optional(),
});
export const careerEventCreateSchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().optional(),
  eventType: z.enum(["JOB_FAIR", "COMPANY_TALK", "WORKSHOP", "CAREER_ORIENTATION", "ALUMNI_PANEL", "RECRUITMENT_DRIVE", "OTHER"]),
  eventDate: z.coerce.date(),
  endDate: z.coerce.date().optional(),
  venue: z.string().optional(),
  isOnline: z.boolean().default(false),
  meetingUrl: z.string().url().optional(),
  targetProgramsJson: z.array(z.string()).optional(),
  capacity: z.coerce.number().int().positive().optional(),
});
export const placementCreateSchema = z.object({
  studentId: z.string().min(1),
  employerName: z.string().trim().min(1),
  employerId: z.string().optional(),
  jobTitle: z.string().trim().min(1),
  employmentType: z.enum(["FULL_TIME", "PART_TIME", "INTERNSHIP", "CONTRACT", "PROJECT_BASED", "VOLUNTEER"]),
  startDate: z.coerce.date(),
  endDate: z.coerce.date().optional(),
  salaryRangeMin: z.coerce.number().nonnegative().optional(),
  salaryRangeMax: z.coerce.number().nonnegative().optional(),
  isRelatedToField: z.boolean().default(true),
  isFirstJob: z.boolean().default(true),
});

// Organizations
export const orgCreateSchema = z.object({
  code: z.string().trim().regex(/^[A-Z0-9-]+$/, "Org code must be uppercase letters, numbers, hyphens."),
  name: z.string().trim().min(1),
  description: z.string().optional(),
  category: z.enum(["ACADEMIC", "CULTURAL", "RELIGIOUS", "SPORTS", "POLITICAL", "SERVICE", "SPECIAL_INTEREST", "STUDENT_GOVERNMENT", "MEDIA"]),
  adviserId: z.string().min(1),
  logoUrl: z.string().optional(),
  constitutionBlobUrl: z.string().optional(),
  academicYear: z.string().regex(/^\d{4}-\d{4}$/),
});
export const membershipCreateSchema = z.object({ orgId: z.string().min(1) });
export const eventCreateSchema = z.object({
  orgId: z.string().min(1),
  title: z.string().trim().min(1),
  description: z.string().optional(),
  eventDate: z.coerce.date(),
  endDate: z.coerce.date().optional(),
  venue: z.string().optional(),
  expectedAttendees: z.coerce.number().int().positive().optional(),
  proposalBlobUrl: z.string().optional(),
});
export const budgetCreateSchema = z.object({
  orgId: z.string().min(1),
  academicYear: z.string().regex(/^\d{4}-\d{4}$/),
  semester: z.string().min(1),
  allocatedAmount: z.coerce.number().positive(),
  notes: z.string().optional(),
});
export const transactionCreateSchema = z.object({
  budgetId: z.string().min(1),
  type: z.enum(["INCOME", "EXPENSE"]),
  amount: z.coerce.number().positive(),
  description: z.string().trim().min(1),
  receiptBlobUrl: z.string().optional(),
  transactionDate: z.coerce.date(),
}).refine((t) => t.amount < 1000 || !!t.receiptBlobUrl, {
  message: "A receipt is required for transactions of ₱1,000 or more.",
});

// Athletics
export const teamCreateSchema = z.object({
  sport: z.string().trim().min(1),
  category: z.enum(["VARSITY", "JUNIOR_VARSITY", "CLUB", "INTRAMURAL"]),
  name: z.string().trim().min(1),
  coachId: z.string().optional(),
  academicYear: z.string().regex(/^\d{4}-\d{4}$/),
});
export const teamMembershipSchema = z.object({
  teamId: z.string().min(1),
  studentId: z.string().min(1),
  position: z.string().optional(),
  jerseyNumber: z.string().optional(),
});
export const sportsEventCreateSchema = z.object({
  name: z.string().trim().min(1),
  eventType: z.enum(["LEAGUE_GAME", "TOURNAMENT", "TRYOUT", "INTERCOLLEGIATE", "NATIONAL_QUALIFIER", "OTHER"]),
  sport: z.string().trim().min(1),
  eventDate: z.coerce.date(),
  endDate: z.coerce.date().optional(),
  venue: z.string().optional(),
  organizer: z.string().optional(),
  teamsJson: z.array(z.string()).optional(),
});
export const facilityReservationSchema = z.object({
  facilityName: z.string().trim().min(1),
  reservedForOrgId: z.string().optional(),
  purpose: z.string().trim().min(1),
  startDateTime: z.coerce.date(),
  endDateTime: z.coerce.date(),
}).refine((r) => r.startDateTime < r.endDateTime, { message: "startDateTime must be before endDateTime." });

export const libraryFineBlockThreshold = FINE_THRESHOLD;

export type LibraryItemInput = z.infer<typeof libraryItemCreateSchema>;
export type BorrowingInput = z.infer<typeof borrowingCreateSchema>;
export type ConsultationInput = z.infer<typeof consultationCreateSchema>;
export type AssignmentInput = z.infer<typeof assignmentCreateSchema>;
export type JobPostingInput = z.infer<typeof jobPostingCreateSchema>;
export type OrgCreateInput = z.infer<typeof orgCreateSchema>;
export type TeamMembershipInput = z.infer<typeof teamMembershipSchema>;
