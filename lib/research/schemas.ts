import { z } from "zod";

export const ORCID_RE = /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;

export const researchCenterCreateSchema = z.object({
  code: z.string().trim().min(2),
  name: z.string().trim().min(1),
  type: z.enum(["INSTITUTIONAL_CENTER", "OF_EXCELLENCE", "CENTER_OF_DEVELOPMENT", "RESEARCH_INSTITUTE", "LABORATORY", "INNOVATION_HUB", "OTHER"]),
  departmentId: z.string().optional(),
  campusId: z.string().min(1),
  directorId: z.string().optional(),
  focusAreasJson: z.array(z.string()).default([]),
  description: z.string().trim().optional(),
  establishedAt: z.coerce.date().optional(),
});
export const researchCenterUpdateSchema = researchCenterCreateSchema.partial();

export const facultyResearchProfileSchema = z.object({
  orcidId: z.string().regex(ORCID_RE, "ORCID iD must look like 0000-0002-1825-0097.").optional(),
  googleScholarId: z.string().trim().optional(),
  scopusId: z.string().trim().optional(),
  researcherId: z.string().trim().optional(),
  expertiseJson: z.array(z.string().trim().min(1)).min(1, "At least one expertise area is required."),
  methodsJson: z.array(z.string()).optional(),
  geographicFocusJson: z.array(z.string()).optional(),
  languagesJson: z.array(z.string()).optional(),
  isAvailableForCollaboration: z.boolean().default(true),
  isAvailableAsAdviser: z.boolean().default(true),
  isAvailableAsPanelist: z.boolean().default(true),
  maxConcurrentProjects: z.coerce.number().int().min(0).default(5),
  notes: z.string().trim().optional(),
});
export type FacultyResearchProfileInput = z.infer<typeof facultyResearchProfileSchema>;

export const fundingAgencySchema = z.object({
  code: z.string().trim().min(2),
  name: z.string().trim().min(1),
  type: z.enum(["GOVERNMENT_INTERNAL", "GOVERNMENT_EXTERNAL", "INTERNATIONAL", "PRIVATE", "INDUSTRY", "UNIVERSITY_INTERNAL", "OTHER"]),
  country: z.string().trim().default("Philippines"),
  contactEmail: z.email().optional(),
  contactPhone: z.string().trim().optional(),
  website: z.string().url().optional(),
  grantTemplateJson: z.record(z.string(), z.unknown()).optional(),
});

export const researchGrantCreateSchema = z.object({
  agencyId: z.string().min(1),
  grantNumber: z.string().trim().min(3),
  title: z.string().trim().min(1),
  program: z.string().trim().optional(),
  grantType: z.enum(["SEED_GRANT", "FULL_GRANT", "RESEARCH_AND_DEVELOPMENT", "EXTENSION_GRANT", "EQUIPMENT_GRANT", "FELLOWSHIP", "TRAVEL_GRANT", "PUBLICATION_GRANT", "OTHER"]),
  totalAmount: z.coerce.number().positive("totalAmount must be > 0."),
  currency: z.string().trim().length(3).default("PHP"),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  leadCenterId: z.string().optional(),
  leadFacultyId: z.string().min(1),
  projectId: z.string().optional(),
  contractBlobUrl: z.string().optional(),
}).refine((v) => v.startDate < v.endDate, { message: "startDate must be before endDate.", path: ["endDate"] });
export type ResearchGrantCreateInput = z.infer<typeof researchGrantCreateSchema>;

