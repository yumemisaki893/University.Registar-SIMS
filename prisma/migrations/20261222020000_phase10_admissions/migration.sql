-- CreateEnum
CREATE TYPE "EducationLevel" AS ENUM ('JUNIOR_HIGH', 'SENIOR_HIGH', 'SHS', 'STRAND', 'COLLEGE', 'GRADUATE');

-- CreateEnum
CREATE TYPE "ApplicantType" AS ENUM ('FRESHMEN', 'TRANSFER', 'SHIFTEE', 'SECOND_DEGREE', 'INTERNATIONAL', 'RETURNEE', 'CROSS_ENROLLEE');

-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'DOCUMENTS_INCOMPLETE', 'EXAM_SCHEDULED', 'EXAM_COMPLETED', 'INTERVIEW_SCHEDULED', 'INTERVIEW_COMPLETED', 'FOR_DECISION', 'WAITLISTED', 'OFFER_ISSUED', 'OFFER_ACCEPTED', 'OFFER_DECLINED', 'OFFER_EXPIRED', 'ADMITTED', 'REJECTED', 'WITHDRAWN', 'CONVERTED');

-- CreateEnum
CREATE TYPE "RequirementStatus" AS ENUM ('PENDING', 'UPLOADED', 'VERIFIED', 'REJECTED', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "InterviewMode" AS ENUM ('IN_PERSON', 'VIDEO_CALL', 'PHONE');

-- CreateEnum
CREATE TYPE "InterviewStatus" AS ENUM ('SCHEDULED', 'COMPLETED', 'CANCELLED', 'RESCHEDULED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "InterviewRecommendation" AS ENUM ('STRONGLY_RECOMMEND', 'RECOMMEND', 'NEUTRAL', 'NOT_RECOMMEND');

-- CreateEnum
CREATE TYPE "DecisionType" AS ENUM ('ADMIT', 'REJECT', 'WAITLIST', 'CONDITIONAL_ADMIT', 'DEFER', 'TRANSFER_TO_ANOTHER_PROGRAM');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "DocumentKind" ADD VALUE 'OFFER_LETTER';
ALTER TYPE "DocumentKind" ADD VALUE 'ACCEPTANCE_FORM';
ALTER TYPE "DocumentKind" ADD VALUE 'APPLICATION_RECEIPT';
ALTER TYPE "DocumentKind" ADD VALUE 'EXAM_ADMIT_CARD';
ALTER TYPE "DocumentKind" ADD VALUE 'ENROLLMENT_RESERVATION_SLIP';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PaymentMethod" ADD VALUE 'APPLICATION_FEE';
ALTER TYPE "PaymentMethod" ADD VALUE 'RESERVATION_FEE';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Role" ADD VALUE 'APPLICANT';
ALTER TYPE "Role" ADD VALUE 'ADMISSIONS_OFFICER';
ALTER TYPE "Role" ADD VALUE 'ADMISSIONS_EVALUATOR';

-- AlterTable
ALTER TABLE "GeneratedId" ADD COLUMN     "isProvisional" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "applicantId" TEXT,
ALTER COLUMN "studentId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "ScholarshipGrant" ADD COLUMN     "applicantId" TEXT,
ALTER COLUMN "studentId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "convertedFromApplicationId" TEXT,
ADD COLUMN     "reverseConversionPending" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "TransferCredit" ADD COLUMN     "applicantId" TEXT,
ADD COLUMN     "applicationId" TEXT,
ALTER COLUMN "studentId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "ApplicationCycle" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "academicYear" TEXT NOT NULL,
    "semester" TEXT NOT NULL,
    "termId" TEXT,
    "opensAt" TIMESTAMP(3) NOT NULL,
    "closesAt" TIMESTAMP(3) NOT NULL,
    "decisionBy" TIMESTAMP(3) NOT NULL,
    "acceptanceBy" TIMESTAMP(3) NOT NULL,
    "enrollmentStart" TIMESTAMP(3) NOT NULL,
    "enrollmentEnd" TIMESTAMP(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "applicantTypesJson" JSONB NOT NULL,
    "applicationFeeAmount" DECIMAL(12,2),
    "applicationFeeWaived" BOOLEAN NOT NULL DEFAULT false,
    "campusId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApplicationCycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgramSlot" (
    "id" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "program" TEXT NOT NULL,
    "yearLevel" INTEGER NOT NULL DEFAULT 1,
    "quota" INTEGER NOT NULL,
    "reservedSlotsJson" JSONB,
    "checklistOverridesJson" JSONB,
    "waitlistEnabled" BOOLEAN NOT NULL DEFAULT true,
    "waitlistMax" INTEGER NOT NULL DEFAULT 50,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProgramSlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Applicant" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "email" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "middleName" TEXT,
    "lastName" TEXT NOT NULL,
    "suffix" TEXT,
    "dateOfBirth" TIMESTAMP(3) NOT NULL,
    "gender" TEXT NOT NULL,
    "mobileNumber" TEXT,
    "address" TEXT,
    "city" TEXT,
    "province" TEXT,
    "region" TEXT NOT NULL,
    "nationality" TEXT NOT NULL DEFAULT 'Filipino',
    "lrn" TEXT,
    "isInternational" BOOLEAN NOT NULL DEFAULT false,
    "passportNumber" TEXT,
    "visaStatus" TEXT,
    "photoUrl" TEXT,
    "applicationToken" TEXT NOT NULL,
    "tokenHash" TEXT,
    "tokenExpiresAt" TIMESTAMP(3),
    "conversionStudentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Applicant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicantGuardian" (
    "id" TEXT NOT NULL,
    "applicantId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "relationship" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ApplicantGuardian_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicantEducation" (
    "id" TEXT NOT NULL,
    "applicantId" TEXT NOT NULL,
    "level" "EducationLevel" NOT NULL,
    "institutionName" TEXT NOT NULL,
    "institutionAddress" TEXT,
    "programCompleted" TEXT,
    "yearGraduated" INTEGER,
    "generalAverage" DOUBLE PRECISION,
    "honors" TEXT,
    "documentBlobUrl" TEXT,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "verifiedById" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "verificationNote" TEXT,

    CONSTRAINT "ApplicantEducation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Application" (
    "id" TEXT NOT NULL,
    "applicantId" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "applicationNumber" TEXT NOT NULL,
    "applicantType" "ApplicantType" NOT NULL,
    "program" TEXT NOT NULL,
    "yearLevel" INTEGER NOT NULL DEFAULT 1,
    "status" "ApplicationStatus" NOT NULL DEFAULT 'DRAFT',
    "submittedAt" TIMESTAMP(3),
    "withdrawnAt" TIMESTAMP(3),
    "withdrawalReason" TEXT,
    "snapshotJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Application_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicationDocument" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "documentCode" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "requirementStatus" "RequirementStatus" NOT NULL DEFAULT 'PENDING',
    "blobUrl" TEXT,
    "uploadedAt" TIMESTAMP(3),
    "uploadedById" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "verifiedById" TEXT,
    "rejectionReason" TEXT,
    "notes" TEXT,
    "isRequired" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ApplicationDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntranceExam" (
    "id" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "examDate" TIMESTAMP(3) NOT NULL,
    "startTime" TIMESTAMP(3) NOT NULL,
    "endTime" TIMESTAMP(3) NOT NULL,
    "venue" TEXT NOT NULL,
    "capacity" INTEGER NOT NULL,
    "registeredCount" INTEGER NOT NULL DEFAULT 0,
    "resultsReleasedAt" TIMESTAMP(3),
    "maxScore" DOUBLE PRECISION NOT NULL DEFAULT 100,
    "passingScore" DOUBLE PRECISION NOT NULL DEFAULT 60,
    "instructions" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EntranceExam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntranceExamSchedule" (
    "id" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "seatNumber" TEXT,
    "room" TEXT,
    "admitCardUrl" TEXT,
    "attended" BOOLEAN,
    "noShow" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EntranceExamSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntranceExamScore" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "verbalScore" DOUBLE PRECISION,
    "quantitativeScore" DOUBLE PRECISION,
    "scienceScore" DOUBLE PRECISION,
    "readingScore" DOUBLE PRECISION,
    "totalScore" DOUBLE PRECISION NOT NULL,
    "percentile" DOUBLE PRECISION,
    "releasedAt" TIMESTAMP(3),
    "recordedById" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EntranceExamScore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Interview" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER NOT NULL DEFAULT 30,
    "interviewerIdsJson" JSONB NOT NULL,
    "venue" TEXT,
    "mode" "InterviewMode" NOT NULL DEFAULT 'IN_PERSON',
    "meetingUrl" TEXT,
    "status" "InterviewStatus" NOT NULL DEFAULT 'SCHEDULED',
    "attended" BOOLEAN NOT NULL DEFAULT false,
    "noShow" BOOLEAN NOT NULL DEFAULT false,
    "scoreJson" JSONB,
    "overallScore" DOUBLE PRECISION,
    "notes" TEXT,
    "recommendation" "InterviewRecommendation",
    "recordedById" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Interview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdmissionDecision" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "decision" "DecisionType" NOT NULL,
    "rationale" TEXT NOT NULL,
    "conditions" TEXT,
    "decidedById" TEXT NOT NULL,
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effectiveFrom" TIMESTAMP(3),
    "notes" TEXT,
    "revokedAt" TIMESTAMP(3),
    "revokedReason" TEXT,

    CONSTRAINT "AdmissionDecision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Offer" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "offerNumber" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issuedById" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "acceptedById" TEXT,
    "declinedAt" TIMESTAMP(3),
    "declinedReason" TEXT,
    "revokedAt" TIMESTAMP(3),
    "revokedReason" TEXT,
    "offerLetterBlobUrl" TEXT,
    "acceptanceFormBlobUrl" TEXT,
    "reservationSlipBlobUrl" TEXT,
    "reservationFeeAssessmentId" TEXT,
    "reservationFeeAmount" DECIMAL(12,2),
    "reservationPaidAt" TIMESTAMP(3),
    "cycleId" TEXT,

    CONSTRAINT "Offer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaitlistEntry" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "program" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "promotedAt" TIMESTAMP(3),
    "demotedAt" TIMESTAMP(3),
    "removedAt" TIMESTAMP(3),
    "removalReason" TEXT,

    CONSTRAINT "WaitlistEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicantConversion" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "convertedById" TEXT NOT NULL,
    "convertedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sourceApplicationSnapshotJson" JSONB NOT NULL,
    "reversedAt" TIMESTAMP(3),
    "reverseReason" TEXT,

    CONSTRAINT "ApplicantConversion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicantCampaign" (
    "id" TEXT NOT NULL,
    "applicantId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "sourceDetail" TEXT,
    "utmParamsJson" JSONB,
    "firstTouchAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApplicantCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicationNumberCounter" (
    "id" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "lastValue" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApplicationNumberCounter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OfferNumberCounter" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "lastValue" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OfferNumberCounter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaitlistPositionCounter" (
    "id" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "program" TEXT NOT NULL,
    "lastValue" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WaitlistPositionCounter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConversionApproval" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,

    CONSTRAINT "ConversionApproval_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ApplicationCycle_code_key" ON "ApplicationCycle"("code");

-- CreateIndex
CREATE INDEX "ApplicationCycle_isActive_academicYear_idx" ON "ApplicationCycle"("isActive", "academicYear");

-- CreateIndex
CREATE INDEX "ApplicationCycle_opensAt_closesAt_idx" ON "ApplicationCycle"("opensAt", "closesAt");

-- CreateIndex
CREATE INDEX "ProgramSlot_cycleId_isActive_idx" ON "ProgramSlot"("cycleId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "ProgramSlot_cycleId_program_yearLevel_key" ON "ProgramSlot"("cycleId", "program", "yearLevel");

-- CreateIndex
CREATE UNIQUE INDEX "Applicant_userId_key" ON "Applicant"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Applicant_email_key" ON "Applicant"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Applicant_applicationToken_key" ON "Applicant"("applicationToken");

-- CreateIndex
CREATE UNIQUE INDEX "Applicant_tokenHash_key" ON "Applicant"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "Applicant_conversionStudentId_key" ON "Applicant"("conversionStudentId");

-- CreateIndex
CREATE INDEX "Applicant_email_idx" ON "Applicant"("email");

-- CreateIndex
CREATE INDEX "Applicant_lrn_idx" ON "Applicant"("lrn");

-- CreateIndex
CREATE INDEX "Applicant_applicationToken_idx" ON "Applicant"("applicationToken");

-- CreateIndex
CREATE INDEX "ApplicantGuardian_applicantId_idx" ON "ApplicantGuardian"("applicantId");

-- CreateIndex
CREATE INDEX "ApplicantEducation_applicantId_level_idx" ON "ApplicantEducation"("applicantId", "level");

-- CreateIndex
CREATE UNIQUE INDEX "Application_applicationNumber_key" ON "Application"("applicationNumber");

-- CreateIndex
CREATE INDEX "Application_cycleId_status_idx" ON "Application"("cycleId", "status");

-- CreateIndex
CREATE INDEX "Application_program_cycleId_status_idx" ON "Application"("program", "cycleId", "status");

-- CreateIndex
CREATE INDEX "Application_applicationNumber_idx" ON "Application"("applicationNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Application_applicantId_cycleId_program_key" ON "Application"("applicantId", "cycleId", "program");

-- CreateIndex
CREATE INDEX "ApplicationDocument_requirementStatus_idx" ON "ApplicationDocument"("requirementStatus");

-- CreateIndex
CREATE UNIQUE INDEX "ApplicationDocument_applicationId_documentCode_key" ON "ApplicationDocument"("applicationId", "documentCode");

-- CreateIndex
CREATE INDEX "EntranceExam_cycleId_examDate_idx" ON "EntranceExam"("cycleId", "examDate");

-- CreateIndex
CREATE INDEX "EntranceExamSchedule_examId_attended_idx" ON "EntranceExamSchedule"("examId", "attended");

-- CreateIndex
CREATE UNIQUE INDEX "EntranceExamSchedule_examId_applicationId_key" ON "EntranceExamSchedule"("examId", "applicationId");

-- CreateIndex
CREATE INDEX "EntranceExamScore_examId_idx" ON "EntranceExamScore"("examId");

-- CreateIndex
CREATE UNIQUE INDEX "EntranceExamScore_applicationId_examId_key" ON "EntranceExamScore"("applicationId", "examId");

-- CreateIndex
CREATE INDEX "Interview_applicationId_idx" ON "Interview"("applicationId");

-- CreateIndex
CREATE INDEX "Interview_scheduledAt_status_idx" ON "Interview"("scheduledAt", "status");

-- CreateIndex
CREATE INDEX "AdmissionDecision_applicationId_idx" ON "AdmissionDecision"("applicationId");

-- CreateIndex
CREATE INDEX "AdmissionDecision_decision_decidedAt_idx" ON "AdmissionDecision"("decision", "decidedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Offer_applicationId_key" ON "Offer"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "Offer_offerNumber_key" ON "Offer"("offerNumber");

-- CreateIndex
CREATE INDEX "Offer_expiresAt_idx" ON "Offer"("expiresAt");

-- CreateIndex
CREATE INDEX "Offer_acceptedAt_idx" ON "Offer"("acceptedAt");

-- CreateIndex
CREATE UNIQUE INDEX "WaitlistEntry_applicationId_key" ON "WaitlistEntry"("applicationId");

-- CreateIndex
CREATE INDEX "WaitlistEntry_cycleId_program_position_idx" ON "WaitlistEntry"("cycleId", "program", "position");

-- CreateIndex
CREATE UNIQUE INDEX "ApplicantConversion_applicationId_key" ON "ApplicantConversion"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "ApplicantConversion_studentId_key" ON "ApplicantConversion"("studentId");

-- CreateIndex
CREATE INDEX "ApplicantConversion_convertedAt_idx" ON "ApplicantConversion"("convertedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ApplicantCampaign_applicantId_key" ON "ApplicantCampaign"("applicantId");

-- CreateIndex
CREATE INDEX "ApplicantCampaign_source_idx" ON "ApplicantCampaign"("source");

-- CreateIndex
CREATE UNIQUE INDEX "ApplicationNumberCounter_cycleId_key" ON "ApplicationNumberCounter"("cycleId");

-- CreateIndex
CREATE UNIQUE INDEX "OfferNumberCounter_year_key" ON "OfferNumberCounter"("year");

-- CreateIndex
CREATE UNIQUE INDEX "WaitlistPositionCounter_cycleId_program_key" ON "WaitlistPositionCounter"("cycleId", "program");

-- CreateIndex
CREATE INDEX "ConversionApproval_applicationId_status_idx" ON "ConversionApproval"("applicationId", "status");

-- CreateIndex
CREATE INDEX "Payment_applicantId_paidAt_idx" ON "Payment"("applicantId", "paidAt");

-- CreateIndex
CREATE UNIQUE INDEX "Student_convertedFromApplicationId_key" ON "Student"("convertedFromApplicationId");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "Applicant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationCycle" ADD CONSTRAINT "ApplicationCycle_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgramSlot" ADD CONSTRAINT "ProgramSlot_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "ApplicationCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Applicant" ADD CONSTRAINT "Applicant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Applicant" ADD CONSTRAINT "Applicant_conversionStudentId_fkey" FOREIGN KEY ("conversionStudentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicantGuardian" ADD CONSTRAINT "ApplicantGuardian_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "Applicant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicantEducation" ADD CONSTRAINT "ApplicantEducation_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "Applicant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "Applicant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "ApplicationCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationDocument" ADD CONSTRAINT "ApplicationDocument_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntranceExam" ADD CONSTRAINT "EntranceExam_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "ApplicationCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntranceExamSchedule" ADD CONSTRAINT "EntranceExamSchedule_examId_fkey" FOREIGN KEY ("examId") REFERENCES "EntranceExam"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntranceExamSchedule" ADD CONSTRAINT "EntranceExamSchedule_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntranceExamScore" ADD CONSTRAINT "EntranceExamScore_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntranceExamScore" ADD CONSTRAINT "EntranceExamScore_examId_fkey" FOREIGN KEY ("examId") REFERENCES "EntranceExam"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Interview" ADD CONSTRAINT "Interview_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdmissionDecision" ADD CONSTRAINT "AdmissionDecision_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaitlistEntry" ADD CONSTRAINT "WaitlistEntry_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicantConversion" ADD CONSTRAINT "ApplicantConversion_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicantConversion" ADD CONSTRAINT "ApplicantConversion_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicantCampaign" ADD CONSTRAINT "ApplicantCampaign_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "Applicant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

