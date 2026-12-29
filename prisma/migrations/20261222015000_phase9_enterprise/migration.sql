-- CreateEnum
CREATE TYPE "IncidentCategory" AS ENUM ('ACADEMIC_DISHONESTY', 'BULLYING', 'CYBERBULLYING', 'HAZING', 'DRUG_OFFENSE', 'ALCOHOL_OFFENSE', 'PROPERTY_DAMAGE', 'PHYSICAL_ALTERCATION', 'THEFT', 'CHEATING', 'NON_COMPLIANCE', 'OTHER');

-- CreateEnum
CREATE TYPE "IncidentSeverity" AS ENUM ('MINOR', 'MODERATE', 'SERIOUS', 'CRITICAL');

-- CreateEnum
CREATE TYPE "IncidentStatus" AS ENUM ('REPORTED', 'UNDER_INVESTIGATION', 'CASE_FILED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "CaseStatus" AS ENUM ('OPEN', 'HEARING_SCHEDULED', 'RESOLVED', 'APPEALED', 'APPEAL_RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "SanctionType" AS ENUM ('WARNING', 'REPRIMAND', 'COMMUNITY_SERVICE', 'SUSPENSION', 'EXPULSION', 'EXCLUSION', 'DISMISSAL', 'RESTITUTION', 'HOLD_ON_RECORDS');

-- CreateEnum
CREATE TYPE "SanctionStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'LIFTED', 'APPEALED');

-- CreateEnum
CREATE TYPE "SessionType" AS ENUM ('REGULAR', 'MAKEUP', 'EXAM', 'LAB', 'FIELD_TRIP', 'ONLINE');

-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED', 'INCOMPLETE');

-- CreateEnum
CREATE TYPE "SignatureDocumentKind" AS ENUM ('GENERATED_DOCUMENT', 'TRANSCRIPT', 'DIPLOMA', 'CERTIFICATE', 'CLEARANCE');

-- CreateEnum
CREATE TYPE "SignatureMethod" AS ENUM ('WEBAUTHN', 'ED25519', 'INSTITUTIONAL_CERT', 'PASSKEY');

-- CreateEnum
CREATE TYPE "AlertCategory" AS ENUM ('ATTENDANCE_GAP', 'GRADE_DROP', 'FAILING_SUBJECT', 'FINANCIAL_STRESS', 'UNPAID_BALANCE', 'DISCIPLINARY_RISK', 'LOAD_OVERLOAD', 'NO_ENGAGEMENT');

-- CreateEnum
CREATE TYPE "AlertSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "InterventionType" AS ENUM ('ADVISER_MEETING', 'PARENT_CONFERENCE', 'COUNSELING', 'TUTORING', 'REFERRAL', 'FOLLOW_UP', 'OTHER');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "DocumentKind" ADD VALUE 'GOOD_MORAL_CERTIFICATE';
ALTER TYPE "DocumentKind" ADD VALUE 'CERTIFICATE_OF_NO_DISCIPLINARY_CASE';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Role" ADD VALUE 'PARENT';
ALTER TYPE "Role" ADD VALUE 'COUNSELOR';
ALTER TYPE "Role" ADD VALUE 'DISCIPLINE_OFFICER';

-- AlterTable
ALTER TABLE "Faculty" ADD COLUMN     "campusId" TEXT,
ADD COLUMN     "isAdviser" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Section" ADD COLUMN     "campusId" TEXT;

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "adviserId" TEXT,
ADD COLUMN     "campusId" TEXT,
ADD COLUMN     "guardianConsentAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Subject" ADD COLUMN     "minAttendancePercent" INTEGER;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "campusScopeJson" JSONB,
ADD COLUMN     "webauthnCredentialsJson" JSONB;

-- CreateTable
CREATE TABLE "InstitutionCampus" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "city" TEXT,
    "province" TEXT,
    "region" TEXT NOT NULL,
    "contactEmail" TEXT,
    "contactPhone" TEXT,
    "isMain" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InstitutionCampus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ParentGuardian" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "relationship" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParentGuardian_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentGuardian" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "guardianId" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "consentToShare" BOOLEAN NOT NULL DEFAULT false,
    "sharedResourcesJson" JSONB NOT NULL,
    "consentGivenAt" TIMESTAMP(3),
    "consentRevokedAt" TIMESTAMP(3),

    CONSTRAINT "StudentGuardian_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DisciplinaryIncident" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "reportedById" TEXT NOT NULL,
    "reportedByRole" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "reportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "location" TEXT,
    "category" "IncidentCategory" NOT NULL,
    "severity" "IncidentSeverity" NOT NULL,
    "description" TEXT NOT NULL,
    "witnessesJson" JSONB,
    "evidenceBlobUrlsJson" JSONB,
    "status" "IncidentStatus" NOT NULL DEFAULT 'REPORTED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DisciplinaryIncident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DisciplinaryCase" (
    "id" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "caseNumber" TEXT NOT NULL,
    "status" "CaseStatus" NOT NULL DEFAULT 'OPEN',
    "dueProcessStepsJson" JSONB NOT NULL,
    "hearingAt" TIMESTAMP(3),
    "hearingNotes" TEXT,
    "resolutionSummary" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" TEXT,
    "appealDeadline" TIMESTAMP(3),
    "appealFiledAt" TIMESTAMP(3),
    "appealOutcome" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DisciplinaryCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DisciplinarySanction" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "sanctionType" "SanctionType" NOT NULL,
    "description" TEXT NOT NULL,
    "durationDays" INTEGER,
    "effectiveFrom" TIMESTAMP(3),
    "effectiveUntil" TIMESTAMP(3),
    "status" "SanctionStatus" NOT NULL DEFAULT 'ACTIVE',
    "completedAt" TIMESTAMP(3),
    "blocksJson" JSONB,

    CONSTRAINT "DisciplinarySanction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttendanceSession" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "sessionDate" TIMESTAMP(3) NOT NULL,
    "sessionType" "SessionType" NOT NULL DEFAULT 'REGULAR',
    "startTime" TIMESTAMP(3) NOT NULL,
    "endTime" TIMESTAMP(3) NOT NULL,
    "topic" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "AttendanceSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttendanceRecord" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "status" "AttendanceStatus" NOT NULL DEFAULT 'ABSENT',
    "minutesLate" INTEGER,
    "remarks" TEXT,
    "recordedById" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttendanceRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FacultyEvaluationPeriod" (
    "id" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "opensAt" TIMESTAMP(3) NOT NULL,
    "closesAt" TIMESTAMP(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "instrumentJson" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FacultyEvaluationPeriod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FacultyEvaluationResponse" (
    "id" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "facultyId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "responsesJson" JSONB NOT NULL,
    "overallRating" DOUBLE PRECISION NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isAnonymous" BOOLEAN NOT NULL DEFAULT true,
    "flaggedForReview" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "FacultyEvaluationResponse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DigitalSignature" (
    "id" TEXT NOT NULL,
    "documentKind" "SignatureDocumentKind" NOT NULL,
    "documentId" TEXT NOT NULL,
    "signerId" TEXT NOT NULL,
    "signerRole" TEXT NOT NULL,
    "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "signatureMethod" "SignatureMethod" NOT NULL,
    "publicKeyJwkJson" JSONB,
    "signatureValue" TEXT NOT NULL,
    "documentHash" TEXT NOT NULL,
    "chainAnchor" TEXT,
    "verificationUrl" TEXT NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "revokeReason" TEXT,

    CONSTRAINT "DigitalSignature_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiClient" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "clientSecretHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "ownerOrg" TEXT NOT NULL,
    "scopesJson" JSONB NOT NULL,
    "redirectUrisJson" JSONB NOT NULL,
    "webhookUrl" TEXT,
    "webhookSecret" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "rateLimitPerMin" INTEGER NOT NULL DEFAULT 60,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApiClient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiRequestLog" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "statusCode" INTEGER NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApiRequestLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EarlyWarningAlert" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "category" "AlertCategory" NOT NULL,
    "severity" "AlertSeverity" NOT NULL,
    "rationale" TEXT NOT NULL,
    "dataSnapshotJson" JSONB NOT NULL,
    "raisedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" TEXT,
    "resolutionNote" TEXT,
    "interventionId" TEXT,

    CONSTRAINT "EarlyWarningAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InterventionRecord" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "type" "InterventionType" NOT NULL,
    "initiatedById" TEXT NOT NULL,
    "initiatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "scheduledAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "notes" TEXT,
    "outcome" TEXT,

    CONSTRAINT "InterventionRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "keysJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InstitutionCampus_code_key" ON "InstitutionCampus"("code");

-- CreateIndex
CREATE INDEX "InstitutionCampus_isActive_isMain_idx" ON "InstitutionCampus"("isActive", "isMain");

-- CreateIndex
CREATE UNIQUE INDEX "ParentGuardian_userId_key" ON "ParentGuardian"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "StudentGuardian_studentId_guardianId_key" ON "StudentGuardian"("studentId", "guardianId");

-- CreateIndex
CREATE INDEX "DisciplinaryIncident_studentId_status_idx" ON "DisciplinaryIncident"("studentId", "status");

-- CreateIndex
CREATE INDEX "DisciplinaryIncident_occurredAt_idx" ON "DisciplinaryIncident"("occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "DisciplinaryCase_caseNumber_key" ON "DisciplinaryCase"("caseNumber");

-- CreateIndex
CREATE INDEX "DisciplinaryCase_status_createdAt_idx" ON "DisciplinaryCase"("status", "createdAt");

-- CreateIndex
CREATE INDEX "DisciplinarySanction_caseId_status_idx" ON "DisciplinarySanction"("caseId", "status");

-- CreateIndex
CREATE INDEX "AttendanceSession_sectionId_sessionDate_idx" ON "AttendanceSession"("sectionId", "sessionDate");

-- CreateIndex
CREATE UNIQUE INDEX "AttendanceSession_sectionId_sessionDate_startTime_key" ON "AttendanceSession"("sectionId", "sessionDate", "startTime");

-- CreateIndex
CREATE INDEX "AttendanceRecord_studentId_status_idx" ON "AttendanceRecord"("studentId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "AttendanceRecord_sessionId_studentId_key" ON "AttendanceRecord"("sessionId", "studentId");

-- CreateIndex
CREATE INDEX "FacultyEvaluationPeriod_termId_isActive_idx" ON "FacultyEvaluationPeriod"("termId", "isActive");

-- CreateIndex
CREATE INDEX "FacultyEvaluationResponse_facultyId_periodId_idx" ON "FacultyEvaluationResponse"("facultyId", "periodId");

-- CreateIndex
CREATE UNIQUE INDEX "FacultyEvaluationResponse_periodId_sectionId_studentId_key" ON "FacultyEvaluationResponse"("periodId", "sectionId", "studentId");

-- CreateIndex
CREATE INDEX "DigitalSignature_documentKind_documentId_idx" ON "DigitalSignature"("documentKind", "documentId");

-- CreateIndex
CREATE INDEX "DigitalSignature_signerId_signedAt_idx" ON "DigitalSignature"("signerId", "signedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ApiClient_clientId_key" ON "ApiClient"("clientId");

-- CreateIndex
CREATE INDEX "ApiClient_isActive_idx" ON "ApiClient"("isActive");

-- CreateIndex
CREATE INDEX "ApiRequestLog_clientId_requestedAt_idx" ON "ApiRequestLog"("clientId", "requestedAt");

-- CreateIndex
CREATE INDEX "EarlyWarningAlert_studentId_resolvedAt_idx" ON "EarlyWarningAlert"("studentId", "resolvedAt");

-- CreateIndex
CREATE INDEX "EarlyWarningAlert_severity_resolvedAt_idx" ON "EarlyWarningAlert"("severity", "resolvedAt");

-- CreateIndex
CREATE INDEX "InterventionRecord_studentId_initiatedAt_idx" ON "InterventionRecord"("studentId", "initiatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_userId_key" ON "PushSubscription"("userId");

-- AddForeignKey
ALTER TABLE "Student" ADD CONSTRAINT "Student_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "InstitutionCampus"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Student" ADD CONSTRAINT "Student_adviserId_fkey" FOREIGN KEY ("adviserId") REFERENCES "Faculty"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Faculty" ADD CONSTRAINT "Faculty_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "InstitutionCampus"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Section" ADD CONSTRAINT "Section_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "InstitutionCampus"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ParentGuardian" ADD CONSTRAINT "ParentGuardian_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentGuardian" ADD CONSTRAINT "StudentGuardian_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentGuardian" ADD CONSTRAINT "StudentGuardian_guardianId_fkey" FOREIGN KEY ("guardianId") REFERENCES "ParentGuardian"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisciplinaryIncident" ADD CONSTRAINT "DisciplinaryIncident_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisciplinaryCase" ADD CONSTRAINT "DisciplinaryCase_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "DisciplinaryIncident"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisciplinarySanction" ADD CONSTRAINT "DisciplinarySanction_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "DisciplinaryCase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceSession" ADD CONSTRAINT "AttendanceSession_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AttendanceSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FacultyEvaluationPeriod" ADD CONSTRAINT "FacultyEvaluationPeriod_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FacultyEvaluationResponse" ADD CONSTRAINT "FacultyEvaluationResponse_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "FacultyEvaluationPeriod"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FacultyEvaluationResponse" ADD CONSTRAINT "FacultyEvaluationResponse_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FacultyEvaluationResponse" ADD CONSTRAINT "FacultyEvaluationResponse_facultyId_fkey" FOREIGN KEY ("facultyId") REFERENCES "Faculty"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FacultyEvaluationResponse" ADD CONSTRAINT "FacultyEvaluationResponse_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiRequestLog" ADD CONSTRAINT "ApiRequestLog_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "ApiClient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EarlyWarningAlert" ADD CONSTRAINT "EarlyWarningAlert_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterventionRecord" ADD CONSTRAINT "InterventionRecord_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