export const grantDisbursementSchema = z.object({
  tranche: z.string().trim().min(1),
  amount: z.coerce.number().positive(),
  receivedAt: z.coerce.date(),
  referenceNumber: z.string().trim().optional(),
  bankAccount: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

export const grantReceiptThreshold = () => {
  const raw = Number(process.env.GRANT_RECEIPT_THRESHOLD ?? 5000);
  return Number.isFinite(raw) && raw >= 0 ? raw : 5000;
};

export const grantUtilizationSchema = z.object({
  category: z.enum(["PERSONAL_SERVICES", "MOOE_CAPITAL_OUTLAY", "TRAVEL", "HONORARIA", "CONSULTANCY", "SUPPLIES", "EQUIPMENT", "COMMUNICATION", "PUBLICATION", "PATENTING", "TRAINING", "OTHER"]),
  amount: z.coerce.number().positive("amount must be > 0."),
  description: z.string().trim().min(1),
  incurredAt: z.coerce.date(),
  receiptBlobUrl: z.string().trim().optional(),
  orNumber: z.string().trim().optional(),
  dvNumber: z.string().trim().optional(),
}).superRefine((v, ctx) => {
  if (v.amount > grantReceiptThreshold() && !v.receiptBlobUrl) {
    ctx.addIssue({ code: "custom", path: ["receiptBlobUrl"], message: `receiptBlobUrl is required for amounts above PHP ${grantReceiptThreshold()} (RECEIPT_REQUIRED).` });
  }
});

export const grantReportSchema = z.object({
  reportType: z.enum(["PROGRESS", "TECHNICAL", "INTERIM", "FINAL", "FINANCIAL", "LIQUIDATION", "EQUIPMENT_INVENTORY", "OTHER"]),
  periodStart: z.coerce.date(),
  periodEnd: z.coerce.date(),
  dueDate: z.coerce.date(),
  reportBlobUrl: z.string().optional(),
});

export const researchProjectCreateSchema = z.object({
  title: z.string().trim().min(1),
  abstract: z.string().trim().min(100, "Abstract must be at least 100 characters."),
  keywordsJson: z.array(z.string().trim().min(1)).min(3).max(10),
  researchArea: z.string().trim().min(1),
  projectType: z.enum(["BASIC_APPLIED", "DEVELOPMENT", "ACTION_RESEARCH", "EXTENSION_RESEARCH", "CONTRACT_RESEARCH", "COLLABORATIVE", "INTERNATIONAL", "CAPSTONE", "OTHER"]),
  centerId: z.string().optional(),
  leadFacultyId: z.string().min(1),
  coResearchersJson: z.array(z.object({ facultyId: z.string().optional(), externalName: z.string().optional(), role: z.string().optional(), institution: z.string().optional() })).optional(),
  departmentId: z.string().min(1),
  campusId: z.string().min(1),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  expectedOutputsJson: z.array(z.object({ type: z.string().min(1), description: z.string().optional(), quantity: z.coerce.number().min(0).optional(), deadline: z.coerce.date().optional() })).optional(),
  ethicsRequired: z.boolean().default(false),
});
export type ResearchProjectCreateInput = z.infer<typeof researchProjectCreateSchema>;

export const projectOutputSchema = z.object({
  outputType: z.enum(["PUBLICATION", "PRESENTATION", "PATENT", "UTILITY_MODEL", "INDUSTRIAL_DESIGN", "COPYRIGHT", "TRADEMARK", "POLICY_BRIEF", "TRAINING_MODULE", "PROTOTYPE", "SOFTWARE_DEPLOYMENT", "DATASET", "TECHNICAL_REPORT", "EXTENSION_OUTPUT", "OTHER"]),
  title: z.string().trim().min(1),
  description: z.string().trim().optional(),
  date: z.coerce.date().optional(),
  externalUrl: z.string().url().optional(),
  createRepositoryDraft: z.boolean().default(false),
});

const POPULATIONS = ["MINORS", "PREGNANT_WOMEN", "PRISONERS", "INDIGENOUS", "PATIENTS", "GENERAL", "FACULTY", "STUDENTS"] as const;
export const ethicsApplicationSchema = z.object({
  title: z.string().trim().min(1),
  projectId: z.string().optional(),
  submittedByType: z.enum(["FACULTY", "STUDENT", "GRADUATE_STUDENT", "EXTERNAL"]),
  submissionBlobUrl: z.string().trim().min(1, "Protocol document is required."),
  consentFormBlobUrl: z.string().trim().optional(),
  participantCount: z.coerce.number().int().positive().optional(),
  populationJson: z.array(z.enum(POPULATIONS)).min(1),
  riskLevel: z.enum(["MINIMAL", "LOW", "MODERATE", "HIGH"]).default("MINIMAL"),
  reviewType: z.enum(["EXEMPT", "EXPEDITED", "FULL_BOARD", "CONTINUING_REVIEW", "AMENDMENT"]).default("EXPEDITED"),
}).superRefine((v, ctx) => {
  if (v.reviewType === "EXEMPT" && v.riskLevel !== "MINIMAL") {
    ctx.addIssue({ code: "custom", path: ["riskLevel"], message: "EXEMPT review requires MINIMAL risk." });
  }
  if ((v.participantCount ?? 0) > 0 && !v.consentFormBlobUrl) {
    ctx.addIssue({ code: "custom", path: ["consentFormBlobUrl"], message: "Consent form is required when there are human participants." });
  }
});
export type EthicsApplicationInput = z.infer<typeof ethicsApplicationSchema>;

export const ethicsAmendmentSchema = z.object({
  description: z.string().trim().min(1),
  changeType: z.enum(["PROTOCOL_CHANGE", "CONSENT_CHANGE", "PERSONNEL_CHANGE", "SITE_CHANGE", "FUNDING_CHANGE", "OTHER"]),
  justification: z.string().trim().min(1),
  amendedDocBlobUrl: z.string().trim().min(1),
});

export const ethicsContinuingReviewSchema = z.object({
  submittedDocBlobUrl: z.string().trim().optional(),
  participantProgressUpdate: z.string().trim().optional(),
  adverseEventCount: z.coerce.number().int().min(0).default(0),
});

export const ethicsAdverseEventSchema = z.object({
  occurredAt: z.coerce.date().refine((d) => d.getTime() <= Date.now(), { message: "occurredAt cannot be in the future." }),
  severity: z.enum(["MILD", "MODERATE", "SEVERE", "LIFE_THREATENING", "DEATH"]),
  relationship: z.enum(["UNRELATED", "POSSIBLE", "PROBABLE", "DEFINITE"]),
  description: z.string().trim().min(10),
  actionTaken: z.string().trim().optional(),
  participantImpact: z.string().trim().optional(),
});

const DOI_REGEX = /^(10\.\d{4,9}\/\S+)$/i;
export const repositoryItemSchema = z.object({
  itemType: z.enum(["ARTICLE_PREPRINT", "ARTICLE_POSTPRINT", "CONFERENCE_PAPER", "THESIS", "DISSERTATION", "TECHNICAL_REPORT", "DATASET", "SOFTWARE", "MULTIMEDIA", "BOOK", "BOOK_CHAPTER", "PATENT", "OTHER"]),
  title: z.string().trim().min(1),
  abstract: z.string().trim().optional(),
  language: z.string().trim().default("English"),
  keywordsJson: z.array(z.string()).default([]),
  authorsJson: z.array(z.object({
    name: z.string().min(1),
    affiliation: z.string().optional(),
    orcid: z.string().regex(ORCID_RE).optional(),
    order: z.coerce.number().int().min(1).optional(),
    correspondingAuthor: z.boolean().optional(),
  })).min(1, "At least one author is required."),
  publisher: z.string().trim().optional(),
  publicationDate: z.coerce.date().refine((d) => d.getTime() <= Date.now(), { message: "publicationDate cannot be in the future." }),
  journalName: z.string().trim().optional(),
  volume: z.string().trim().optional(),
  issue: z.string().trim().optional(),
  pages: z.string().trim().optional(),
  issnOrIsbn: z.string().trim().optional(),
  licenseJson: z.object({
    spdx: z.string().min(1),
    url: z.string().url().optional(),
    allowsCommercial: z.boolean().optional(),
    allowsDerivatives: z.boolean().optional(),
  }).optional(),
  resourceType: z.string().trim().optional(),
  fileBlobUrl: z.string().trim().min(1),
  fileFormat: z.string().trim().min(1),
  fileSizeBytes: z.coerce.number().int().min(0),
  accessType: z.enum(["OPEN_ACCESS", "RESTRICTED", "EMBARGOED", "CLOSED_ACCESS"]).default("OPEN_ACCESS"),
  embargoUntil: z.coerce.date().optional(),
  rightsStatement: z.string().trim().optional(),
  fundingReferenceJson: z.array(z.object({ grantId: z.string().optional(), agency: z.string().optional(), awardNumber: z.string().optional() })).optional(),
  projectId: z.string().optional(),
  degreeType: z.string().trim().optional(),
  thesisId: z.string().optional(),
}).superRefine((v, ctx) => {
  if (v.accessType === "OPEN_ACCESS" && !v.licenseJson?.spdx) {
    ctx.addIssue({ code: "custom", path: ["licenseJson"], message: "licenseJson.spdx is required for OPEN_ACCESS items." });
  }
});
export const DOI_RE = DOI_REGEX;

export const ipDisclosureSchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().trim().min(10),
  ipType: z.enum(["INVENTION", "UTILITY_MODEL", "INDUSTRIAL_DESIGN", "TRADEMARK", "COPYRIGHT", "TRADE_SECRET", "PLANT_VARIETY", "LAYOUT_DESIGN", "NEW_KNOWLEDGE", "OTHER"]),
  inventorsJson: z.array(z.object({
    name: z.string().min(1),
    facultyId: z.string().optional(),
    studentId: z.string().optional(),
    department: z.string().optional(),
    contributionPercent: z.coerce.number().min(0).max(100),
  })).min(1),
  projectId: z.string().optional(),
  disclosureBlobUrl: z.string().trim().min(1),
}).superRefine((v, ctx) => {
  const sum = v.inventorsJson.reduce((a, i) => a + i.contributionPercent, 0);
  if (Math.abs(sum - 100) > 0.01) {
    ctx.addIssue({ code: "custom", path: ["inventorsJson"], message: `Inventor contribution percentages must sum to 100 (got ${sum}).` });
  }
});

