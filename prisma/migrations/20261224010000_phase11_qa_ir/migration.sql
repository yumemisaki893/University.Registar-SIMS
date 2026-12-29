-- CreateEnum
CREATE TYPE "ProgramRole" AS ENUM ('PROGRAM_CHAIR', 'AREA_COORDINATOR', 'OBE_COORDINATOR', 'ACCREDITATION_LEAD');

-- CreateEnum
CREATE TYPE "AccreditationLevel" AS ENUM ('INSTITUTIONAL', 'PROGRAM', 'CONSTITUENT', 'AREA');

-- CreateEnum
CREATE TYPE "AccreditationCycleStatus" AS ENUM ('PLANNING', 'EVIDENCE_COLLECTION', 'SELF_STUDY_DRAFTING', 'SELF_STUDY_SUBMITTED', 'VISIT_SCHEDULED', 'VISIT_IN_PROGRESS', 'REPORT_PENDING', 'ACCREDITED', 'WITH_CONDITIONS', 'PROBATION', 'DENIED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "EvidenceStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'EVIDENCE_COMPLETE', 'READY_FOR_REVIEW', 'REVIEWED', 'DEFICIENT', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "EvidenceSourceType" AS ENUM ('UPLOADED', 'SYSTEM_GENERATED', 'LINKED_REPORT', 'LINKED_DOCUMENT', 'EXTERNAL_LINK');

-- CreateEnum
CREATE TYPE "SelfStudyStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'INTERNAL_REVIEW', 'COMPLETE', 'SUBMITTED', 'REVISED');

-- CreateEnum
CREATE TYPE "ReviewType" AS ENUM ('INTERNAL', 'PERIODIC', 'EXTERNAL', 'ACCREDITATION_VISIT', 'CHED_EVALUATION');

-- CreateEnum
CREATE TYPE "ProgramReviewStatus" AS ENUM ('PLANNED', 'IN_PROGRESS', 'DATA_COLLECTION', 'REPORT_DRAFTING', 'REPORT_SUBMITTED', 'ACTION_PLAN_IN_PROGRESS', 'CLOSED');

-- CreateEnum
CREATE TYPE "CurriculumRevisionStatus" AS ENUM ('INITIATED', 'DRAFTING', 'CONSULTATION', 'REVIEW', 'APPROVED', 'REJECTED', 'DEFERRED', 'EFFECTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ContinuousImprovementStatus" AS ENUM ('PLAN', 'DO', 'CHECK', 'ACT', 'CLOSED');

-- CreateEnum
CREATE TYPE "RefreshStatus" AS ENUM ('SUCCESS', 'FAILURE');

-- CreateEnum
CREATE TYPE "EvidenceTarget" AS ENUM ('ACCREDITATION_REQUIREMENT', 'PROGRAM_REVIEW', 'CURRICULUM_REVISION', 'CI_CYCLE', 'STUDENT_DOCUMENT', 'FACULTY_DOCUMENT');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Role" ADD VALUE 'QUALITY_ASSURANCE_OFFICER';
ALTER TYPE "Role" ADD VALUE 'INSTITUTIONAL_RESEARCHER';
ALTER TYPE "Role" ADD VALUE 'PROGRAM_CHAIR';

-- CreateTable
CREATE TABLE "ProgramAssignment" (
    "id" TEXT NOT NULL,
    "facultyId" TEXT NOT NULL,
    "program" TEXT NOT NULL,
    "role" "ProgramRole" NOT NULL DEFAULT 'PROGRAM_CHAIR',
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assignedById" TEXT NOT NULL,
    "endAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ProgramAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccreditationBody" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "level" "AccreditationLevel" NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'PH',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccreditationBody_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccreditationStandard" (
    "id" TEXT NOT NULL,
    "bodyId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "parentId" TEXT,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccreditationStandard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccreditationRequirement" (
    "id" TEXT NOT NULL,
    "standardId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "statement" TEXT NOT NULL,
    "evidenceHints" TEXT,
    "required" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccreditationRequirement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccreditationCycle" (
    "id" TEXT NOT NULL,
    "bodyId" TEXT NOT NULL,
    "program" TEXT,
    "academicYear" TEXT NOT NULL,
    "cycleLabel" TEXT NOT NULL,
    "level" "AccreditationLevel" NOT NULL,
    "status" "AccreditationCycleStatus" NOT NULL DEFAULT 'PLANNING',
    "targetSubmissionAt" TIMESTAMP(3),
    "visitAt" TIMESTAMP(3),
    "visitEndAt" TIMESTAMP(3),
    "visitTeamJson" JSONB,
    "leadOfficerId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccreditationCycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccreditationCycleRequirement" (
    "id" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "requirementId" TEXT NOT NULL,
    "status" "EvidenceStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "selfStudyText" TEXT,
    "selfStudyUpdatedAt" TIMESTAMP(3),
    "selfStudyUpdatedById" TEXT,
    "assignedToId" TEXT,
    "assignedAt" TIMESTAMP(3),
    "dueAt" TIMESTAMP(3),
    "reviewerNote" TEXT,

    CONSTRAINT "AccreditationCycleRequirement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccreditationEvidence" (
    "id" TEXT NOT NULL,
    "cycleRequirementId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "blobUrl" TEXT NOT NULL,
    "blobKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sourceType" "EvidenceSourceType" NOT NULL DEFAULT 'UPLOADED',
    "sourceReference" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "supersedesId" TEXT,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "AccreditationEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SelfStudy" (
    "id" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "status" "SelfStudyStatus" NOT NULL DEFAULT 'DRAFT',
    "pdfBlobUrl" TEXT,
    "pdfGeneratedAt" TIMESTAMP(3),
    "submittedAt" TIMESTAMP(3),
    "submittedById" TEXT,
    "reviewerComments" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SelfStudy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SelfStudySection" (
    "id" TEXT NOT NULL,
    "selfStudyId" TEXT NOT NULL,
    "standardId" TEXT NOT NULL,
    "narrative" TEXT,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "lastEditedAt" TIMESTAMP(3),
    "lastEditedById" TEXT,

    CONSTRAINT "SelfStudySection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgramReview" (
    "id" TEXT NOT NULL,
    "program" TEXT NOT NULL,
    "reviewType" "ReviewType" NOT NULL,
    "cycleId" TEXT,
    "academicYear" TEXT NOT NULL,
    "status" "ProgramReviewStatus" NOT NULL DEFAULT 'PLANNED',
    "leadReviewerId" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "reportBlobUrl" TEXT,
    "reportSummary" TEXT,
    "recommendationsJson" JSONB,
    "actionPlanBlobUrl" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProgramReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CurriculumRevision" (
    "id" TEXT NOT NULL,
    "program" TEXT NOT NULL,
    "currentCurriculumId" TEXT NOT NULL,
    "proposedCurriculumId" TEXT,
    "revisionCode" TEXT NOT NULL,
    "status" "CurriculumRevisionStatus" NOT NULL DEFAULT 'INITIATED',
    "triggerReason" TEXT NOT NULL,
    "triggerDocumentBlobUrl" TEXT,
    "initiatedById" TEXT NOT NULL,
    "initiatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "consultationStartedAt" TIMESTAMP(3),
    "consultationNotesBlobUrl" TEXT,
    "stakeholdersConsultedJson" JSONB,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "effectiveFrom" TIMESTAMP(3),
    "minutesBlobUrl" TEXT,
    "remarks" TEXT,
    "cmoMetaJson" JSONB,

    CONSTRAINT "CurriculumRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContinuousImprovementCycle" (
    "id" TEXT NOT NULL,
    "program" TEXT NOT NULL,
    "academicYear" TEXT NOT NULL,
    "cycleStatus" "ContinuousImprovementStatus" NOT NULL DEFAULT 'PLAN',
    "planJson" JSONB NOT NULL,
    "doJson" JSONB,
    "checkJson" JSONB,
    "actJson" JSONB,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "ownerId" TEXT NOT NULL,
    "linkedOutcomeCode" TEXT,
    "evidenceBlobUrlsJson" JSONB,

    CONSTRAINT "ContinuousImprovementCycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WarehouseRefreshLog" (
    "id" TEXT NOT NULL,
    "viewName" TEXT NOT NULL,
    "refreshedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rowsWritten" INTEGER NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "triggeredBy" TEXT NOT NULL,
    "status" "RefreshStatus" NOT NULL DEFAULT 'SUCCESS',
    "errorMessage" TEXT,

    CONSTRAINT "WarehouseRefreshLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvidenceLibraryItem" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "blobUrl" TEXT NOT NULL,
    "blobKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "category" TEXT NOT NULL,
    "tagsJson" JSONB NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "EvidenceLibraryItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvidenceLink" (
    "id" TEXT NOT NULL,
    "libraryItemId" TEXT NOT NULL,
    "targetType" "EvidenceTarget" NOT NULL,
    "targetId" TEXT NOT NULL,
    "linkedById" TEXT NOT NULL,
    "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EvidenceLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedReport" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "viewName" TEXT NOT NULL,
    "queryJson" JSONB NOT NULL,
    "ownerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "scheduleJson" JSONB,
    "lastRunAt" TIMESTAMP(3),

    CONSTRAINT "SavedReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProgramAssignment_program_role_isActive_idx" ON "ProgramAssignment"("program", "role", "isActive");

-- CreateIndex
CREATE INDEX "ProgramAssignment_facultyId_isActive_idx" ON "ProgramAssignment"("facultyId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "AccreditationBody_code_key" ON "AccreditationBody"("code");

-- CreateIndex
CREATE INDEX "AccreditationStandard_bodyId_parentId_orderIndex_idx" ON "AccreditationStandard"("bodyId", "parentId", "orderIndex");

-- CreateIndex
CREATE UNIQUE INDEX "AccreditationStandard_bodyId_code_key" ON "AccreditationStandard"("bodyId", "code");

-- CreateIndex
CREATE INDEX "AccreditationRequirement_standardId_idx" ON "AccreditationRequirement"("standardId");

-- CreateIndex
CREATE UNIQUE INDEX "AccreditationRequirement_standardId_code_key" ON "AccreditationRequirement"("standardId", "code");

-- CreateIndex
CREATE INDEX "AccreditationCycle_program_academicYear_idx" ON "AccreditationCycle"("program", "academicYear");

-- CreateIndex
CREATE INDEX "AccreditationCycle_status_visitAt_idx" ON "AccreditationCycle"("status", "visitAt");

-- CreateIndex
CREATE INDEX "AccreditationCycleRequirement_cycleId_status_idx" ON "AccreditationCycleRequirement"("cycleId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "AccreditationCycleRequirement_cycleId_requirementId_key" ON "AccreditationCycleRequirement"("cycleId", "requirementId");

-- CreateIndex
CREATE INDEX "AccreditationEvidence_cycleRequirementId_isArchived_idx" ON "AccreditationEvidence"("cycleRequirementId", "isArchived");

-- CreateIndex
CREATE UNIQUE INDEX "SelfStudy_cycleId_key" ON "SelfStudy"("cycleId");

-- CreateIndex
CREATE INDEX "SelfStudySection_selfStudyId_orderIndex_idx" ON "SelfStudySection"("selfStudyId", "orderIndex");

-- CreateIndex
CREATE UNIQUE INDEX "SelfStudySection_selfStudyId_standardId_key" ON "SelfStudySection"("selfStudyId", "standardId");

-- CreateIndex
CREATE INDEX "ProgramReview_program_academicYear_idx" ON "ProgramReview"("program", "academicYear");

-- CreateIndex
CREATE INDEX "ProgramReview_status_idx" ON "ProgramReview"("status");

-- CreateIndex
CREATE UNIQUE INDEX "CurriculumRevision_revisionCode_key" ON "CurriculumRevision"("revisionCode");

-- CreateIndex
CREATE INDEX "CurriculumRevision_program_status_idx" ON "CurriculumRevision"("program", "status");

-- CreateIndex
CREATE INDEX "CurriculumRevision_status_effectiveFrom_idx" ON "CurriculumRevision"("status", "effectiveFrom");

-- CreateIndex
CREATE INDEX "ContinuousImprovementCycle_program_academicYear_idx" ON "ContinuousImprovementCycle"("program", "academicYear");

-- CreateIndex
CREATE INDEX "ContinuousImprovementCycle_cycleStatus_idx" ON "ContinuousImprovementCycle"("cycleStatus");

-- CreateIndex
CREATE INDEX "WarehouseRefreshLog_viewName_refreshedAt_idx" ON "WarehouseRefreshLog"("viewName", "refreshedAt");

-- CreateIndex
CREATE INDEX "EvidenceLibraryItem_category_isArchived_idx" ON "EvidenceLibraryItem"("category", "isArchived");

-- CreateIndex
CREATE INDEX "EvidenceLibraryItem_uploadedAt_idx" ON "EvidenceLibraryItem"("uploadedAt");

-- CreateIndex
CREATE INDEX "EvidenceLink_targetType_targetId_idx" ON "EvidenceLink"("targetType", "targetId");

-- CreateIndex
CREATE UNIQUE INDEX "EvidenceLink_libraryItemId_targetType_targetId_key" ON "EvidenceLink"("libraryItemId", "targetType", "targetId");

-- CreateIndex
CREATE INDEX "SavedReport_ownerId_idx" ON "SavedReport"("ownerId");

-- AddForeignKey
ALTER TABLE "ProgramAssignment" ADD CONSTRAINT "ProgramAssignment_facultyId_fkey" FOREIGN KEY ("facultyId") REFERENCES "Faculty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccreditationStandard" ADD CONSTRAINT "AccreditationStandard_bodyId_fkey" FOREIGN KEY ("bodyId") REFERENCES "AccreditationBody"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccreditationStandard" ADD CONSTRAINT "AccreditationStandard_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "AccreditationStandard"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccreditationRequirement" ADD CONSTRAINT "AccreditationRequirement_standardId_fkey" FOREIGN KEY ("standardId") REFERENCES "AccreditationStandard"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccreditationCycle" ADD CONSTRAINT "AccreditationCycle_bodyId_fkey" FOREIGN KEY ("bodyId") REFERENCES "AccreditationBody"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccreditationCycleRequirement" ADD CONSTRAINT "AccreditationCycleRequirement_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "AccreditationCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccreditationCycleRequirement" ADD CONSTRAINT "AccreditationCycleRequirement_requirementId_fkey" FOREIGN KEY ("requirementId") REFERENCES "AccreditationRequirement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccreditationEvidence" ADD CONSTRAINT "AccreditationEvidence_cycleRequirementId_fkey" FOREIGN KEY ("cycleRequirementId") REFERENCES "AccreditationCycleRequirement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccreditationEvidence" ADD CONSTRAINT "AccreditationEvidence_supersedesId_fkey" FOREIGN KEY ("supersedesId") REFERENCES "AccreditationEvidence"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SelfStudy" ADD CONSTRAINT "SelfStudy_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "AccreditationCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SelfStudySection" ADD CONSTRAINT "SelfStudySection_selfStudyId_fkey" FOREIGN KEY ("selfStudyId") REFERENCES "SelfStudy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SelfStudySection" ADD CONSTRAINT "SelfStudySection_standardId_fkey" FOREIGN KEY ("standardId") REFERENCES "AccreditationStandard"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgramReview" ADD CONSTRAINT "ProgramReview_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "AccreditationCycle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CurriculumRevision" ADD CONSTRAINT "CurriculumRevision_currentCurriculumId_fkey" FOREIGN KEY ("currentCurriculumId") REFERENCES "Curriculum"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CurriculumRevision" ADD CONSTRAINT "CurriculumRevision_proposedCurriculumId_fkey" FOREIGN KEY ("proposedCurriculumId") REFERENCES "Curriculum"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvidenceLink" ADD CONSTRAINT "EvidenceLink_libraryItemId_fkey" FOREIGN KEY ("libraryItemId") REFERENCES "EvidenceLibraryItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

