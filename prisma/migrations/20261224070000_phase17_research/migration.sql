-- CreateEnum
CREATE TYPE "ResearchCenterType" AS ENUM ('INSTITUTIONAL_CENTER', 'OF_EXCELLENCE', 'CENTER_OF_DEVELOPMENT', 'RESEARCH_INSTITUTE', 'LABORATORY', 'INNOVATION_HUB', 'OTHER');

-- CreateEnum
CREATE TYPE "FundingAgencyType" AS ENUM ('GOVERNMENT_INTERNAL', 'GOVERNMENT_EXTERNAL', 'INTERNATIONAL', 'PRIVATE', 'INDUSTRY', 'UNIVERSITY_INTERNAL', 'OTHER');

-- CreateEnum
CREATE TYPE "GrantType" AS ENUM ('SEED_GRANT', 'FULL_GRANT', 'RESEARCH_AND_DEVELOPMENT', 'EXTENSION_GRANT', 'EQUIPMENT_GRANT', 'FELLOWSHIP', 'TRAVEL_GRANT', 'PUBLICATION_GRANT', 'OTHER');

-- CreateEnum
CREATE TYPE "ResearchGrantStatus" AS ENUM ('PROPOSAL', 'SUBMITTED', 'APPROVED', 'ACTIVE', 'EXTENDED', 'COMPLETED', 'TERMINATED', 'SUSPENDED', 'CLOSED');

-- CreateEnum
CREATE TYPE "UtilizationCategory" AS ENUM ('PERSONAL_SERVICES', 'MOOE_CAPITAL_OUTLAY', 'TRAVEL', 'HONORARIA', 'CONSULTANCY', 'SUPPLIES', 'EQUIPMENT', 'COMMUNICATION', 'PUBLICATION', 'PATENTING', 'TRAINING', 'OTHER');