export function ipSharePolicy(): { institution: number; inventors: number } {
  try {
    const raw = process.env.IP_SHARE_POLICY_JSON;
    if (raw) {
      const j = JSON.parse(raw) as { institution?: number; inventors?: number };
      if (typeof j.institution === "number" && typeof j.inventors === "number" && Math.abs(j.institution + j.inventors - 100) < 0.01) {
        return { institution: j.institution, inventors: j.inventors };
      }
    }
  } catch { /* fall through to RA 9500 default */ }
  return { institution: 60, inventors: 40 };
}

export const extensionProgramCreateSchema = z.object({
  code: z.string().trim().min(2),
  name: z.string().trim().min(1),
  description: z.string().trim().optional(),
  thematicArea: z.enum(["AGRICULTURE_FISHERIES", "HEALTH", "NUTRITION", "EDUCATION", "LITERACY", "LIVELIHOOD_ENTREPRENEURSHIP", "ENVIRONMENT_CLIMATE", "DISASTER_RISK_REDUCTION", "GOVERNANCE_CIVIC_ENGAGEMENT", "ICT_DIGITAL_LITERACY", "GENDER_YOUTH", "INDIGENOUS_PEOPLES", "TOURISM_HERITAGE", "OTHER"]),
  extensionType: z.enum(["COMMUNITY_OUTREACH", "TRAINING_CAPACITY_BUILDING", "RESEARCH_BASED_INTERVENTION", "TECHNICAL_ADVISORY", "POLICY_SUPPORT", "ADVOCACY", "OTHER"]),
  leadCenterId: z.string().optional(),
  departmentId: z.string().min(1),
  campusId: z.string().min(1),
  leadFacultyId: z.string().min(1),
  partnerBeneficiaryJson: z.array(z.object({
    type: z.enum(["LGUs", "POs", "NGOs", "Schools", "Communities"]),
    name: z.string().min(1),
    contactPerson: z.string().optional(),
    contactEmail: z.string().optional(),
    contactPhone: z.string().optional(),
  })).min(1, "At least one partner beneficiary is required."),
  targetCommunitiesJson: z.array(z.object({
    region: z.string().min(1), province: z.string().optional(), city: z.string().optional(), barangay: z.string().optional(),
    population: z.coerce.number().int().min(0).optional(), description: z.string().optional(),
  })).min(1, "At least one target community is required."),
  targetBeneficiaries: z.coerce.number().int().min(0).optional(),
  startDate: z.coerce.date(),
  endDate: z.coerce.date().optional(),
  budgetSource: z.string().trim().optional(),
  budgetAmount: z.coerce.number().min(0).optional(),
  budgetCurrency: z.string().trim().length(3).default("PHP"),
  fundingGrantId: z.string().optional(),
  sdgAlignmentJson: z.array(z.string()).optional(),
});

