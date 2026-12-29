-- CreateEnum
CREATE TYPE "CEStudentStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "CEProgramCategory" AS ENUM ('PROFESSIONAL_DEVELOPMENT', 'TECHNICAL_SKILLS', 'BUSINESS_MANAGEMENT', 'HEALTHCARE', 'EDUCATION', 'LAW_AND_GOVERNANCE', 'LANGUAGE', 'ARTS_AND_HUMANITIES', 'IT_AND_COMPUTING', 'CUSTOM_SHORT_COURSE');

-- CreateEnum
CREATE TYPE "DeliveryMode" AS ENUM ('IN_PERSON', 'ONLINE', 'HYBRID', 'BLENDED', 'SELF_PACED');

-- CreateEnum
CREATE TYPE "CPDUnitType" AS ENUM ('FORMAL_EDUCATION', 'NON_FORMAL_LEARNING', 'PROFESSIONAL_WORK', 'EXPERIENCE', 'SELF_DIRECTED_LEARNING');

-- CreateEnum
CREATE TYPE "OfferingStatus" AS ENUM ('PLANNED', 'OPEN', 'ENROLLMENT_CLOSED', 'ONGOING', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CPEEnrollmentStatus" AS ENUM ('ENROLLED', 'CANCELLED', 'IN_PROGRESS', 'COMPLETED', 'FAILED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "AccreditationStatus" AS ENUM ('PENDING', 'ACTIVE', 'EXPIRED', 'SUSPENDED', 'REVOKED', 'RENEWAL_PENDING');

-- CreateEnum
CREATE TYPE "CPDSource" AS ENUM ('INSTITUTIONAL_PROGRAM', 'EXTERNAL_PROVIDER', 'SELF_REPORTED', 'PROFESSIONAL_WORK', 'FORMAL_EDUCATION');

-- CreateEnum
CREATE TYPE "ExamAttemptResult" AS ENUM ('PENDING', 'PASSED', 'FAILED', 'CONDITIONAL', 'DEFERRED');

-- CreateEnum
CREATE TYPE "ReviewProgramStatus" AS ENUM ('PLANNED', 'OPEN', 'ONGOING', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReviewEnrollmentStatus" AS ENUM ('ENROLLED', 'CANCELLED', 'COMPLETED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "ETEEAPStatus" AS ENUM ('APPLICATION', 'DOCUMENT_REVIEW', 'ASSESSMENT_SCHEDULED', 'ASSESSMENT_IN_PROGRESS', 'PANEL_DELIBERATION', 'DECISION_PENDING', 'APPROVED', 'REJECTED', 'CONDITIONAL', 'APPROVAL_WITHDRAWN');

-- CreateEnum
CREATE TYPE "ETEEAPAssessmentType" AS ENUM ('PORTFOLIO_REVIEW', 'INTERVIEW', 'WRITTEN_EXAM', 'PRACTICAL_DEMONSTRATION', 'SUPERVISED_SITE_VISIT');

-- CreateEnum
CREATE TYPE "AssessmentMode" AS ENUM ('IN_PERSON', 'VIDEO_CALL', 'HYBRID');

-- CreateEnum
CREATE TYPE "ETEEAPAssessmentResult" AS ENUM ('PENDING', 'PASSED', 'FAILED', 'RECOMMENDED_FOR_EQUIVALENCY', 'PARTIALLY_RECOMMENDED');

-- CreateEnum
CREATE TYPE "EquivalencyResult" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'PARTIAL', 'PARTIAL_CREDIT');

-- CreateEnum
CREATE TYPE "ETEEAPPanelDecision" AS ENUM ('APPROVE_FOR_ENROLLMENT', 'APPROVE_WITH_CONDITIONS', 'REJECT', 'NEED_MORE_EVIDENCE', 'DEFER');

-- CreateEnum
CREATE TYPE "ETEEAPDecisionType" AS ENUM ('FULL_EQUIVALENCY', 'PARTIAL_EQUIVALENCY', 'REJECTED', 'DEFERRED');

-- AlterEnum
ALTER TYPE "AttendanceStatus" ADD VALUE 'PARTIAL';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "DocumentKind" ADD VALUE 'CPD_CERTIFICATE';
ALTER TYPE "DocumentKind" ADD VALUE 'LICENSURE_REVIEW_COMPLETION';
ALTER TYPE "DocumentKind" ADD VALUE 'ETEEAP_DECISION_LETTER';
ALTER TYPE "DocumentKind" ADD VALUE 'ETEEAP_EQUIVALENCY_CERTIFICATE';
ALTER TYPE "DocumentKind" ADD VALUE 'CPE_COMPLETION_CERTIFICATE';

-- AlterEnum
ALTER TYPE "PaymentMethod" ADD VALUE 'CPE_FEE';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Role" ADD VALUE 'CE_ADMINISTRATOR';
ALTER TYPE "Role" ADD VALUE 'PRC_LIAISON';
ALTER TYPE "Role" ADD VALUE 'BOARD_REVIEW_COORDINATOR';

-- AlterTable
ALTER TABLE "AlumniRecord" ADD COLUMN     "cpdAlumni" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Faculty" ADD COLUMN     "isEteeapAssessor" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "ceStudentId" TEXT;

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "isEteeapStudent" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "SequenceCounter" (
    "key" TEXT NOT NULL,
    "lastValue" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SequenceCounter_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "ContinuingEducationStudent" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "ceStudentNumber" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "middleName" TEXT,
    "lastName" TEXT NOT NULL,
    "suffix" TEXT,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "dateOfBirth" TIMESTAMP(3),
    "address" TEXT,
    "city" TEXT,
    "province" TEXT,
    "region" TEXT,
    "nationality" TEXT NOT NULL DEFAULT 'Filipino',
    "employer" TEXT,
    "jobTitle" TEXT,
    "prcLicenseNumber" TEXT,
    "prcLicenseType" TEXT,
    "prcLicenseExpiresAt" TIMESTAMP(3),
    "photoUrl" TEXT,
    "status" "CEStudentStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContinuingEducationStudent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContinuingEducationProgram" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "category" "CEProgramCategory" NOT NULL,
    "deliveryMode" "DeliveryMode" NOT NULL DEFAULT 'ONLINE',
    "durationHours" DECIMAL(6,2) NOT NULL,
    "cpdUnits" DECIMAL(5,2) NOT NULL,
    "cpdUnitType" "CPDUnitType",
    "cpdCompetencyArea" TEXT,
    "prcProfession" TEXT,
    "targetAudience" TEXT,
    "prerequisites" TEXT,
    "learningOutcomesJson" JSONB NOT NULL,
    "modulesJson" JSONB,
    "assessmentMethod" TEXT,
    "passingCriteria" TEXT,
    "fee" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'PHP',
    "offerStartDate" TIMESTAMP(3),
    "offerEndDate" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "requiresAttendance" BOOLEAN NOT NULL DEFAULT true,
    "minimumAttendancePercent" INTEGER NOT NULL DEFAULT 80,
    "credentialsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContinuingEducationProgram_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CPEOffering" (
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "offeringCode" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "scheduleJson" JSONB,
    "venue" TEXT,
    "meetingUrl" TEXT,
    "instructorIdsJson" JSONB NOT NULL,
    "externalInstructorsJson" JSONB,
    "capacity" INTEGER NOT NULL,
    "enrolledCount" INTEGER NOT NULL DEFAULT 0,
    "freeOffering" BOOLEAN NOT NULL DEFAULT false,
    "status" "OfferingStatus" NOT NULL DEFAULT 'PLANNED',
    "enrollmentOpenAt" TIMESTAMP(3),
    "enrollmentCloseAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CPEOffering_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CPEEnrollment" (
    "id" TEXT NOT NULL,
    "offeringId" TEXT NOT NULL,
    "ceStudentId" TEXT NOT NULL,
    "studentId" TEXT,
    "enrollmentNumber" TEXT NOT NULL,
    "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "enrolledById" TEXT NOT NULL,
    "status" "CPEEnrollmentStatus" NOT NULL DEFAULT 'ENROLLED',
    "assessmentScore" DOUBLE PRECISION,
    "assessmentResult" TEXT,
    "completedAt" TIMESTAMP(3),
    "certificateId" TEXT,
    "feeAssessmentId" TEXT,
    "feePaid" BOOLEAN NOT NULL DEFAULT false,
    "feeAmount" DECIMAL(12,2) NOT NULL,
    "paymentReference" TEXT,
    "feedbackSubmitted" BOOLEAN NOT NULL DEFAULT false,
    "feedbackScore" INTEGER,
    "feedbackText" TEXT,

    CONSTRAINT "CPEEnrollment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CPEAttendance" (
    "id" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "sessionDate" TIMESTAMP(3) NOT NULL,
    "sessionTopic" TEXT,
    "status" "AttendanceStatus" NOT NULL DEFAULT 'ABSENT',
    "minutesAttended" INTEGER,
    "recordedById" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CPEAttendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CPDAccreditationRecord" (
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "prcAccreditationNumber" TEXT NOT NULL,
    "prcAccreditedUnits" DECIMAL(5,2) NOT NULL,
    "accreditedDate" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "prcProfession" TEXT NOT NULL,
    "competencyArea" TEXT,
    "accreditationBlobUrl" TEXT,
    "status" "AccreditationStatus" NOT NULL DEFAULT 'ACTIVE',
    "renewalRequestedAt" TIMESTAMP(3),
    "renewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CPDAccreditationRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CPDRecord" (
    "id" TEXT NOT NULL,
    "ceStudentId" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "enrollmentId" TEXT,
    "externalProviderId" TEXT,
    "source" "CPDSource" NOT NULL,
    "units" DECIMAL(5,2) NOT NULL,
    "unitType" "CPDUnitType",
    "competencyArea" TEXT,
    "prcProfession" TEXT NOT NULL,
    "activityDate" TIMESTAMP(3) NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "certificateBlobUrl" TEXT,
    "certificateNumber" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "verifiedById" TEXT,
    "verificationNote" TEXT,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CPDRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CPDCertificate" (
    "id" TEXT NOT NULL,
    "certificateNumber" TEXT NOT NULL,
    "ceStudentId" TEXT NOT NULL,
    "enrollmentId" TEXT,
    "programId" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issuedById" TEXT NOT NULL,
    "totalUnits" DECIMAL(5,2) NOT NULL,
    "unitType" "CPDUnitType",
    "competencyArea" TEXT,
    "prcProfession" TEXT NOT NULL,
    "certificateBlobUrl" TEXT NOT NULL,
    "verificationCode" TEXT NOT NULL,
    "verificationUrl" TEXT NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "revokedById" TEXT,
    "revocationReason" TEXT,

    CONSTRAINT "CPDCertificate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LicensureProgram" (
    "id" TEXT NOT NULL,
    "program" TEXT NOT NULL,
    "prcExamName" TEXT NOT NULL,
    "prcBoard" TEXT NOT NULL,
    "licenseAbbreviation" TEXT NOT NULL,
    "examFrequency" TEXT NOT NULL,
    "typicalExamMonthsJson" JSONB NOT NULL,
    "reviewProviderIdsJson" JSONB,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LicensureProgram_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LicensureExamAttempt" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "licensureProgramId" TEXT NOT NULL,
    "examDate" TIMESTAMP(3) NOT NULL,
    "examVenue" TEXT,
    "admitCardBlobUrl" TEXT,
    "result" "ExamAttemptResult" NOT NULL DEFAULT 'PENDING',
    "resultReleasedAt" TIMESTAMP(3),
    "overallRating" DOUBLE PRECISION,
    "passingScore" DOUBLE PRECISION,
    "ratingBreakdownJson" JSONB,
    "licenseNumber" TEXT,
    "licenseIssuedAt" TIMESTAMP(3),
    "licenseExpiresAt" TIMESTAMP(3),
    "prcRegistrationDate" TIMESTAMP(3),
    "remarks" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "verifiedById" TEXT,
    "isFirstTimeTaker" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LicensureExamAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LicensureReviewProgram" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "licensureProgramId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "scheduleJson" JSONB,
    "fee" DECIMAL(12,2),
    "instructorIdsJson" JSONB,
    "venue" TEXT,
    "isOnline" BOOLEAN NOT NULL DEFAULT false,
    "capacity" INTEGER,
    "status" "ReviewProgramStatus" NOT NULL DEFAULT 'PLANNED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LicensureReviewProgram_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LicensureReviewEnrollment" (
    "id" TEXT NOT NULL,
    "reviewProgramId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "enrolledById" TEXT NOT NULL,
    "feePaid" BOOLEAN NOT NULL DEFAULT false,
    "paymentReference" TEXT,
    "attended" BOOLEAN NOT NULL DEFAULT false,
    "attendanceCount" INTEGER NOT NULL DEFAULT 0,
    "status" "ReviewEnrollmentStatus" NOT NULL DEFAULT 'ENROLLED',
    "completedAt" TIMESTAMP(3),
    "feedback" TEXT,

    CONSTRAINT "LicensureReviewEnrollment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ETEEAPApplication" (
    "id" TEXT NOT NULL,
    "applicantName" TEXT NOT NULL,
    "applicantEmail" TEXT NOT NULL,
    "applicantPhone" TEXT,
    "dateOfBirth" TIMESTAMP(3) NOT NULL,
    "address" TEXT,
    "ceStudentId" TEXT,
    "applicationNumber" TEXT NOT NULL,
    "targetProgram" TEXT NOT NULL,
    "targetCurriculumId" TEXT NOT NULL,
    "currentJobTitle" TEXT NOT NULL,
    "currentEmployer" TEXT NOT NULL,
    "yearsOfWorkExperience" INTEGER NOT NULL,
    "priorEducationJson" JSONB NOT NULL,
    "professionalCertificationsJson" JSONB,
    "priorLearningSummary" TEXT NOT NULL,
    "portfolioBlobUrl" TEXT,
    "status" "ETEEAPStatus" NOT NULL DEFAULT 'APPLICATION',
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNotes" TEXT,
    "assessmentPanelIdsJson" JSONB,
    "assessmentScheduledAt" TIMESTAMP(3),
    "assessmentStartedAt" TIMESTAMP(3),
    "assessmentCompletedAt" TIMESTAMP(3),
    "decision" "ETEEAPDecisionType",
    "decisionAt" TIMESTAMP(3),
    "decisionById" TEXT,
    "decisionNotes" TEXT,
    "enrolledAt" TIMESTAMP(3),
    "convertedStudentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ETEEAPApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ETEEAPAssessment" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "assessmentType" "ETEEAPAssessmentType" NOT NULL,
    "assessorId" TEXT NOT NULL,
    "assessmentDate" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER,
    "venue" TEXT,
    "mode" "AssessmentMode" NOT NULL DEFAULT 'IN_PERSON',
    "evidenceReviewedJson" JSONB NOT NULL,
    "assessmentNotes" TEXT NOT NULL,
    "recommendations" TEXT,
    "score" DOUBLE PRECISION,
    "overallRating" TEXT,
    "result" "ETEEAPAssessmentResult" NOT NULL DEFAULT 'PENDING',
    "attachmentsJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ETEEAPAssessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ETEEAPEquivalencyEntry" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "subjectId" TEXT,
    "equivalencyDescription" TEXT NOT NULL,
    "priorLearningSource" TEXT NOT NULL,
    "hoursCompleted" INTEGER,
    "evidenceBlobUrlsJson" JSONB,
    "assessmentResult" "EquivalencyResult" NOT NULL DEFAULT 'PENDING',
    "assessmentNotes" TEXT,
    "creditUnits" INTEGER,
    "gradeEquivalent" TEXT,
    "approvedByPanel" BOOLEAN NOT NULL DEFAULT false,
    "panelNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ETEEAPEquivalencyEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ETEEAPPanelDeliberation" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "deliberationDate" TIMESTAMP(3) NOT NULL,
    "panelMemberIdsJson" JSONB NOT NULL,
    "deliberationsNotes" TEXT NOT NULL,
    "decision" "ETEEAPPanelDecision" NOT NULL,
    "approvedCredits" INTEGER NOT NULL DEFAULT 0,
    "rejectedCredits" INTEGER NOT NULL DEFAULT 0,
    "pendingCredits" INTEGER NOT NULL DEFAULT 0,
    "nextSteps" TEXT,
    "minutesBlobUrl" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ETEEAPPanelDeliberation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ETEEAPDecision" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "decision" "ETEEAPDecisionType" NOT NULL,
    "approvedCredits" INTEGER NOT NULL DEFAULT 0,
    "remainingCredits" INTEGER NOT NULL DEFAULT 0,
    "remainingSubjectsJson" JSONB,
    "conditions" TEXT,
    "conditionsDeadline" TIMESTAMP(3),
    "decisionDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decisionById" TEXT NOT NULL,
    "decisionNotes" TEXT NOT NULL,
    "officialLetterBlobUrl" TEXT,

    CONSTRAINT "ETEEAPDecision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExternalCPDProvider" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "contactEmail" TEXT NOT NULL,
    "contactPhone" TEXT,
    "website" TEXT,
    "address" TEXT,
    "prcAccreditationNumber" TEXT,
    "prcAccreditedUntil" TIMESTAMP(3),
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "verifiedAt" TIMESTAMP(3),
    "verifiedById" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExternalCPDProvider_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ContinuingEducationStudent_userId_key" ON "ContinuingEducationStudent"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ContinuingEducationStudent_ceStudentNumber_key" ON "ContinuingEducationStudent"("ceStudentNumber");

-- CreateIndex
CREATE UNIQUE INDEX "ContinuingEducationStudent_email_key" ON "ContinuingEducationStudent"("email");

-- CreateIndex
CREATE INDEX "ContinuingEducationStudent_email_idx" ON "ContinuingEducationStudent"("email");

-- CreateIndex
CREATE INDEX "ContinuingEducationStudent_prcLicenseNumber_idx" ON "ContinuingEducationStudent"("prcLicenseNumber");

-- CreateIndex
CREATE INDEX "ContinuingEducationStudent_status_idx" ON "ContinuingEducationStudent"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ContinuingEducationProgram_code_key" ON "ContinuingEducationProgram"("code");

-- CreateIndex
CREATE INDEX "ContinuingEducationProgram_category_isActive_idx" ON "ContinuingEducationProgram"("category", "isActive");

-- CreateIndex
CREATE INDEX "ContinuingEducationProgram_prcProfession_isActive_idx" ON "ContinuingEducationProgram"("prcProfession", "isActive");

-- CreateIndex
CREATE INDEX "ContinuingEducationProgram_cpdUnitType_idx" ON "ContinuingEducationProgram"("cpdUnitType");

-- CreateIndex
CREATE UNIQUE INDEX "CPEOffering_offeringCode_key" ON "CPEOffering"("offeringCode");

-- CreateIndex
CREATE INDEX "CPEOffering_programId_startDate_idx" ON "CPEOffering"("programId", "startDate");

-- CreateIndex
CREATE INDEX "CPEOffering_status_idx" ON "CPEOffering"("status");

-- CreateIndex
CREATE UNIQUE INDEX "CPEEnrollment_enrollmentNumber_key" ON "CPEEnrollment"("enrollmentNumber");

-- CreateIndex
CREATE INDEX "CPEEnrollment_ceStudentId_status_idx" ON "CPEEnrollment"("ceStudentId", "status");

-- CreateIndex
CREATE INDEX "CPEEnrollment_offeringId_status_idx" ON "CPEEnrollment"("offeringId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "CPEEnrollment_offeringId_ceStudentId_key" ON "CPEEnrollment"("offeringId", "ceStudentId");

-- CreateIndex
CREATE INDEX "CPEAttendance_enrollmentId_idx" ON "CPEAttendance"("enrollmentId");

-- CreateIndex
CREATE UNIQUE INDEX "CPEAttendance_enrollmentId_sessionDate_key" ON "CPEAttendance"("enrollmentId", "sessionDate");

-- CreateIndex
CREATE UNIQUE INDEX "CPDAccreditationRecord_prcAccreditationNumber_key" ON "CPDAccreditationRecord"("prcAccreditationNumber");

-- CreateIndex
CREATE INDEX "CPDAccreditationRecord_programId_status_idx" ON "CPDAccreditationRecord"("programId", "status");

-- CreateIndex
CREATE INDEX "CPDAccreditationRecord_prcProfession_status_idx" ON "CPDAccreditationRecord"("prcProfession", "status");

-- CreateIndex
CREATE INDEX "CPDAccreditationRecord_expiresAt_idx" ON "CPDAccreditationRecord"("expiresAt");

-- CreateIndex
CREATE INDEX "CPDRecord_ceStudentId_prcProfession_activityDate_idx" ON "CPDRecord"("ceStudentId", "prcProfession", "activityDate");

-- CreateIndex
CREATE INDEX "CPDRecord_verified_createdAt_idx" ON "CPDRecord"("verified", "createdAt");

-- CreateIndex
CREATE INDEX "CPDRecord_prcProfession_activityDate_idx" ON "CPDRecord"("prcProfession", "activityDate");

-- CreateIndex
CREATE UNIQUE INDEX "CPDCertificate_certificateNumber_key" ON "CPDCertificate"("certificateNumber");

-- CreateIndex
CREATE UNIQUE INDEX "CPDCertificate_verificationCode_key" ON "CPDCertificate"("verificationCode");

-- CreateIndex
CREATE INDEX "CPDCertificate_ceStudentId_issuedAt_idx" ON "CPDCertificate"("ceStudentId", "issuedAt");

-- CreateIndex
CREATE INDEX "CPDCertificate_certificateNumber_idx" ON "CPDCertificate"("certificateNumber");

-- CreateIndex
CREATE INDEX "CPDCertificate_verificationCode_idx" ON "CPDCertificate"("verificationCode");

-- CreateIndex
CREATE INDEX "LicensureProgram_program_isActive_idx" ON "LicensureProgram"("program", "isActive");

-- CreateIndex
CREATE INDEX "LicensureExamAttempt_studentId_examDate_idx" ON "LicensureExamAttempt"("studentId", "examDate");

-- CreateIndex
CREATE INDEX "LicensureExamAttempt_licensureProgramId_result_idx" ON "LicensureExamAttempt"("licensureProgramId", "result");

-- CreateIndex
CREATE INDEX "LicensureReviewProgram_licensureProgramId_status_idx" ON "LicensureReviewProgram"("licensureProgramId", "status");

-- CreateIndex
CREATE INDEX "LicensureReviewEnrollment_studentId_status_idx" ON "LicensureReviewEnrollment"("studentId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "LicensureReviewEnrollment_reviewProgramId_studentId_key" ON "LicensureReviewEnrollment"("reviewProgramId", "studentId");

-- CreateIndex
CREATE UNIQUE INDEX "ETEEAPApplication_applicationNumber_key" ON "ETEEAPApplication"("applicationNumber");

-- CreateIndex
CREATE INDEX "ETEEAPApplication_status_submittedAt_idx" ON "ETEEAPApplication"("status", "submittedAt");

-- CreateIndex
CREATE INDEX "ETEEAPApplication_targetProgram_status_idx" ON "ETEEAPApplication"("targetProgram", "status");

-- CreateIndex
CREATE INDEX "ETEEAPApplication_applicationNumber_idx" ON "ETEEAPApplication"("applicationNumber");

-- CreateIndex
CREATE INDEX "ETEEAPAssessment_applicationId_assessmentType_idx" ON "ETEEAPAssessment"("applicationId", "assessmentType");

-- CreateIndex
CREATE INDEX "ETEEAPEquivalencyEntry_applicationId_assessmentResult_idx" ON "ETEEAPEquivalencyEntry"("applicationId", "assessmentResult");

-- CreateIndex
CREATE INDEX "ETEEAPEquivalencyEntry_subjectId_idx" ON "ETEEAPEquivalencyEntry"("subjectId");

-- CreateIndex
CREATE INDEX "ETEEAPPanelDeliberation_applicationId_idx" ON "ETEEAPPanelDeliberation"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "ETEEAPDecision_applicationId_key" ON "ETEEAPDecision"("applicationId");

-- CreateIndex
CREATE INDEX "ETEEAPDecision_decision_decisionDate_idx" ON "ETEEAPDecision"("decision", "decisionDate");

-- CreateIndex
CREATE INDEX "ExternalCPDProvider_isVerified_isActive_idx" ON "ExternalCPDProvider"("isVerified", "isActive");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_ceStudentId_fkey" FOREIGN KEY ("ceStudentId") REFERENCES "ContinuingEducationStudent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContinuingEducationStudent" ADD CONSTRAINT "ContinuingEducationStudent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CPEOffering" ADD CONSTRAINT "CPEOffering_programId_fkey" FOREIGN KEY ("programId") REFERENCES "ContinuingEducationProgram"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CPEEnrollment" ADD CONSTRAINT "CPEEnrollment_offeringId_fkey" FOREIGN KEY ("offeringId") REFERENCES "CPEOffering"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CPEEnrollment" ADD CONSTRAINT "CPEEnrollment_ceStudentId_fkey" FOREIGN KEY ("ceStudentId") REFERENCES "ContinuingEducationStudent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CPEEnrollment" ADD CONSTRAINT "CPEEnrollment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CPEAttendance" ADD CONSTRAINT "CPEAttendance_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "CPEEnrollment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CPDAccreditationRecord" ADD CONSTRAINT "CPDAccreditationRecord_programId_fkey" FOREIGN KEY ("programId") REFERENCES "ContinuingEducationProgram"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CPDRecord" ADD CONSTRAINT "CPDRecord_ceStudentId_fkey" FOREIGN KEY ("ceStudentId") REFERENCES "ContinuingEducationStudent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CPDRecord" ADD CONSTRAINT "CPDRecord_programId_fkey" FOREIGN KEY ("programId") REFERENCES "ContinuingEducationProgram"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CPDRecord" ADD CONSTRAINT "CPDRecord_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "CPEEnrollment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CPDRecord" ADD CONSTRAINT "CPDRecord_externalProviderId_fkey" FOREIGN KEY ("externalProviderId") REFERENCES "ExternalCPDProvider"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CPDCertificate" ADD CONSTRAINT "CPDCertificate_ceStudentId_fkey" FOREIGN KEY ("ceStudentId") REFERENCES "ContinuingEducationStudent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicensureExamAttempt" ADD CONSTRAINT "LicensureExamAttempt_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicensureExamAttempt" ADD CONSTRAINT "LicensureExamAttempt_licensureProgramId_fkey" FOREIGN KEY ("licensureProgramId") REFERENCES "LicensureProgram"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicensureReviewProgram" ADD CONSTRAINT "LicensureReviewProgram_licensureProgramId_fkey" FOREIGN KEY ("licensureProgramId") REFERENCES "LicensureProgram"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicensureReviewEnrollment" ADD CONSTRAINT "LicensureReviewEnrollment_reviewProgramId_fkey" FOREIGN KEY ("reviewProgramId") REFERENCES "LicensureReviewProgram"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicensureReviewEnrollment" ADD CONSTRAINT "LicensureReviewEnrollment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ETEEAPApplication" ADD CONSTRAINT "ETEEAPApplication_targetCurriculumId_fkey" FOREIGN KEY ("targetCurriculumId") REFERENCES "Curriculum"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ETEEAPAssessment" ADD CONSTRAINT "ETEEAPAssessment_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "ETEEAPApplication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ETEEAPEquivalencyEntry" ADD CONSTRAINT "ETEEAPEquivalencyEntry_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "ETEEAPApplication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ETEEAPEquivalencyEntry" ADD CONSTRAINT "ETEEAPEquivalencyEntry_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ETEEAPPanelDeliberation" ADD CONSTRAINT "ETEEAPPanelDeliberation_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "ETEEAPApplication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ETEEAPDecision" ADD CONSTRAINT "ETEEAPDecision_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "ETEEAPApplication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