-- CreateEnum
CREATE TYPE "UtilizationStatus" AS ENUM ('SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'LIQUIDATED');

-- CreateEnum
CREATE TYPE "GrantReportType" AS ENUM ('PROGRESS', 'TECHNICAL', 'INTERIM', 'FINAL', 'FINANCIAL', 'LIQUIDATION', 'EQUIPMENT_INVENTORY', 'OTHER');

-- CreateEnum
CREATE TYPE "GrantReportStatus" AS ENUM ('PENDING', 'SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED', 'REVISION_REQUIRED', 'REJECTED', 'LATE');

-- CreateEnum
CREATE TYPE "ProjectType" AS ENUM ('BASIC_APPLIED', 'DEVELOPMENT', 'ACTION_RESEARCH', 'EXTENSION_RESEARCH', 'CONTRACT_RESEARCH', 'COLLABORATIVE', 'INTERNATIONAL', 'CAPSTONE', 'OTHER');

-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('PROPOSAL', 'APPROVED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'TERMINATED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RiskLevel" AS ENUM ('MINIMAL', 'LOW', 'MODERATE', 'HIGH');

-- CreateEnum
CREATE TYPE "ReviewType2" AS ENUM ('EXEMPT', 'EXPEDITED', 'FULL_BOARD', 'CONTINUING_REVIEW', 'AMENDMENT');

-- CreateEnum
CREATE TYPE "EthicsReviewStatus" AS ENUM ('SUBMITTED', 'SCREENED', 'SCREENING_DEFERRED', 'ASSIGNED', 'UNDER_REVIEW', 'MEETING_SCHEDULED', 'DECISION_PENDING', 'APPROVED', 'APPROVED_WITH_CONDITIONS', 'DEFERRED', 'REJECTED', 'SUSPENDED', 'TERMINATED', 'EXPIRED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "EthicsDecision" AS ENUM ('APPROVE', 'APPROVE_WITH_CONDITIONS', 'DEFER', 'REJECT', 'SUSPEND', 'TERMINATE', 'WITHDRAW');

-- CreateEnum
CREATE TYPE "AmendmentChangeType" AS ENUM ('PROTOCOL_CHANGE', 'CONSENT_CHANGE', 'PERSONNEL_CHANGE', 'SITE_CHANGE', 'FUNDING_CHANGE', 'OTHER');

-- CreateEnum
CREATE TYPE "AdverseEventSeverity" AS ENUM ('MILD', 'MODERATE', 'SEVERE', 'LIFE_THREATENING', 'DEATH');

-- CreateEnum
CREATE TYPE "AdverseEventRelationship" AS ENUM ('UNRELATED', 'POSSIBLE', 'PROBABLE', 'DEFINITE');

-- CreateEnum
CREATE TYPE "RepositoryItemType" AS ENUM ('ARTICLE_PREPRINT', 'ARTICLE_POSTPRINT', 'CONFERENCE_PAPER', 'THESIS', 'DISSERTATION', 'TECHNICAL_REPORT', 'DATASET', 'SOFTWARE', 'MULTIMEDIA', 'BOOK', 'BOOK_CHAPTER', 'PATENT', 'OTHER');

-- CreateEnum
CREATE TYPE "RepositoryAccessType" AS ENUM ('OPEN_ACCESS', 'RESTRICTED', 'EMBARGOED', 'CLOSED_ACCESS');

-- CreateEnum
CREATE TYPE "RepositoryItemStatus" AS ENUM ('PENDING_REVIEW', 'UNDER_REVIEW', 'APPROVED', 'PUBLISHED', 'REJECTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "DoiStatus" AS ENUM ('NOT_REQUESTED', 'REQUESTED', 'MINTED', 'FAILED');

-- CreateEnum
CREATE TYPE "OutputType" AS ENUM ('PUBLICATION', 'PRESENTATION', 'PATENT', 'UTILITY_MODEL', 'INDUSTRIAL_DESIGN', 'COPYRIGHT', 'TRADEMARK', 'POLICY_BRIEF', 'TRAINING_MODULE', 'PROTOTYPE', 'SOFTWARE_DEPLOYMENT', 'DATASET', 'TECHNICAL_REPORT', 'EXTENSION_OUTPUT', 'OTHER');

-- CreateEnum
CREATE TYPE "IPType" AS ENUM ('INVENTION', 'UTILITY_MODEL', 'INDUSTRIAL_DESIGN', 'TRADEMARK', 'COPYRIGHT', 'TRADE_SECRET', 'PLANT_VARIETY', 'LAYOUT_DESIGN', 'NEW_KNOWLEDGE', 'OTHER');

-- CreateEnum
CREATE TYPE "IPDisclosureStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'UNDER_TTC_REVIEW', 'RETURNED_FOR_INFO', 'APPROVED_FOR_PROTECTION', 'APPROVED_FOR_PUBLICATION', 'REJECTED', 'RELEASED_TO_INVENTORS');

-- CreateEnum
CREATE TYPE "IPProtectionStrategy" AS ENUM ('UNDECIDED', 'FILE_PATENT', 'FILE_UTILITY_MODEL', 'FILE_INDUSTRIAL_DESIGN', 'FILE_TRADEMARK', 'COPYRIGHT_REGISTRATION', 'TRADE_SECRET', 'PUBLISH_AS_PRIOR_ART', 'OPEN_SOURCE', 'RELEASE_TO_INVENTORS');

-- CreateEnum
CREATE TYPE "AssessmentLevel" AS ENUM ('UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'VERY_HIGH');

-- CreateEnum
CREATE TYPE "IPProtectionType" AS ENUM ('INVENTION_PATENT', 'UTILITY_MODEL', 'INDUSTRIAL_DESIGN', 'TRADEMARK', 'COPYRIGHT', 'PLANT_VARIETY', 'TRADE_SECRET', 'PCT_APPLICATION', 'OTHER');

-- CreateEnum
CREATE TYPE "IPApplicationStatus" AS ENUM ('DRAFTING', 'FILED', 'PROSECUTION_ONGOING', 'PUBLISHED', 'GRANTED', 'REJECTED', 'ABANDONED', 'LAPSED', 'RENEWED', 'OPPOSITION_PENDING');

-- CreateEnum
CREATE TYPE "LicenseType" AS ENUM ('EXCLUSIVE', 'NON_EXCLUSIVE', 'SOLE', 'CO_OWNERSHIP', 'ASSIGNMENT', 'OPTION', 'SPIN_OFF', 'OTHER');

-- CreateEnum
CREATE TYPE "CommercializationStatus" AS ENUM ('NEGOTIATION', 'ACTIVE', 'SUSPENDED', 'TERMINATED', 'EXPIRED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "ExtensionThematicArea" AS ENUM ('AGRICULTURE_FISHERIES', 'HEALTH', 'NUTRITION', 'EDUCATION', 'LITERACY', 'LIVELIHOOD_ENTREPRENEURSHIP', 'ENVIRONMENT_CLIMATE', 'DISASTER_RISK_REDUCTION', 'GOVERNANCE_CIVIC_ENGAGEMENT', 'ICT_DIGITAL_LITERACY', 'GENDER_YOUTH', 'INDIGENOUS_PEOPLES', 'TOURISM_HERITAGE', 'OTHER');

-- CreateEnum
CREATE TYPE "ExtensionType" AS ENUM ('COMMUNITY_OUTREACH', 'TRAINING_CAPACITY_BUILDING', 'RESEARCH_BASED_INTERVENTION', 'TECHNICAL_ADVISORY', 'POLICY_SUPPORT', 'ADVOCACY', 'OTHER');

-- CreateEnum
CREATE TYPE "ExtensionProgramStatus" AS ENUM ('PLANNED', 'APPROVED', 'ACTIVE', 'MONITORING', 'COMPLETED', 'EVALUATED', 'TERMINATED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ExtensionActivityType" AS ENUM ('TRAINING', 'WORKSHOP', 'SEMINAR', 'CONSULTATION', 'TECHNICAL_ASSISTANCE', 'DEMONSTRATION', 'FARM_VISIT', 'PLANNING_MEETING', 'MONITORING', 'EVALUATION', 'EXHIBITION', 'FAIR', 'OTHER');

-- CreateEnum
CREATE TYPE "ExtensionMode" AS ENUM ('IN_PERSON', 'ONLINE', 'HYBRID');

-- CreateEnum
CREATE TYPE "ExtensionActivityStatus" AS ENUM ('PLANNED', 'CONFIRMED', 'ONGOING', 'COMPLETED', 'CANCELLED', 'RESCHEDULED');

-- CreateEnum
CREATE TYPE "ImpactAssessmentType" AS ENUM ('BASELINE', 'MIDTERM', 'ENDLINE', 'IMPACT_EVALUATION', 'EX_POST', 'SOCIO_ECONOMIC', 'OTHER');

-- CreateEnum
CREATE TYPE "FacultyDevGrantType" AS ENUM ('SCHOLARSHIP_MASTERS', 'SCHOLARSHIP_DOCTORATE', 'STUDY_LEAVE', 'SABBATICAL', 'SHORT_TERM_TRAINING', 'CONFERENCE_TRAVEL', 'EXCHANGE_PROGRAM', 'RESEARCH_VISIT', 'OTHER');

-- CreateEnum
CREATE TYPE "FacultyDevStatus" AS ENUM ('PENDING', 'APPROVED', 'ACTIVE', 'COMPLETED', 'TERMINATED', 'DECLINED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "IncentiveStatus" AS ENUM ('PENDING', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "KnowledgeCategory" AS ENUM ('POLICY', 'PROCEDURE', 'GUIDELINE', 'FAQ', 'BEST_PRACTICE', 'TEMPLATE', 'FORM', 'TRAINING_MATERIAL', 'MEMORANDUM', 'ANNOUNCEMENT', 'OTHER');

-- CreateEnum
CREATE TYPE "KnowledgeVisibility" AS ENUM ('PUBLIC', 'INSTITUTION', 'DEPARTMENT', 'RESTRICTED', 'ADMIN_ONLY');

-- CreateEnum
CREATE TYPE "KnowledgeStatus" AS ENUM ('DRAFT', 'UNDER_REVIEW', 'APPROVED', 'PUBLISHED', 'ARCHIVED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "PolicyCategory" AS ENUM ('ACADEMIC', 'STUDENT_AFFAIRS', 'HR_FACULTY', 'FINANCE', 'PROCUREMENT', 'ICT_DATA_SECURITY', 'RESEARCH', 'EXTENSION', 'INTELLECTUAL_PROPERTY', 'ACCREDITATION', 'GOVERNANCE', 'OTHER');

-- CreateEnum
CREATE TYPE "PolicyStatus" AS ENUM ('DRAFT', 'FOR_CONSULTATION', 'APPROVED', 'ACTIVE', 'AMENDED', 'SUSPENDED', 'REPEALED');

-- CreateEnum
CREATE TYPE "ControlledDocumentType" AS ENUM ('PROCEDURE', 'WORK_INSTRUCTION', 'FORM', 'TEMPLATE', 'MANUAL', 'SPECIFICATION', 'STANDARD', 'OTHER');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ChedSubmissionType" ADD VALUE 'CHED_RESEARCH_REPORT';
ALTER TYPE "ChedSubmissionType" ADD VALUE 'CHED_EXTENSION_REPORT';

-- AlterEnum
ALTER TYPE "PaymentMethod" ADD VALUE 'PUBLICATION_INCENTIVE';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Role" ADD VALUE 'RESEARCH_DIRECTOR';
ALTER TYPE "Role" ADD VALUE 'EXTENSION_DIRECTOR';
ALTER TYPE "Role" ADD VALUE 'IRB_CHAIR';
ALTER TYPE "Role" ADD VALUE 'IRB_MEMBER';
ALTER TYPE "Role" ADD VALUE 'TECHNOLOGY_TRANSFER_OFFICER';
ALTER TYPE "Role" ADD VALUE 'KNOWLEDGE_MANAGER';
ALTER TYPE "Role" ADD VALUE 'REPOSITORY_LIBRARIAN';

-- AlterTable
ALTER TABLE "Faculty" ADD COLUMN     "isIRBChair" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isIRBMember" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isResearchFaculty" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "GraduateProgram" ADD COLUMN     "irbPrerequisiteProgramsJson" JSONB;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "facultyId" TEXT;

-- CreateTable
CREATE TABLE "ResearchCenter" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "ResearchCenterType" NOT NULL,
    "departmentId" TEXT,
    "campusId" TEXT NOT NULL,
    "directorId" TEXT,
    "focusAreasJson" JSONB NOT NULL,
    "description" TEXT,
    "establishedAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResearchCenter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FacultyResearchProfile" (
    "id" TEXT NOT NULL,
    "facultyId" TEXT NOT NULL,
    "orcidId" TEXT,
    "googleScholarId" TEXT,
    "scopusId" TEXT,
    "researchgateUrl" TEXT,
    "researcherId" TEXT,
    "expertiseJson" JSONB NOT NULL,
    "methodsJson" JSONB,
    "geographicFocusJson" JSONB,
    "languagesJson" JSONB,
    "hIndex" INTEGER,
    "totalCitations" INTEGER,
    "totalPublications" INTEGER NOT NULL DEFAULT 0,
    "lastSyncedAt" TIMESTAMP(3),
    "isAvailableForCollaboration" BOOLEAN NOT NULL DEFAULT true,
    "isAvailableAsAdviser" BOOLEAN NOT NULL DEFAULT true,
    "isAvailableAsPanelist" BOOLEAN NOT NULL DEFAULT true,
    "maxConcurrentProjects" INTEGER NOT NULL DEFAULT 5,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FacultyResearchProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FundingAgency" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "FundingAgencyType" NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'Philippines',
    "contactEmail" TEXT,
    "contactPhone" TEXT,
    "website" TEXT,
    "grantTemplateJson" JSONB,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FundingAgency_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResearchGrant" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "grantNumber" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "program" TEXT,
    "grantType" "GrantType" NOT NULL,
    "totalAmount" DECIMAL(14,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'PHP',
    "releasedAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "utilizedAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "remainingAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "extensionUntil" TIMESTAMP(3),
    "status" "ResearchGrantStatus" NOT NULL DEFAULT 'PROPOSAL',
    "leadCenterId" TEXT,
    "leadFacultyId" TEXT NOT NULL,
    "projectId" TEXT,
    "contractBlobUrl" TEXT,
    "signedContractAt" TIMESTAMP(3),
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResearchGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GrantDisbursement" (
    "id" TEXT NOT NULL,
    "grantId" TEXT NOT NULL,
    "tranche" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "referenceNumber" TEXT,
    "bankAccount" TEXT,
    "notes" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GrantDisbursement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GrantUtilization" (
    "id" TEXT NOT NULL,
    "grantId" TEXT NOT NULL,
    "category" "UtilizationCategory" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "description" TEXT NOT NULL,
    "incurredAt" TIMESTAMP(3) NOT NULL,
    "receiptBlobUrl" TEXT,
    "orNumber" TEXT,
    "dvNumber" TEXT,
    "status" "UtilizationStatus" NOT NULL DEFAULT 'SUBMITTED',
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GrantUtilization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GrantReport" (
    "id" TEXT NOT NULL,
    "grantId" TEXT NOT NULL,
    "reportType" "GrantReportType" NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "submittedById" TEXT,
    "reportBlobUrl" TEXT,
    "status" "GrantReportStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewerNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GrantReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResearchProject" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "abstract" TEXT NOT NULL,
    "keywordsJson" JSONB NOT NULL,
    "researchArea" TEXT NOT NULL,
    "projectType" "ProjectType" NOT NULL,
    "status" "ProjectStatus" NOT NULL DEFAULT 'PROPOSAL',
    "centerId" TEXT,
    "leadFacultyId" TEXT NOT NULL,
    "coResearchersJson" JSONB,
    "departmentId" TEXT NOT NULL,
    "campusId" TEXT NOT NULL,
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "actualEndDate" TIMESTAMP(3),
    "expectedOutputsJson" JSONB,
    "actualOutputsJson" JSONB,
    "ethicsRequired" BOOLEAN NOT NULL DEFAULT false,
    "ethicsApprovalId" TEXT,
    "ipDisclosures" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResearchProject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EthicsReviewApplication" (
    "id" TEXT NOT NULL,
    "protocolNumber" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "projectId" TEXT,
    "submittedById" TEXT NOT NULL,
    "submittedByType" TEXT NOT NULL,
    "submissionBlobUrl" TEXT NOT NULL,
    "consentFormBlobUrl" TEXT,
    "participantCount" INTEGER,
    "populationJson" JSONB NOT NULL,
    "riskLevel" "RiskLevel" NOT NULL DEFAULT 'MINIMAL',
    "reviewType" "ReviewType2" NOT NULL DEFAULT 'EXPEDITED',
    "status" "EthicsReviewStatus" NOT NULL DEFAULT 'SUBMITTED',
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "screenedAt" TIMESTAMP(3),
    "screenedById" TEXT,
    "screeningNotes" TEXT,
    "assignedReviewersJson" JSONB,
    "primaryReviewerId" TEXT,
    "meetingScheduledAt" TIMESTAMP(3),
    "meetingNotes" TEXT,
    "decision" "EthicsDecision",
    "decisionDate" TIMESTAMP(3),
    "decisionById" TEXT,
    "conditions" TEXT,
    "approvalValidUntil" TIMESTAMP(3),
    "annualReviewDueAt" TIMESTAMP(3),
    "lastAnnualReviewAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "amendmentsCount" INTEGER NOT NULL DEFAULT 0,
    "continuingReviews" INTEGER NOT NULL DEFAULT 0,
    "adverseEvents" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EthicsReviewApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EthicsAmendment" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "amendmentNumber" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "changeType" "AmendmentChangeType" NOT NULL,
    "justification" TEXT NOT NULL,
    "amendedDocBlobUrl" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decision" "EthicsDecision",
    "decisionDate" TIMESTAMP(3),
    "decisionNotes" TEXT,

    CONSTRAINT "EthicsAmendment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EthicsContinuingReview" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "reviewNumber" INTEGER NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "submittedDocBlobUrl" TEXT,
    "participantProgressUpdate" TEXT,
    "adverseEventCount" INTEGER NOT NULL DEFAULT 0,
    "decision" "EthicsDecision",
    "decisionDate" TIMESTAMP(3),
    "decisionNotes" TEXT,
    "nextReviewDueAt" TIMESTAMP(3),

    CONSTRAINT "EthicsContinuingReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EthicsAdverseEvent" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "reportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reportedById" TEXT NOT NULL,
    "severity" "AdverseEventSeverity" NOT NULL,
    "relationship" "AdverseEventRelationship" NOT NULL,
    "description" TEXT NOT NULL,
    "actionTaken" TEXT,
    "participantImpact" TEXT,
    "reportedToBoardAt" TIMESTAMP(3),
    "boardResponse" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolutionNotes" TEXT,

    CONSTRAINT "EthicsAdverseEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RepositoryItem" (
    "id" TEXT NOT NULL,
    "itemType" "RepositoryItemType" NOT NULL,
    "title" TEXT NOT NULL,
    "abstract" TEXT,
    "language" TEXT NOT NULL DEFAULT 'English',
    "keywordsJson" JSONB NOT NULL,
    "authorsJson" JSONB NOT NULL,
    "publisher" TEXT,
    "publicationDate" TIMESTAMP(3) NOT NULL,
    "journalName" TEXT,
    "volume" TEXT,
    "issue" TEXT,
    "pages" TEXT,
    "issnOrIsbn" TEXT,
    "doi" TEXT,
    "doiStatus" "DoiStatus" NOT NULL DEFAULT 'NOT_REQUESTED',
    "doiMintedAt" TIMESTAMP(3),
    "doiProvider" TEXT,
    "handleUrl" TEXT,
    "licenseJson" JSONB,
    "resourceType" TEXT,
    "fileBlobUrl" TEXT NOT NULL,
    "fileFormat" TEXT NOT NULL,
    "fileSizeBytes" INTEGER NOT NULL,
    "accessType" "RepositoryAccessType" NOT NULL DEFAULT 'OPEN_ACCESS',
    "embargoUntil" TIMESTAMP(3),
    "rightsStatement" TEXT,
    "fundingReferenceJson" JSONB,
    "projectId" TEXT,
    "degreeGrantor" TEXT,
    "degreeType" TEXT,
    "thesisId" TEXT,
    "submittedById" TEXT NOT NULL,
    "submittedByType" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "RepositoryItemStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewerNotes" TEXT,
    "publishedAt" TIMESTAMP(3),
    "downloads" INTEGER NOT NULL DEFAULT 0,
    "views" INTEGER NOT NULL DEFAULT 0,
    "citations" INTEGER NOT NULL DEFAULT 0,
    "metadataQualityScore" DOUBLE PRECISION,
    "oaiIdentifier" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RepositoryItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RepositoryFile" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "blobUrl" TEXT NOT NULL,
    "blobKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "accessType" "RepositoryAccessType" NOT NULL DEFAULT 'OPEN_ACCESS',
    "embargoUntil" TIMESTAMP(3),
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RepositoryFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResearchOutput" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "outputType" "OutputType" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "date" TIMESTAMP(3) NOT NULL,
    "repositoryItemId" TEXT,
    "ipDisclosureId" TEXT,
    "externalUrl" TEXT,
    "metadataJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResearchOutput_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IPDisclosure" (
    "id" TEXT NOT NULL,
    "disclosureNumber" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "ipType" "IPType" NOT NULL,
    "inventorsJson" JSONB NOT NULL,
    "projectId" TEXT,
    "disclosureBlobUrl" TEXT NOT NULL,
    "status" "IPDisclosureStatus" NOT NULL DEFAULT 'DRAFT',
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedById" TEXT NOT NULL,
    "ttcReviewerId" TEXT,
    "ttcReviewedAt" TIMESTAMP(3),
    "ttcNotes" TEXT,
    "priorArtSearchJson" JSONB,
    "commercialPotential" "AssessmentLevel" NOT NULL DEFAULT 'UNKNOWN',
    "protectionStrategy" "IPProtectionStrategy" NOT NULL DEFAULT 'UNDECIDED',
    "disclosuresPublic" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IPDisclosure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IPApplication" (
    "id" TEXT NOT NULL,
    "disclosureId" TEXT NOT NULL,
    "applicationType" "IPProtectionType" NOT NULL,
    "applicationNumber" TEXT,
    "filingDate" TIMESTAMP(3),
    "publicationDate" TIMESTAMP(3),
    "grantDate" TIMESTAMP(3),
    "grantNumber" TEXT,
    "jurisdiction" TEXT NOT NULL DEFAULT 'PH',
    "status" "IPApplicationStatus" NOT NULL DEFAULT 'DRAFTING',
    "attorneyFirm" TEXT,
    "attorneyReference" TEXT,
    "costToDate" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "costCurrency" TEXT NOT NULL DEFAULT 'PHP',
    "renewalDueAt" TIMESTAMP(3),
    "nextActionDueAt" TIMESTAMP(3),
    "nextActionDescription" TEXT,
    "attachmentsJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IPApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IPCommercialization" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "licenseType" "LicenseType" NOT NULL,
    "licenseeName" TEXT NOT NULL,
    "licenseeOrg" TEXT,
    "agreementDate" TIMESTAMP(3) NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "effectiveUntil" TIMESTAMP(3),
    "territory" TEXT NOT NULL DEFAULT 'Philippines',
    "royaltyRate" DECIMAL(5,2),
    "upfrontFee" DECIMAL(14,2),
    "milestoneJson" JSONB,
    "totalRevenueToDate" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "institutionSharePercent" DECIMAL(5,2) NOT NULL DEFAULT 60,
    "inventorsSharePercent" DECIMAL(5,2) NOT NULL DEFAULT 40,
    "institutionShareAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "inventorsShareAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "sharesDistributed" BOOLEAN NOT NULL DEFAULT false,
    "agreementBlobUrl" TEXT,
    "status" "CommercializationStatus" NOT NULL DEFAULT 'NEGOTIATION',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IPCommercialization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExtensionProgram" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "thematicArea" "ExtensionThematicArea" NOT NULL,
    "extensionType" "ExtensionType" NOT NULL,
    "leadCenterId" TEXT,
    "departmentId" TEXT NOT NULL,
    "campusId" TEXT NOT NULL,
    "leadFacultyId" TEXT NOT NULL,
    "partnerBeneficiaryJson" JSONB NOT NULL,
    "targetCommunitiesJson" JSONB NOT NULL,
    "targetBeneficiaries" INTEGER,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "actualEndDate" TIMESTAMP(3),
    "status" "ExtensionProgramStatus" NOT NULL DEFAULT 'PLANNED',
    "budgetSource" TEXT,
    "budgetAmount" DECIMAL(14,2),
    "budgetCurrency" TEXT NOT NULL DEFAULT 'PHP',
    "fundingGrantId" TEXT,
    "impactSummary" TEXT,
    "outputsJson" JSONB,
    "sdgAlignmentJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExtensionProgram_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExtensionActivity" (
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "activityCode" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "activityType" "ExtensionActivityType" NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3),
    "venue" TEXT,
    "mode" "ExtensionMode" NOT NULL DEFAULT 'IN_PERSON',
    "leadFacilitatorId" TEXT,
    "coFacilitatorsJson" JSONB,
    "participants" INTEGER NOT NULL DEFAULT 0,
    "participantType" TEXT,
    "materialsBlobUrl" TEXT,
    "attendanceSheetBlobUrl" TEXT,
    "reportBlobUrl" TEXT,
    "photoBlobUrlsJson" JSONB,
    "status" "ExtensionActivityStatus" NOT NULL DEFAULT 'PLANNED',
    "postActivityReport" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExtensionActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExtensionBeneficiary" (
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "externalId" TEXT,
    "firstName" TEXT NOT NULL,
    "middleName" TEXT,
    "lastName" TEXT NOT NULL,
    "sex" TEXT,
    "birthDate" TIMESTAMP(3),
    "contactNumber" TEXT,
    "address" TEXT NOT NULL,
    "barangay" TEXT,
    "city" TEXT,
    "province" TEXT,
    "region" TEXT NOT NULL,
    "occupation" TEXT,
    "householdSize" INTEGER,
    "isIP" BOOLEAN NOT NULL DEFAULT false,
    "isPWD" BOOLEAN NOT NULL DEFAULT false,
    "isSeniorCitizen" BOOLEAN NOT NULL DEFAULT false,
    "is4Ps" BOOLEAN NOT NULL DEFAULT false,
    "educationLevel" TEXT,
    "incomeBracket" TEXT,
    "initialAssessmentJson" JSONB,
    "finalAssessmentJson" JSONB,
    "consentObtainedAt" TIMESTAMP(3),
    "consentFormBlobUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExtensionBeneficiary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExtensionBeneficiaryAttendance" (
    "id" TEXT NOT NULL,
    "activityId" TEXT NOT NULL,
    "beneficiaryId" TEXT NOT NULL,
    "attended" BOOLEAN NOT NULL DEFAULT false,
    "attendedAt" TIMESTAMP(3),
    "feedback" TEXT,
    "satisfactionScore" INTEGER,

    CONSTRAINT "ExtensionBeneficiaryAttendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExtensionImpactAssessment" (
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "assessmentType" "ImpactAssessmentType" NOT NULL,
    "assessmentDate" TIMESTAMP(3) NOT NULL,
    "assessorName" TEXT NOT NULL,
    "methodology" TEXT NOT NULL,
    "sampleSize" INTEGER,
    "findingsJson" JSONB NOT NULL,
    "recommendationsJson" JSONB,
    "reportBlobUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExtensionImpactAssessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FacultyDevelopmentGrant" (
    "id" TEXT NOT NULL,
    "facultyId" TEXT NOT NULL,
    "grantType" "FacultyDevGrantType" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "fundingAgency" TEXT,
    "amount" DECIMAL(14,2),
    "currency" TEXT NOT NULL DEFAULT 'PHP',
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "status" "FacultyDevStatus" NOT NULL DEFAULT 'PENDING',
    "applicationBlobUrl" TEXT NOT NULL,
    "approvalBlobUrl" TEXT,
    "progressReportsJson" JSONB,
    "finalReportBlobUrl" TEXT,
    "obligationsJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FacultyDevelopmentGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicationIncentive" (
    "id" TEXT NOT NULL,
    "facultyId" TEXT NOT NULL,
    "repositoryItemId" TEXT,
    "title" TEXT NOT NULL,
    "venue" TEXT NOT NULL,
    "publicationDate" TIMESTAMP(3) NOT NULL,
    "doi" TEXT,
    "indexingBody" TEXT,
    "quartile" TEXT,
    "impactFactor" DOUBLE PRECISION,
    "correspondingAuthor" BOOLEAN NOT NULL DEFAULT false,
    "primaryAuthor" BOOLEAN NOT NULL DEFAULT false,
    "authorPosition" TEXT,
    "incentiveCategory" TEXT NOT NULL,
    "incentiveAmount" DECIMAL(12,2),
    "status" "IncentiveStatus" NOT NULL DEFAULT 'PENDING',
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "approvalNotes" TEXT,
    "paidAt" TIMESTAMP(3),
    "paymentReference" TEXT,
    "proofBlobUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PublicationIncentive_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnowledgeArticle" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "content" TEXT NOT NULL,
    "category" "KnowledgeCategory" NOT NULL,
    "tagsJson" JSONB NOT NULL,
    "authorId" TEXT NOT NULL,
    "ownerDepartmentId" TEXT,
    "visibility" "KnowledgeVisibility" NOT NULL DEFAULT 'INSTITUTION',
    "status" "KnowledgeStatus" NOT NULL DEFAULT 'DRAFT',
    "reviewCycleMonths" INTEGER,
    "lastReviewedAt" TIMESTAMP(3),
    "nextReviewAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "supersedesId" TEXT,
    "attachmentsJson" JSONB,
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "helpfulCount" INTEGER NOT NULL DEFAULT 0,
    "unhelpfulCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KnowledgeArticle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PolicyDocument" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "documentNumber" TEXT NOT NULL,
    "category" "PolicyCategory" NOT NULL,
    "summary" TEXT,
    "content" TEXT NOT NULL,
    "effectiveDate" TIMESTAMP(3) NOT NULL,
    "expiryDate" TIMESTAMP(3),
    "approvedById" TEXT NOT NULL,
    "approvedAt" TIMESTAMP(3) NOT NULL,
    "approvingBody" TEXT NOT NULL,
    "resolutionNumber" TEXT,
    "supersedesId" TEXT,
    "status" "PolicyStatus" NOT NULL DEFAULT 'ACTIVE',
    "fullTextBlobUrl" TEXT,
    "keywordsJson" JSONB,
    "reviewDueAt" TIMESTAMP(3),
    "nextReviewAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PolicyDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentControlRecord" (
    "id" TEXT NOT NULL,
    "documentType" "ControlledDocumentType" NOT NULL,
    "title" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "ownerDepartmentId" TEXT,
    "approvedById" TEXT NOT NULL,
    "approvedAt" TIMESTAMP(3) NOT NULL,
    "effectiveDate" TIMESTAMP(3) NOT NULL,
    "nextReviewDate" TIMESTAMP(3),
    "blobUrl" TEXT NOT NULL,
    "changeSummary" TEXT,
    "distributionJson" JSONB,
    "isObsolete" BOOLEAN NOT NULL DEFAULT false,
    "obsoleteDate" TIMESTAMP(3),
    "supersedesId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentControlRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ResearchCenter_code_key" ON "ResearchCenter"("code");

-- CreateIndex
CREATE INDEX "ResearchCenter_departmentId_isActive_idx" ON "ResearchCenter"("departmentId", "isActive");

-- CreateIndex
CREATE INDEX "ResearchCenter_type_isActive_idx" ON "ResearchCenter"("type", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "FacultyResearchProfile_facultyId_key" ON "FacultyResearchProfile"("facultyId");

-- CreateIndex
CREATE UNIQUE INDEX "FacultyResearchProfile_orcidId_key" ON "FacultyResearchProfile"("orcidId");

-- CreateIndex
CREATE INDEX "FacultyResearchProfile_isAvailableForCollaboration_idx" ON "FacultyResearchProfile"("isAvailableForCollaboration");

-- CreateIndex
CREATE UNIQUE INDEX "FundingAgency_code_key" ON "FundingAgency"("code");

-- CreateIndex
CREATE INDEX "FundingAgency_type_isActive_idx" ON "FundingAgency"("type", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "ResearchGrant_grantNumber_key" ON "ResearchGrant"("grantNumber");

-- CreateIndex
CREATE UNIQUE INDEX "ResearchGrant_projectId_key" ON "ResearchGrant"("projectId");

-- CreateIndex
CREATE INDEX "ResearchGrant_status_endDate_idx" ON "ResearchGrant"("status", "endDate");

-- CreateIndex
CREATE INDEX "ResearchGrant_agencyId_status_idx" ON "ResearchGrant"("agencyId", "status");

-- CreateIndex
CREATE INDEX "ResearchGrant_leadFacultyId_idx" ON "ResearchGrant"("leadFacultyId");

-- CreateIndex
CREATE INDEX "GrantDisbursement_grantId_receivedAt_idx" ON "GrantDisbursement"("grantId", "receivedAt");

-- CreateIndex
CREATE INDEX "GrantUtilization_grantId_category_status_idx" ON "GrantUtilization"("grantId", "category", "status");

-- CreateIndex
CREATE INDEX "GrantReport_grantId_reportType_status_idx" ON "GrantReport"("grantId", "reportType", "status");

-- CreateIndex
CREATE INDEX "GrantReport_status_dueDate_idx" ON "GrantReport"("status", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "ResearchProject_code_key" ON "ResearchProject"("code");

-- CreateIndex
CREATE INDEX "ResearchProject_departmentId_status_idx" ON "ResearchProject"("departmentId", "status");

-- CreateIndex
CREATE INDEX "ResearchProject_leadFacultyId_status_idx" ON "ResearchProject"("leadFacultyId", "status");

-- CreateIndex
CREATE INDEX "ResearchProject_centerId_status_idx" ON "ResearchProject"("centerId", "status");

-- CreateIndex
CREATE INDEX "ResearchProject_campusId_status_idx" ON "ResearchProject"("campusId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "EthicsReviewApplication_protocolNumber_key" ON "EthicsReviewApplication"("protocolNumber");

-- CreateIndex
CREATE INDEX "EthicsReviewApplication_status_submittedAt_idx" ON "EthicsReviewApplication"("status", "submittedAt");

-- CreateIndex
CREATE INDEX "EthicsReviewApplication_projectId_idx" ON "EthicsReviewApplication"("projectId");

-- CreateIndex
CREATE INDEX "EthicsReviewApplication_primaryReviewerId_status_idx" ON "EthicsReviewApplication"("primaryReviewerId", "status");

-- CreateIndex
CREATE INDEX "EthicsReviewApplication_approvalValidUntil_idx" ON "EthicsReviewApplication"("approvalValidUntil");

-- CreateIndex
CREATE INDEX "EthicsAmendment_applicationId_idx" ON "EthicsAmendment"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "EthicsAmendment_applicationId_amendmentNumber_key" ON "EthicsAmendment"("applicationId", "amendmentNumber");

-- CreateIndex
CREATE INDEX "EthicsContinuingReview_dueAt_idx" ON "EthicsContinuingReview"("dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "EthicsContinuingReview_applicationId_reviewNumber_key" ON "EthicsContinuingReview"("applicationId", "reviewNumber");

-- CreateIndex
CREATE INDEX "EthicsAdverseEvent_applicationId_occurredAt_idx" ON "EthicsAdverseEvent"("applicationId", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "RepositoryItem_doi_key" ON "RepositoryItem"("doi");

-- CreateIndex
CREATE UNIQUE INDEX "RepositoryItem_oaiIdentifier_key" ON "RepositoryItem"("oaiIdentifier");

-- CreateIndex
CREATE INDEX "RepositoryItem_doiStatus_idx" ON "RepositoryItem"("doiStatus");

-- CreateIndex
CREATE INDEX "RepositoryItem_status_publishedAt_idx" ON "RepositoryItem"("status", "publishedAt");

-- CreateIndex
CREATE INDEX "RepositoryItem_publicationDate_idx" ON "RepositoryItem"("publicationDate");

-- CreateIndex
CREATE INDEX "RepositoryItem_projectId_idx" ON "RepositoryItem"("projectId");

-- CreateIndex
CREATE INDEX "RepositoryFile_itemId_isPrimary_idx" ON "RepositoryFile"("itemId", "isPrimary");

-- CreateIndex
CREATE INDEX "ResearchOutput_projectId_outputType_idx" ON "ResearchOutput"("projectId", "outputType");

-- CreateIndex
CREATE UNIQUE INDEX "IPDisclosure_disclosureNumber_key" ON "IPDisclosure"("disclosureNumber");

-- CreateIndex
CREATE INDEX "IPDisclosure_status_submittedAt_idx" ON "IPDisclosure"("status", "submittedAt");

-- CreateIndex
CREATE INDEX "IPDisclosure_ipType_status_idx" ON "IPDisclosure"("ipType", "status");

-- CreateIndex
CREATE INDEX "IPDisclosure_projectId_idx" ON "IPDisclosure"("projectId");

-- CreateIndex
CREATE INDEX "IPApplication_disclosureId_idx" ON "IPApplication"("disclosureId");

-- CreateIndex
CREATE INDEX "IPApplication_status_nextActionDueAt_idx" ON "IPApplication"("status", "nextActionDueAt");

-- CreateIndex
CREATE INDEX "IPApplication_applicationNumber_idx" ON "IPApplication"("applicationNumber");

-- CreateIndex
CREATE INDEX "IPCommercialization_applicationId_status_idx" ON "IPCommercialization"("applicationId", "status");

-- CreateIndex
CREATE INDEX "IPCommercialization_effectiveFrom_effectiveUntil_idx" ON "IPCommercialization"("effectiveFrom", "effectiveUntil");

-- CreateIndex
CREATE UNIQUE INDEX "ExtensionProgram_code_key" ON "ExtensionProgram"("code");

-- CreateIndex
CREATE INDEX "ExtensionProgram_departmentId_status_idx" ON "ExtensionProgram"("departmentId", "status");

-- CreateIndex
CREATE INDEX "ExtensionProgram_campusId_status_idx" ON "ExtensionProgram"("campusId", "status");

-- CreateIndex
CREATE INDEX "ExtensionProgram_thematicArea_status_idx" ON "ExtensionProgram"("thematicArea", "status");

-- CreateIndex
CREATE INDEX "ExtensionProgram_leadFacultyId_idx" ON "ExtensionProgram"("leadFacultyId");

-- CreateIndex
CREATE INDEX "ExtensionActivity_programId_scheduledAt_idx" ON "ExtensionActivity"("programId", "scheduledAt");

-- CreateIndex
CREATE INDEX "ExtensionActivity_status_scheduledAt_idx" ON "ExtensionActivity"("status", "scheduledAt");

-- CreateIndex
CREATE INDEX "ExtensionBeneficiary_programId_idx" ON "ExtensionBeneficiary"("programId");

-- CreateIndex
CREATE INDEX "ExtensionBeneficiary_province_city_barangay_idx" ON "ExtensionBeneficiary"("province", "city", "barangay");

-- CreateIndex
CREATE INDEX "ExtensionBeneficiary_isIP_isPWD_idx" ON "ExtensionBeneficiary"("isIP", "isPWD");

-- CreateIndex
CREATE INDEX "ExtensionBeneficiaryAttendance_activityId_attended_idx" ON "ExtensionBeneficiaryAttendance"("activityId", "attended");

-- CreateIndex
CREATE UNIQUE INDEX "ExtensionBeneficiaryAttendance_activityId_beneficiaryId_key" ON "ExtensionBeneficiaryAttendance"("activityId", "beneficiaryId");

-- CreateIndex
CREATE INDEX "ExtensionImpactAssessment_programId_assessmentDate_idx" ON "ExtensionImpactAssessment"("programId", "assessmentDate");

-- CreateIndex
CREATE INDEX "FacultyDevelopmentGrant_facultyId_status_idx" ON "FacultyDevelopmentGrant"("facultyId", "status");

-- CreateIndex
CREATE INDEX "FacultyDevelopmentGrant_grantType_status_idx" ON "FacultyDevelopmentGrant"("grantType", "status");

-- CreateIndex
CREATE INDEX "PublicationIncentive_facultyId_status_idx" ON "PublicationIncentive"("facultyId", "status");

-- CreateIndex
CREATE INDEX "PublicationIncentive_status_submittedAt_idx" ON "PublicationIncentive"("status", "submittedAt");

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeArticle_code_key" ON "KnowledgeArticle"("code");

-- CreateIndex
CREATE INDEX "KnowledgeArticle_category_status_visibility_idx" ON "KnowledgeArticle"("category", "status", "visibility");

-- CreateIndex
CREATE INDEX "KnowledgeArticle_nextReviewAt_idx" ON "KnowledgeArticle"("nextReviewAt");

-- CreateIndex
CREATE UNIQUE INDEX "PolicyDocument_code_key" ON "PolicyDocument"("code");

-- CreateIndex
CREATE INDEX "PolicyDocument_category_status_effectiveDate_idx" ON "PolicyDocument"("category", "status", "effectiveDate");

-- CreateIndex
CREATE INDEX "PolicyDocument_nextReviewAt_idx" ON "PolicyDocument"("nextReviewAt");

-- CreateIndex
CREATE INDEX "DocumentControlRecord_documentType_isObsolete_idx" ON "DocumentControlRecord"("documentType", "isObsolete");

-- CreateIndex
CREATE INDEX "DocumentControlRecord_ownerDepartmentId_isObsolete_idx" ON "DocumentControlRecord"("ownerDepartmentId", "isObsolete");

-- CreateIndex
CREATE INDEX "DocumentControlRecord_nextReviewDate_idx" ON "DocumentControlRecord"("nextReviewDate");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_facultyId_fkey" FOREIGN KEY ("facultyId") REFERENCES "Faculty"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResearchCenter" ADD CONSTRAINT "ResearchCenter_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResearchCenter" ADD CONSTRAINT "ResearchCenter_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "InstitutionCampus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResearchCenter" ADD CONSTRAINT "ResearchCenter_directorId_fkey" FOREIGN KEY ("directorId") REFERENCES "Faculty"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FacultyResearchProfile" ADD CONSTRAINT "FacultyResearchProfile_facultyId_fkey" FOREIGN KEY ("facultyId") REFERENCES "Faculty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResearchGrant" ADD CONSTRAINT "ResearchGrant_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "FundingAgency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResearchGrant" ADD CONSTRAINT "ResearchGrant_leadCenterId_fkey" FOREIGN KEY ("leadCenterId") REFERENCES "ResearchCenter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResearchGrant" ADD CONSTRAINT "ResearchGrant_leadFacultyId_fkey" FOREIGN KEY ("leadFacultyId") REFERENCES "Faculty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResearchGrant" ADD CONSTRAINT "ResearchGrant_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ResearchProject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GrantDisbursement" ADD CONSTRAINT "GrantDisbursement_grantId_fkey" FOREIGN KEY ("grantId") REFERENCES "ResearchGrant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GrantUtilization" ADD CONSTRAINT "GrantUtilization_grantId_fkey" FOREIGN KEY ("grantId") REFERENCES "ResearchGrant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GrantReport" ADD CONSTRAINT "GrantReport_grantId_fkey" FOREIGN KEY ("grantId") REFERENCES "ResearchGrant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResearchProject" ADD CONSTRAINT "ResearchProject_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "ResearchCenter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResearchProject" ADD CONSTRAINT "ResearchProject_leadFacultyId_fkey" FOREIGN KEY ("leadFacultyId") REFERENCES "Faculty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResearchProject" ADD CONSTRAINT "ResearchProject_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResearchProject" ADD CONSTRAINT "ResearchProject_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "InstitutionCampus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EthicsReviewApplication" ADD CONSTRAINT "EthicsReviewApplication_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ResearchProject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EthicsAmendment" ADD CONSTRAINT "EthicsAmendment_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "EthicsReviewApplication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EthicsContinuingReview" ADD CONSTRAINT "EthicsContinuingReview_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "EthicsReviewApplication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EthicsAdverseEvent" ADD CONSTRAINT "EthicsAdverseEvent_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "EthicsReviewApplication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepositoryItem" ADD CONSTRAINT "RepositoryItem_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ResearchProject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepositoryFile" ADD CONSTRAINT "RepositoryFile_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "RepositoryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResearchOutput" ADD CONSTRAINT "ResearchOutput_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ResearchProject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IPDisclosure" ADD CONSTRAINT "IPDisclosure_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ResearchProject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IPApplication" ADD CONSTRAINT "IPApplication_disclosureId_fkey" FOREIGN KEY ("disclosureId") REFERENCES "IPDisclosure"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IPCommercialization" ADD CONSTRAINT "IPCommercialization_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "IPApplication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExtensionProgram" ADD CONSTRAINT "ExtensionProgram_leadCenterId_fkey" FOREIGN KEY ("leadCenterId") REFERENCES "ResearchCenter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExtensionProgram" ADD CONSTRAINT "ExtensionProgram_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExtensionProgram" ADD CONSTRAINT "ExtensionProgram_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "InstitutionCampus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExtensionProgram" ADD CONSTRAINT "ExtensionProgram_leadFacultyId_fkey" FOREIGN KEY ("leadFacultyId") REFERENCES "Faculty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExtensionActivity" ADD CONSTRAINT "ExtensionActivity_programId_fkey" FOREIGN KEY ("programId") REFERENCES "ExtensionProgram"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExtensionBeneficiary" ADD CONSTRAINT "ExtensionBeneficiary_programId_fkey" FOREIGN KEY ("programId") REFERENCES "ExtensionProgram"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExtensionBeneficiaryAttendance" ADD CONSTRAINT "ExtensionBeneficiaryAttendance_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "ExtensionActivity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExtensionBeneficiaryAttendance" ADD CONSTRAINT "ExtensionBeneficiaryAttendance_beneficiaryId_fkey" FOREIGN KEY ("beneficiaryId") REFERENCES "ExtensionBeneficiary"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExtensionImpactAssessment" ADD CONSTRAINT "ExtensionImpactAssessment_programId_fkey" FOREIGN KEY ("programId") REFERENCES "ExtensionProgram"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FacultyDevelopmentGrant" ADD CONSTRAINT "FacultyDevelopmentGrant_facultyId_fkey" FOREIGN KEY ("facultyId") REFERENCES "Faculty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicationIncentive" ADD CONSTRAINT "PublicationIncentive_facultyId_fkey" FOREIGN KEY ("facultyId") REFERENCES "Faculty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeArticle" ADD CONSTRAINT "KnowledgeArticle_ownerDepartmentId_fkey" FOREIGN KEY ("ownerDepartmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeArticle" ADD CONSTRAINT "KnowledgeArticle_supersedesId_fkey" FOREIGN KEY ("supersedesId") REFERENCES "KnowledgeArticle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentControlRecord" ADD CONSTRAINT "DocumentControlRecord_ownerDepartmentId_fkey" FOREIGN KEY ("ownerDepartmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