export const extensionActivitySchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().trim().optional(),
  activityType: z.enum(["TRAINING", "WORKSHOP", "SEMINAR", "CONSULTATION", "TECHNICAL_ASSISTANCE", "DEMONSTRATION", "FARM_VISIT", "PLANNING_MEETING", "MONITORING", "EVALUATION", "EXHIBITION", "FAIR", "OTHER"]),
  scheduledAt: z.coerce.date(),
  endAt: z.coerce.date().optional(),
  venue: z.string().trim().optional(),
  mode: z.enum(["IN_PERSON", "ONLINE", "HYBRID"]).default("IN_PERSON"),
  leadFacilitatorId: z.string().optional(),
  participantType: z.string().trim().optional(),
  participants: z.coerce.number().int().min(0).default(0),
});

export const extensionBeneficiarySchema = z.object({
  firstName: z.string().trim().min(1),
  middleName: z.string().trim().optional(),
  lastName: z.string().trim().min(1),
  sex: z.string().trim().optional(),
  birthDate: z.coerce.date().optional(),
  contactNumber: z.string().trim().optional(),
  address: z.string().trim().min(1),
  barangay: z.string().trim().optional(),
  city: z.string().trim().optional(),
  province: z.string().trim().optional(),
  region: z.string().trim().min(1),
  occupation: z.string().trim().optional(),
  householdSize: z.coerce.number().int().min(0).optional(),
  isIP: z.boolean().default(false),
  isPWD: z.boolean().default(false),
  isSeniorCitizen: z.boolean().default(false),
  is4Ps: z.boolean().default(false),
  educationLevel: z.string().trim().optional(),
  incomeBracket: z.string().trim().optional(),
  consentObtainedAt: z.coerce.date().optional(),
  consentFormBlobUrl: z.string().trim().optional(),
}).superRefine((v, ctx) => {
  if (!v.consentObtainedAt || !v.consentFormBlobUrl) {
    ctx.addIssue({ code: "custom", path: ["consentFormBlobUrl"], message: "DPA consent (consentObtainedAt + consentFormBlobUrl) is mandatory (CONSENT_REQUIRED)." });
  }
});

