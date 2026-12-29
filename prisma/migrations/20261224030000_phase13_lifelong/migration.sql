-- CreateEnum
CREATE TYPE "OjtPlacementStatus" AS ENUM ('PROPOSED', 'APPROVED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'TERMINATED', 'WITHDRAWN', 'CANCELLED');

-- CreateEnum
CREATE TYPE "WorkMode" AS ENUM ('ONSITE', 'HYBRID', 'REMOTE');

-- CreateEnum
CREATE TYPE "DailyLogStatus" AS ENUM ('SUBMITTED', 'SUPERVISOR_REVIEWED', 'FACULTY_REVIEWED', 'REJECTED');

-- CreateEnum
CREATE TYPE "EvaluatorType" AS ENUM ('COMPANY_SUPERVISOR', 'FACULTY_ADVISER', 'STUDENT_SELF');

-- CreateEnum
CREATE TYPE "EvaluationPeriod" AS ENUM ('MIDTERM', 'FINAL');

-- CreateEnum
CREATE TYPE "SiteVisitType" AS ENUM ('REGULAR', 'SPOT_CHECK', 'FINAL_EVALUATION', 'PROBLEM_RESOLUTION');

-- CreateEnum
CREATE TYPE "DegreeType" AS ENUM ('MASTER_OF_ARTS', 'MASTER_OF_SCIENCE', 'MASTER_OF_ENGINEERING', 'MASTER_OF_BUSINESS_ADMINISTRATION', 'DOCTOR_OF_PHILOSOPHY', 'DOCTOR_OF_EDUCATION', 'DOCTOR_OF_BUSINESS_ADMINISTRATION', 'PROFESSIONAL_DOCTORATE');

-- CreateEnum
CREATE TYPE "CompExamStatus" AS ENUM ('NOT_TAKEN', 'SCHEDULED', 'PASSED', 'FAILED', 'RETAKE_PENDING');

-- CreateEnum
CREATE TYPE "ThesisStage" AS ENUM ('NOT_STARTED', 'PROPOSAL_DRAFT', 'PROPOSAL_DEFENDED', 'PROPOSAL_APPROVED', 'DATA_COLLECTION', 'DATA_ANALYSIS', 'WRITING', 'PRE_DEFENSE', 'FINAL_DEFENSE', 'REVISIONS_FINAL', 'SUBMITTED_FOR_BINDING', 'PUBLISHED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "ProposalStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'REVISIONS_REQUESTED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ThesisStatus" AS ENUM ('IN_PROGRESS', 'PRE_DEFENSE_PASSED', 'FINAL_DEFENSE_PASSED', 'REVISIONS_REQUIRED', 'REVISIONS_SUBMITTED', 'ACCEPTED', 'FOR_BINDING', 'COMPLETED', 'REJECTED');

-- CreateEnum
CREATE TYPE "DefenseType" AS ENUM ('PROPOSAL', 'PRE_DEFENSE', 'FINAL_DEFENSE', 'COMPREHENSIVE_EXAM');

-- CreateEnum
CREATE TYPE "DefenseMode" AS ENUM ('IN_PERSON', 'VIDEO_CALL', 'HYBRID');

-- CreateEnum
CREATE TYPE "DefenseStatus" AS ENUM ('SCHEDULED', 'COMPLETED', 'CANCELLED', 'RESCHEDULED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "DefenseOutcome" AS ENUM ('PASSED', 'PASSED_WITH_REVISIONS', 'FAILED', 'DEFERRED');

-- CreateEnum
CREATE TYPE "PanelRole" AS ENUM ('ADVISER', 'PANEL_CHAIR', 'PANEL_MEMBER', 'EXTERNAL_REVIEWER');

-- CreateEnum
CREATE TYPE "PublicationVenueType" AS ENUM ('INTERNATIONAL_JOURNAL', 'NATIONAL_JOURNAL', 'INTERNATIONAL_CONFERENCE', 'NATIONAL_CONFERENCE', 'BOOK_CHAPTER', 'PATENT');

-- CreateEnum
CREATE TYPE "PublicationStatus" AS ENUM ('SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED', 'PUBLISHED', 'RETRACTED');

-- CreateEnum
CREATE TYPE "CredentialType" AS ENUM ('MICRO_CREDENTIAL', 'DIGITAL_BADGE', 'CERTIFICATE', 'PROFESSIONAL_CERTIFICATION', 'STACKABLE_CERTIFICATE');

-- CreateEnum
CREATE TYPE "CredentialFormat" AS ENUM ('W3C_VC', 'OPEN_BADGE_3', 'OPEN_BADGE_2_0', 'LEGACY');

-- CreateEnum
CREATE TYPE "RevocationListStatus" AS ENUM ('ACTIVE', 'FULL', 'RETIRED');

-- CreateEnum
CREATE TYPE "EmployerAccountRole" AS ENUM ('HR_REPRESENTATIVE', 'HIRING_MANAGER', 'OJT_SUPERVISOR', 'ADMIN');

-- CreateEnum
CREATE TYPE "AlumniEventType" AS ENUM ('HOMECOMING', 'REUNION', 'CAREER_TALK', 'NETWORKING', 'GIVING_CAMPAIGN', 'WEBINAR', 'CHAPTER_MEETING', 'AWARDS_NIGHT', 'SPORTS_ALUMNI', 'OTHER');

-- CreateEnum
CREATE TYPE "AlumniEventStatus" AS ENUM ('PLANNED', 'ONGOING', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CampaignStatus" AS ENUM ('PLANNED', 'ACTIVE', 'CLOSED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "MentorshipStatus" AS ENUM ('REQUESTED', 'ACCEPTED', 'ACTIVE', 'COMPLETED', 'DECLINED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "LmsProvider" AS ENUM ('CANVAS', 'MOODLE', 'BLACKBOARD', 'GOOGLE_CLASSROOM', 'MICROSOFT_TEAMS_EDUCATION', 'SCHOOLOGY', 'OTHER');

-- CreateEnum
CREATE TYPE "SyncStatus" AS ENUM ('IN_PROGRESS', 'SUCCESS', 'PARTIAL_SUCCESS', 'FAILURE');

-- CreateEnum
CREATE TYPE "LmsSyncType" AS ENUM ('ENROLLMENTS_IMPORT', 'GRADES_EXPORT', 'GRADES_IMPORT', 'ATTENDANCE_IMPORT', 'COURSE_MAPPING_DISCOVER', 'ROSTER_SYNC');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('PENDING_REVIEW', 'APPROVED', 'REJECTED', 'NEEDS_ADJUSTMENT');

-- CreateEnum
CREATE TYPE "PredictiveAlertType" AS ENUM ('ATTRITION_RISK', 'GRADUATION_DELAY', 'RISK', 'COURSE_FAILURE_RISK', 'LOW_ENGAGEMENT', 'FINANCIAL_STRESS_PREDICTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "DocumentKind" ADD VALUE 'OJT_CERTIFICATE';
ALTER TYPE "DocumentKind" ADD VALUE 'DIPLOMA_SUPPLEMENT';
ALTER TYPE "DocumentKind" ADD VALUE 'MICRO_CREDENTIAL_CERTIFICATE';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Role" ADD VALUE 'OJT_COORDINATOR';
ALTER TYPE "Role" ADD VALUE 'GRADUATE_STUDIES_DIRECTOR';
ALTER TYPE "Role" ADD VALUE 'THESIS_ADVISOR';
ALTER TYPE "Role" ADD VALUE 'ALUMNI_RELATIONS_OFFICER';
ALTER TYPE "Role" ADD VALUE 'EMPLOYER_PARTNER';
ALTER TYPE "Role" ADD VALUE 'LMS_INTEGRATION_ADMIN';

-- AlterTable
ALTER TABLE "AlumniRecord" ADD COLUMN     "alumniNumber" TEXT,
ADD COLUMN     "currentCountry" TEXT,
ADD COLUMN     "engagementScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "lastEngagementAt" TIMESTAMP(3),
ADD COLUMN     "linkedinUrl" TEXT;

-- AlterTable
ALTER TABLE "AttendanceRecord" ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'MANUAL';

-- AlterTable
ALTER TABLE "Faculty" ADD COLUMN     "isThesisAdvisor" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "maxThesisLoad" INTEGER NOT NULL DEFAULT 5;

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "isGraduateStudent" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "OjtProgram" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "program" TEXT NOT NULL,
    "curriculumVersion" TEXT,
    "requiredHours" INTEGER NOT NULL,
    "minUnitsCompleted" INTEGER NOT NULL DEFAULT 0,
    "minGwa" DOUBLE PRECISION,
    "allowedYearLevelsJson" JSONB NOT NULL,
    "academicYear" TEXT NOT NULL,
    "semester" TEXT NOT NULL,
    "courseCode" TEXT NOT NULL,
    "courseUnits" INTEGER NOT NULL DEFAULT 6,
    "startWindowStart" TIMESTAMP(3) NOT NULL,
    "startWindowEnd" TIMESTAMP(3) NOT NULL,
    "endWindowStart" TIMESTAMP(3) NOT NULL,
    "endWindowEnd" TIMESTAMP(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OjtProgram_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HostCompany" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "industry" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "province" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "contactPersonName" TEXT NOT NULL,
    "contactEmail" TEXT NOT NULL,
    "contactPhone" TEXT,
    "website" TEXT,
    "description" TEXT,
    "moaBlobUrl" TEXT,
    "moaSignedAt" TIMESTAMP(3),
    "moaExpiresAt" TIMESTAMP(3),
    "moaContactSignatory" TEXT,
    "moaInstitutionSignatory" TEXT,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "verifiedAt" TIMESTAMP(3),
    "verifiedById" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HostCompany_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanySupervisor" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "userId" TEXT,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "position" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompanySupervisor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OjtPlacement" (
    "id" TEXT NOT NULL,
    "ojtProgramId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "supervisorId" TEXT,
    "facultyAdviserId" TEXT,
    "status" "OjtPlacementStatus" NOT NULL DEFAULT 'PROPOSED',
    "proposedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "proposedById" TEXT NOT NULL,
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "expectedHours" INTEGER NOT NULL,
    "completedHours" INTEGER NOT NULL DEFAULT 0,
    "weeklyScheduleJson" JSONB,
    "workMode" "WorkMode" NOT NULL DEFAULT 'ONSITE',
    "safetyOrientationAt" TIMESTAMP(3),
    "ndaSignedAt" TIMESTAMP(3),
    "insuranceEnrolledAt" TIMESTAMP(3),
    "contractBlobUrl" TEXT,
    "clearanceBlobUrl" TEXT,
    "completionLetterBlobUrl" TEXT,
    "evaluationBlobUrl" TEXT,
    "finalGrade" TEXT,
    "gradeRecordedAt" TIMESTAMP(3),
    "gradeRecordedById" TEXT,
    "terminatedAt" TIMESTAMP(3),
    "terminationReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OjtPlacement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OjtDailyLog" (
    "id" TEXT NOT NULL,
    "placementId" TEXT NOT NULL,
    "logDate" TIMESTAMP(3) NOT NULL,
    "timeIn" TIMESTAMP(3),
    "timeOut" TIMESTAMP(3),
    "hoursWorked" DECIMAL(5,2) NOT NULL,
    "tasksAccomplished" TEXT NOT NULL,
    "skillsAppliedJson" JSONB,
    "challenges" TEXT,
    "supervisorFeedback" TEXT,
    "supervisorSignedAt" TIMESTAMP(3),
    "studentSignedAt" TIMESTAMP(3) NOT NULL,
    "attachmentsJson" JSONB,
    "status" "DailyLogStatus" NOT NULL DEFAULT 'SUBMITTED',
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OjtDailyLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OjtEvaluation" (
    "id" TEXT NOT NULL,
    "placementId" TEXT NOT NULL,
    "evaluatorType" "EvaluatorType" NOT NULL,
    "evaluatorId" TEXT,
    "evaluatorRole" TEXT NOT NULL,
    "period" "EvaluationPeriod" NOT NULL,
    "evaluationDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "criteriaJson" JSONB NOT NULL,
    "overallRating" DOUBLE PRECISION NOT NULL,
    "strengths" TEXT,
    "areasForImprovement" TEXT,
    "recommendation" TEXT,
    "signedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OjtEvaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OjtSiteVisit" (
    "id" TEXT NOT NULL,
    "placementId" TEXT NOT NULL,
    "visitDate" TIMESTAMP(3) NOT NULL,
    "visitType" "SiteVisitType" NOT NULL DEFAULT 'REGULAR',
    "facultyVisitorId" TEXT NOT NULL,
    "attendeesJson" JSONB,
    "observations" TEXT NOT NULL,
    "supervisorMeetingNotes" TEXT,
    "studentMeetingNotes" TEXT,
    "concerns" TEXT,
    "actionsRequired" TEXT,
    "photoBlobUrlsJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OjtSiteVisit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GraduateProgram" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "degreeType" "DegreeType" NOT NULL,
    "program" TEXT NOT NULL,
    "thesisRequired" BOOLEAN NOT NULL DEFAULT true,
    "dissertationRequired" BOOLEAN NOT NULL DEFAULT false,
    "comprehensiveExamRequired" BOOLEAN NOT NULL DEFAULT true,
    "minUnitsCoursework" INTEGER NOT NULL DEFAULT 24,
    "maxResidencyYears" INTEGER NOT NULL DEFAULT 5,
    "languageRequirement" TEXT,
    "publicationRequirement" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GraduateProgram_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GraduateStudent" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "graduateProgramId" TEXT NOT NULL,
    "track" TEXT,
    "major" TEXT,
    "adviserId" TEXT,
    "adviserAssignedAt" TIMESTAMP(3),
    "comprehensiveExamStatus" "CompExamStatus" NOT NULL DEFAULT 'NOT_TAKEN',
    "comprehensiveExamDate" TIMESTAMP(3),
    "comprehensiveExamResult" TEXT,
    "thesisStage" "ThesisStage" NOT NULL DEFAULT 'NOT_STARTED',
    "expectedGraduationAt" TIMESTAMP(3),
    "residencyExpiresAt" TIMESTAMP(3),
    "extensionsJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GraduateStudent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ThesisProposal" (
    "id" TEXT NOT NULL,
    "graduateStudentId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "abstract" TEXT NOT NULL,
    "keywordsJson" JSONB,
    "researchArea" TEXT,
    "methodologySummary" TEXT,
    "proposalBlobUrl" TEXT NOT NULL,
    "status" "ProposalStatus" NOT NULL DEFAULT 'DRAFT',
    "submittedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "reviewNotes" TEXT,
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvalNotes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ThesisProposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Thesis" (
    "id" TEXT NOT NULL,
    "graduateStudentId" TEXT NOT NULL,
    "proposalId" TEXT,
    "title" TEXT NOT NULL,
    "abstract" TEXT NOT NULL,
    "keywordsJson" JSONB,
    "manuscriptBlobUrl" TEXT,
    "status" "ThesisStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "submittedAt" TIMESTAMP(3),
    "finalGrade" TEXT,
    "gradeRecordedAt" TIMESTAMP(3),
    "gradeRecordedById" TEXT,
    "boundCopiesSubmitted" INTEGER NOT NULL DEFAULT 0,
    "boundCopiesRequired" INTEGER NOT NULL DEFAULT 3,
    "digitalCopiesSubmitted" INTEGER NOT NULL DEFAULT 0,
    "embargoUntil" TIMESTAMP(3),
    "publicationBlobUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Thesis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DefenseSchedule" (
    "id" TEXT NOT NULL,
    "graduateStudentId" TEXT NOT NULL,
    "thesisId" TEXT,
    "defenseType" "DefenseType" NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER NOT NULL DEFAULT 120,
    "venue" TEXT,
    "mode" "DefenseMode" NOT NULL DEFAULT 'IN_PERSON',
    "meetingUrl" TEXT,
    "status" "DefenseStatus" NOT NULL DEFAULT 'SCHEDULED',
    "panelistsJson" JSONB NOT NULL,
    "titleAtTime" TEXT NOT NULL,
    "abstractAtTime" TEXT,
    "outcome" "DefenseOutcome",
    "outcomeNotes" TEXT,
    "outcomeRecordedAt" TIMESTAMP(3),
    "outcomeRecordedById" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DefenseSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DefensePanelMember" (
    "id" TEXT NOT NULL,
    "thesisId" TEXT NOT NULL,
    "facultyId" TEXT NOT NULL,
    "role" "PanelRole" NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DefensePanelMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Publication" (
    "id" TEXT NOT NULL,
    "graduateStudentId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "venue" TEXT NOT NULL,
    "venueType" "PublicationVenueType" NOT NULL,
    "issnOrIsbn" TEXT,
    "doi" TEXT,
    "publicationDate" TIMESTAMP(3) NOT NULL,
    "authorsJson" JSONB NOT NULL,
    "abstract" TEXT,
    "proofBlobUrl" TEXT,
    "indexation" TEXT,
    "status" "PublicationStatus" NOT NULL DEFAULT 'SUBMITTED',
    "verifiedAt" TIMESTAMP(3),
    "verifiedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Publication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CredentialDefinition" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "credentialType" "CredentialType" NOT NULL,
    "issuerName" TEXT NOT NULL,
    "issuerUrl" TEXT,
    "criteriaJson" JSONB NOT NULL,
    "evidenceRequiredJson" JSONB,
    "validityMonths" INTEGER,
    "transferable" BOOLEAN NOT NULL DEFAULT true,
    "stackableIntoJson" JSONB,
    "issuerRolesJson" JSONB,
    "badgeImageBlobUrl" TEXT,
    "backgroundImageBlobUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CredentialDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IssuedCredential" (
    "id" TEXT NOT NULL,
    "credentialDefinitionId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "credentialSubjectJson" JSONB NOT NULL,
    "issuanceDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expirationDate" TIMESTAMP(3),
    "validFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "evidenceJson" JSONB NOT NULL,
    "credentialId" TEXT NOT NULL,
    "credentialBlobUrl" TEXT NOT NULL,
    "credentialFormat" "CredentialFormat" NOT NULL DEFAULT 'W3C_VC',
    "badgeClass" TEXT,
    "achievementId" TEXT,
    "linkedEvidenceBlobUrlsJson" JSONB,
    "revokedAt" TIMESTAMP(3),
    "revokedById" TEXT,
    "revocationReason" TEXT,
    "revocationListIndex" INTEGER,
    "revocationListId" TEXT,
    "qrCodeUrl" TEXT,
    "verificationUrl" TEXT NOT NULL,
    "anchoredOnChain" BOOLEAN NOT NULL DEFAULT false,
    "chainAnchor" TEXT,
    "issuedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IssuedCredential_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RevocationList" (
    "id" TEXT NOT NULL,
    "listId" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "encodedList" TEXT NOT NULL,
    "validFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validUntil" TIMESTAMP(3),
    "totalEntries" INTEGER NOT NULL DEFAULT 131072,
    "usedEntries" INTEGER NOT NULL DEFAULT 0,
    "status" "RevocationListStatus" NOT NULL DEFAULT 'ACTIVE',
    "publishedAt" TIMESTAMP(3),
    "publishedUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RevocationList_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployerAccount" (
    "id" TEXT NOT NULL,
    "employerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "EmployerAccountRole" NOT NULL DEFAULT 'HR_REPRESENTATIVE',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployerAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlumniEvent" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "eventType" "AlumniEventType" NOT NULL,
    "eventDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "venue" TEXT,
    "isOnline" BOOLEAN NOT NULL DEFAULT false,
    "meetingUrl" TEXT,
    "registrationOpen" BOOLEAN NOT NULL DEFAULT true,
    "capacity" INTEGER,
    "registeredCount" INTEGER NOT NULL DEFAULT 0,
    "fee" DECIMAL(12,2),
    "organizerId" TEXT NOT NULL,
    "status" "AlumniEventStatus" NOT NULL DEFAULT 'PLANNED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AlumniEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlumniEventRegistration" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "alumniId" TEXT NOT NULL,
    "registeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attended" BOOLEAN NOT NULL DEFAULT false,
    "attendedAt" TIMESTAMP(3),
    "feedback" TEXT,

    CONSTRAINT "AlumniEventRegistration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GivingCampaign" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "goalAmount" DECIMAL(14,2) NOT NULL,
    "raisedAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'PHP',
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "purpose" TEXT NOT NULL,
    "beneficiaryProgram" TEXT,
    "status" "CampaignStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GivingCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Donation" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT,
    "alumniId" TEXT,
    "donorName" TEXT NOT NULL,
    "donorEmail" TEXT,
    "donorPhone" TEXT,
    "donorAddress" TEXT,
    "isAnonymous" BOOLEAN NOT NULL DEFAULT false,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'PHP',
    "paymentMethod" TEXT NOT NULL,
    "paymentReference" TEXT,
    "paymentDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "receiptBlobUrl" TEXT,
    "acknowledgmentSentAt" TIMESTAMP(3),
    "taxReceiptNumber" TEXT,
    "purpose" TEXT,
    "notes" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Donation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlumniMentorship" (
    "id" TEXT NOT NULL,
    "mentorAlumniId" TEXT NOT NULL,
    "menteeStudentId" TEXT NOT NULL,
    "focusArea" TEXT NOT NULL,
    "status" "MentorshipStatus" NOT NULL DEFAULT 'REQUESTED',
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "meetingCount" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "mentorFeedback" TEXT,
    "menteeFeedback" TEXT,

    CONSTRAINT "AlumniMentorship_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlumniChapter" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'Philippines',
    "city" TEXT,
    "description" TEXT,
    "establishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "coordinatorAlumniId" TEXT,
    "memberCount" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AlumniChapter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LmsIntegration" (
    "id" TEXT NOT NULL,
    "provider" "LmsProvider" NOT NULL,
    "name" TEXT NOT NULL,
    "baseUrl" TEXT NOT NULL,
    "apiKeyEncrypted" TEXT NOT NULL,
    "apiSecretEncrypted" TEXT,
    "webhookSecretEncrypted" TEXT,
    "syncEnabled" BOOLEAN NOT NULL DEFAULT true,
    "lastSyncAt" TIMESTAMP(3),
    "lastSyncStatus" "SyncStatus",
    "lastSyncError" TEXT,
    "configuredById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LmsIntegration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LmsCourseMapping" (
    "id" TEXT NOT NULL,
    "lmsIntegrationId" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "lmsCourseId" TEXT NOT NULL,
    "lmsCourseName" TEXT NOT NULL,
    "lastSyncAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LmsCourseMapping_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LmsSyncLog" (
    "id" TEXT NOT NULL,
    "lmsIntegrationId" TEXT NOT NULL,
    "syncType" "LmsSyncType" NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "recordsProcessed" INTEGER NOT NULL DEFAULT 0,
    "recordsFailed" INTEGER NOT NULL DEFAULT 0,
    "status" "SyncStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "errorMessage" TEXT,
    "detailsJson" JSONB,

    CONSTRAINT "LmsSyncLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LmsWebhookEvent" (
    "id" TEXT NOT NULL,
    "lmsIntegrationId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payloadJson" JSONB NOT NULL,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LmsWebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PredictiveModelRun" (
    "id" TEXT NOT NULL,
    "modelName" TEXT NOT NULL,
    "modelVersion" TEXT NOT NULL,
    "runAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "triggeredBy" TEXT NOT NULL,
    "cohortFilterJson" JSONB NOT NULL,
    "studentCount" INTEGER NOT NULL,
    "predictionsJson" JSONB NOT NULL,
    "aggregateMetricsJson" JSONB,
    "fairnessMetricsJson" JSONB,
    "reviewStatus" "ReviewStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNotes" TEXT,

    CONSTRAINT "PredictiveModelRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PredictiveAlert" (
    "id" TEXT NOT NULL,
    "modelRunId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "alertType" "PredictiveAlertType" NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "featuresJson" JSONB NOT NULL,
    "explanationJson" JSONB NOT NULL,
    "recommendationJson" JSONB NOT NULL,
    "acknowledged" BOOLEAN NOT NULL DEFAULT false,
    "acknowledgedById" TEXT,
    "acknowledgedAt" TIMESTAMP(3),
    "dismissed" BOOLEAN NOT NULL DEFAULT false,
    "dismissedById" TEXT,
    "dismissedAt" TIMESTAMP(3),
    "dismissalReason" TEXT,
    "actionedAt" TIMESTAMP(3),
    "actionTakenNote" TEXT,

    CONSTRAINT "PredictiveAlert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OjtProgram_code_key" ON "OjtProgram"("code");

-- CreateIndex
CREATE INDEX "OjtProgram_program_academicYear_isActive_idx" ON "OjtProgram"("program", "academicYear", "isActive");

-- CreateIndex
CREATE INDEX "HostCompany_industry_isActive_idx" ON "HostCompany"("industry", "isActive");

-- CreateIndex
CREATE INDEX "HostCompany_region_province_idx" ON "HostCompany"("region", "province");

-- CreateIndex
CREATE UNIQUE INDEX "CompanySupervisor_userId_key" ON "CompanySupervisor"("userId");

-- CreateIndex
CREATE INDEX "CompanySupervisor_companyId_isActive_idx" ON "CompanySupervisor"("companyId", "isActive");

-- CreateIndex
CREATE INDEX "OjtPlacement_status_startDate_idx" ON "OjtPlacement"("status", "startDate");

-- CreateIndex
CREATE INDEX "OjtPlacement_companyId_status_idx" ON "OjtPlacement"("companyId", "status");

-- CreateIndex
CREATE INDEX "OjtPlacement_facultyAdviserId_status_idx" ON "OjtPlacement"("facultyAdviserId", "status");

-- CreateIndex
CREATE INDEX "OjtPlacement_ojtProgramId_status_idx" ON "OjtPlacement"("ojtProgramId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "OjtPlacement_studentId_ojtProgramId_key" ON "OjtPlacement"("studentId", "ojtProgramId");

-- CreateIndex
CREATE INDEX "OjtDailyLog_placementId_logDate_idx" ON "OjtDailyLog"("placementId", "logDate");

-- CreateIndex
CREATE INDEX "OjtDailyLog_status_idx" ON "OjtDailyLog"("status");

-- CreateIndex
CREATE UNIQUE INDEX "OjtDailyLog_placementId_logDate_key" ON "OjtDailyLog"("placementId", "logDate");

-- CreateIndex
CREATE INDEX "OjtEvaluation_placementId_evaluatorType_period_idx" ON "OjtEvaluation"("placementId", "evaluatorType", "period");

-- CreateIndex
CREATE INDEX "OjtSiteVisit_placementId_visitDate_idx" ON "OjtSiteVisit"("placementId", "visitDate");

-- CreateIndex
CREATE UNIQUE INDEX "GraduateProgram_code_key" ON "GraduateProgram"("code");

-- CreateIndex
CREATE INDEX "GraduateProgram_program_isActive_idx" ON "GraduateProgram"("program", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "GraduateStudent_studentId_key" ON "GraduateStudent"("studentId");

-- CreateIndex
CREATE INDEX "GraduateStudent_graduateProgramId_thesisStage_idx" ON "GraduateStudent"("graduateProgramId", "thesisStage");

-- CreateIndex
CREATE INDEX "GraduateStudent_adviserId_idx" ON "GraduateStudent"("adviserId");

-- CreateIndex
CREATE INDEX "ThesisProposal_graduateStudentId_status_idx" ON "ThesisProposal"("graduateStudentId", "status");

-- CreateIndex
CREATE INDEX "Thesis_graduateStudentId_status_idx" ON "Thesis"("graduateStudentId", "status");

-- CreateIndex
CREATE INDEX "DefenseSchedule_graduateStudentId_defenseType_idx" ON "DefenseSchedule"("graduateStudentId", "defenseType");

-- CreateIndex
CREATE INDEX "DefenseSchedule_scheduledAt_status_idx" ON "DefenseSchedule"("scheduledAt", "status");

-- CreateIndex
CREATE INDEX "DefensePanelMember_facultyId_role_idx" ON "DefensePanelMember"("facultyId", "role");

-- CreateIndex
CREATE UNIQUE INDEX "DefensePanelMember_thesisId_facultyId_role_key" ON "DefensePanelMember"("thesisId", "facultyId", "role");

-- CreateIndex
CREATE INDEX "Publication_graduateStudentId_status_idx" ON "Publication"("graduateStudentId", "status");

-- CreateIndex
CREATE INDEX "Publication_publicationDate_idx" ON "Publication"("publicationDate");

-- CreateIndex
CREATE UNIQUE INDEX "CredentialDefinition_code_key" ON "CredentialDefinition"("code");

-- CreateIndex
CREATE INDEX "CredentialDefinition_credentialType_isActive_idx" ON "CredentialDefinition"("credentialType", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "IssuedCredential_credentialId_key" ON "IssuedCredential"("credentialId");

-- CreateIndex
CREATE INDEX "IssuedCredential_studentId_issuanceDate_idx" ON "IssuedCredential"("studentId", "issuanceDate");

-- CreateIndex
CREATE INDEX "IssuedCredential_credentialDefinitionId_revocationListIndex_idx" ON "IssuedCredential"("credentialDefinitionId", "revocationListIndex");

-- CreateIndex
CREATE INDEX "IssuedCredential_credentialId_idx" ON "IssuedCredential"("credentialId");

-- CreateIndex
CREATE UNIQUE INDEX "RevocationList_listId_key" ON "RevocationList"("listId");

-- CreateIndex
CREATE UNIQUE INDEX "EmployerAccount_userId_key" ON "EmployerAccount"("userId");

-- CreateIndex
CREATE INDEX "AlumniEvent_status_eventDate_idx" ON "AlumniEvent"("status", "eventDate");

-- CreateIndex
CREATE INDEX "AlumniEvent_eventType_idx" ON "AlumniEvent"("eventType");

-- CreateIndex
CREATE UNIQUE INDEX "AlumniEventRegistration_eventId_alumniId_key" ON "AlumniEventRegistration"("eventId", "alumniId");

-- CreateIndex
CREATE UNIQUE INDEX "GivingCampaign_code_key" ON "GivingCampaign"("code");

-- CreateIndex
CREATE INDEX "GivingCampaign_status_endDate_idx" ON "GivingCampaign"("status", "endDate");

-- CreateIndex
CREATE INDEX "Donation_campaignId_paymentDate_idx" ON "Donation"("campaignId", "paymentDate");

-- CreateIndex
CREATE INDEX "Donation_alumniId_paymentDate_idx" ON "Donation"("alumniId", "paymentDate");

-- CreateIndex
CREATE INDEX "Donation_paymentDate_idx" ON "Donation"("paymentDate");

-- CreateIndex
CREATE INDEX "AlumniMentorship_status_idx" ON "AlumniMentorship"("status");

-- CreateIndex
CREATE UNIQUE INDEX "AlumniMentorship_mentorAlumniId_menteeStudentId_focusArea_key" ON "AlumniMentorship"("mentorAlumniId", "menteeStudentId", "focusArea");

-- CreateIndex
CREATE INDEX "AlumniChapter_region_country_idx" ON "AlumniChapter"("region", "country");

-- CreateIndex
CREATE INDEX "LmsIntegration_provider_syncEnabled_idx" ON "LmsIntegration"("provider", "syncEnabled");

-- CreateIndex
CREATE INDEX "LmsCourseMapping_sectionId_idx" ON "LmsCourseMapping"("sectionId");

-- CreateIndex
CREATE UNIQUE INDEX "LmsCourseMapping_lmsIntegrationId_sectionId_key" ON "LmsCourseMapping"("lmsIntegrationId", "sectionId");

-- CreateIndex
CREATE UNIQUE INDEX "LmsCourseMapping_lmsIntegrationId_lmsCourseId_key" ON "LmsCourseMapping"("lmsIntegrationId", "lmsCourseId");

-- CreateIndex
CREATE INDEX "LmsSyncLog_lmsIntegrationId_startedAt_idx" ON "LmsSyncLog"("lmsIntegrationId", "startedAt");

-- CreateIndex
CREATE INDEX "LmsWebhookEvent_lmsIntegrationId_eventType_idx" ON "LmsWebhookEvent"("lmsIntegrationId", "eventType");

-- CreateIndex
CREATE UNIQUE INDEX "LmsWebhookEvent_lmsIntegrationId_eventId_key" ON "LmsWebhookEvent"("lmsIntegrationId", "eventId");

-- CreateIndex
CREATE INDEX "PredictiveModelRun_modelName_runAt_idx" ON "PredictiveModelRun"("modelName", "runAt");

-- CreateIndex
CREATE INDEX "PredictiveAlert_studentId_alertType_dismissed_idx" ON "PredictiveAlert"("studentId", "alertType", "dismissed");

-- CreateIndex
CREATE INDEX "PredictiveAlert_score_idx" ON "PredictiveAlert"("score");

-- CreateIndex
CREATE UNIQUE INDEX "AlumniRecord_alumniNumber_key" ON "AlumniRecord"("alumniNumber");

-- AddForeignKey
ALTER TABLE "CompanySupervisor" ADD CONSTRAINT "CompanySupervisor_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "HostCompany"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanySupervisor" ADD CONSTRAINT "CompanySupervisor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OjtPlacement" ADD CONSTRAINT "OjtPlacement_ojtProgramId_fkey" FOREIGN KEY ("ojtProgramId") REFERENCES "OjtProgram"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OjtPlacement" ADD CONSTRAINT "OjtPlacement_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OjtPlacement" ADD CONSTRAINT "OjtPlacement_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "HostCompany"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OjtPlacement" ADD CONSTRAINT "OjtPlacement_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "CompanySupervisor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OjtPlacement" ADD CONSTRAINT "OjtPlacement_facultyAdviserId_fkey" FOREIGN KEY ("facultyAdviserId") REFERENCES "Faculty"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OjtDailyLog" ADD CONSTRAINT "OjtDailyLog_placementId_fkey" FOREIGN KEY ("placementId") REFERENCES "OjtPlacement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OjtEvaluation" ADD CONSTRAINT "OjtEvaluation_placementId_fkey" FOREIGN KEY ("placementId") REFERENCES "OjtPlacement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OjtEvaluation" ADD CONSTRAINT "OjtEvaluation_evaluatorId_fkey" FOREIGN KEY ("evaluatorId") REFERENCES "CompanySupervisor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OjtSiteVisit" ADD CONSTRAINT "OjtSiteVisit_placementId_fkey" FOREIGN KEY ("placementId") REFERENCES "OjtPlacement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GraduateStudent" ADD CONSTRAINT "GraduateStudent_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GraduateStudent" ADD CONSTRAINT "GraduateStudent_graduateProgramId_fkey" FOREIGN KEY ("graduateProgramId") REFERENCES "GraduateProgram"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GraduateStudent" ADD CONSTRAINT "GraduateStudent_adviserId_fkey" FOREIGN KEY ("adviserId") REFERENCES "Faculty"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ThesisProposal" ADD CONSTRAINT "ThesisProposal_graduateStudentId_fkey" FOREIGN KEY ("graduateStudentId") REFERENCES "GraduateStudent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Thesis" ADD CONSTRAINT "Thesis_graduateStudentId_fkey" FOREIGN KEY ("graduateStudentId") REFERENCES "GraduateStudent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DefenseSchedule" ADD CONSTRAINT "DefenseSchedule_graduateStudentId_fkey" FOREIGN KEY ("graduateStudentId") REFERENCES "GraduateStudent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DefenseSchedule" ADD CONSTRAINT "DefenseSchedule_thesisId_fkey" FOREIGN KEY ("thesisId") REFERENCES "Thesis"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DefensePanelMember" ADD CONSTRAINT "DefensePanelMember_thesisId_fkey" FOREIGN KEY ("thesisId") REFERENCES "Thesis"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DefensePanelMember" ADD CONSTRAINT "DefensePanelMember_facultyId_fkey" FOREIGN KEY ("facultyId") REFERENCES "Faculty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Publication" ADD CONSTRAINT "Publication_graduateStudentId_fkey" FOREIGN KEY ("graduateStudentId") REFERENCES "GraduateStudent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IssuedCredential" ADD CONSTRAINT "IssuedCredential_credentialDefinitionId_fkey" FOREIGN KEY ("credentialDefinitionId") REFERENCES "CredentialDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IssuedCredential" ADD CONSTRAINT "IssuedCredential_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployerAccount" ADD CONSTRAINT "EmployerAccount_employerId_fkey" FOREIGN KEY ("employerId") REFERENCES "Employer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployerAccount" ADD CONSTRAINT "EmployerAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlumniEventRegistration" ADD CONSTRAINT "AlumniEventRegistration_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "AlumniEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlumniEventRegistration" ADD CONSTRAINT "AlumniEventRegistration_alumniId_fkey" FOREIGN KEY ("alumniId") REFERENCES "AlumniRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Donation" ADD CONSTRAINT "Donation_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "GivingCampaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Donation" ADD CONSTRAINT "Donation_alumniId_fkey" FOREIGN KEY ("alumniId") REFERENCES "AlumniRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlumniMentorship" ADD CONSTRAINT "AlumniMentorship_mentorAlumniId_fkey" FOREIGN KEY ("mentorAlumniId") REFERENCES "AlumniRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlumniMentorship" ADD CONSTRAINT "AlumniMentorship_menteeStudentId_fkey" FOREIGN KEY ("menteeStudentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlumniChapter" ADD CONSTRAINT "AlumniChapter_coordinatorAlumniId_fkey" FOREIGN KEY ("coordinatorAlumniId") REFERENCES "AlumniRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LmsCourseMapping" ADD CONSTRAINT "LmsCourseMapping_lmsIntegrationId_fkey" FOREIGN KEY ("lmsIntegrationId") REFERENCES "LmsIntegration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LmsCourseMapping" ADD CONSTRAINT "LmsCourseMapping_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LmsSyncLog" ADD CONSTRAINT "LmsSyncLog_lmsIntegrationId_fkey" FOREIGN KEY ("lmsIntegrationId") REFERENCES "LmsIntegration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LmsWebhookEvent" ADD CONSTRAINT "LmsWebhookEvent_lmsIntegrationId_fkey" FOREIGN KEY ("lmsIntegrationId") REFERENCES "LmsIntegration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PredictiveAlert" ADD CONSTRAINT "PredictiveAlert_modelRunId_fkey" FOREIGN KEY ("modelRunId") REFERENCES "PredictiveModelRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PredictiveAlert" ADD CONSTRAINT "PredictiveAlert_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