export const impactAssessmentSchema = z.object({
  assessmentType: z.enum(["BASELINE", "MIDTERM", "ENDLINE", "IMPACT_EVALUATION", "EX_POST", "SOCIO_ECONOMIC", "OTHER"]),
  assessmentDate: z.coerce.date(),
  assessorName: z.string().trim().min(1),
  methodology: z.string().trim().min(1),
  sampleSize: z.coerce.number().int().min(0).optional(),
  findingsJson: z.record(z.string(), z.unknown()),
  recommendationsJson: z.array(z.string()).optional(),
  reportBlobUrl: z.string().optional(),
});

export const facultyDevGrantSchema = z.object({
  grantType: z.enum(["SCHOLARSHIP_MASTERS", "SCHOLARSHIP_DOCTORATE", "STUDY_LEAVE", "SABBATICAL", "SHORT_TERM_TRAINING", "CONFERENCE_TRAVEL", "EXCHANGE_PROGRAM", "RESEARCH_VISIT", "OTHER"]),
  title: z.string().trim().min(1),
  description: z.string().trim().optional(),
  fundingAgency: z.string().trim().optional(),
  amount: z.coerce.number().min(0).optional(),
  currency: z.string().trim().length(3).default("PHP"),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  applicationBlobUrl: z.string().trim().min(1),
}).refine((v) => v.startDate < v.endDate, { message: "startDate must be before endDate.", path: ["endDate"] });

export const publicationIncentiveSchema = z.object({
  repositoryItemId: z.string().optional(),
  title: z.string().trim().min(1),
  venue: z.string().trim().min(1),
  publicationDate: z.coerce.date().refine((d) => d.getTime() <= Date.now(), { message: "publicationDate cannot be in the future." }),
  doi: z.string().trim().regex(DOI_REGEX, "DOI must look like 10.xxxx/…").optional(),
  indexingBody: z.string().trim().optional(),
  quartile: z.enum(["Q1", "Q2", "Q3", "Q4"]).optional(),
  impactFactor: z.coerce.number().min(0).optional(),
  correspondingAuthor: z.boolean().default(false),
  primaryAuthor: z.boolean().default(false),
  authorPosition: z.string().trim().optional(),
  incentiveCategory: z.string().trim().min(1),
  proofBlobUrl: z.string().trim().optional(),
});

export const knowledgeArticleSchema = z.object({
  title: z.string().trim().min(1),
  summary: z.string().trim().optional(),
  content: z.string().trim().min(1),
  category: z.enum(["POLICY", "PROCEDURE", "GUIDELINE", "FAQ", "BEST_PRACTICE", "TEMPLATE", "FORM", "TRAINING_MATERIAL", "MEMORANDUM", "ANNOUNCEMENT", "OTHER"]),
  tagsJson: z.array(z.string()).default([]),
  ownerDepartmentId: z.string().optional(),
  visibility: z.enum(["PUBLIC", "INSTITUTION", "DEPARTMENT", "RESTRICTED", "ADMIN_ONLY"]).default("INSTITUTION"),
  reviewCycleMonths: z.coerce.number().int().min(1).optional(),
  attachmentsJson: z.array(z.string()).optional(),
});

export const policyDocumentSchema = z.object({
  code: z.string().trim().min(2),
  title: z.string().trim().min(1),
  documentNumber: z.string().trim().min(1),
  category: z.enum(["ACADEMIC", "STUDENT_AFFAIRS", "HR_FACULTY", "FINANCE", "PROCUREMENT", "ICT_DATA_SECURITY", "RESEARCH", "EXTENSION", "INTELLECTUAL_PROPERTY", "ACCREDITATION", "GOVERNANCE", "OTHER"]),
  summary: z.string().trim().optional(),
  content: z.string().trim().min(1),
  effectiveDate: z.coerce.date(),
  expiryDate: z.coerce.date().optional(),
  approvingBody: z.string().trim().min(1),
  resolutionNumber: z.string().trim().optional(),
  fullTextBlobUrl: z.string().optional(),
  keywordsJson: z.array(z.string()).optional(),
  nextReviewAt: z.coerce.date().optional(),
});

export const documentControlRecordSchema = z.object({
  documentType: z.enum(["PROCEDURE", "WORK_INSTRUCTION", "FORM", "TEMPLATE", "MANUAL", "SPECIFICATION", "STANDARD", "OTHER"]),
  title: z.string().trim().min(1),
  version: z.string().trim().min(1),
  ownerDepartmentId: z.string().optional(),
  effectiveDate: z.coerce.date(),
  nextReviewDate: z.coerce.date().optional(),
  blobUrl: z.string().trim().min(1),
  changeSummary: z.string().trim().optional(),
  distributionJson: z.array(z.string()).optional(),
  supersedesId: z.string().optional(),
});
