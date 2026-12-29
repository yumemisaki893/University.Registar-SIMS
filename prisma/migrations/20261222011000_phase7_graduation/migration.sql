-- CreateEnum
CREATE TYPE "RequirementCategory" AS ENUM ('GENERAL_EDUCATION', 'MAJOR', 'ELECTIVE', 'PE', 'NSTP', 'INTERNSHIP', 'THESIS');

-- CreateEnum
CREATE TYPE "DegreeAuditStatus" AS ENUM ('IN_PROGRESS', 'READY_FOR_GRADUATION', 'DEFICIENT');

-- CreateEnum
CREATE TYPE "GraduationStatus" AS ENUM ('APPLIED', 'CLEARANCE_PENDING', 'CLEARANCE_COMPLETE', 'COMMITTEE_ENDORSED', 'REGISTRAR_APPROVED', 'BOARD_APPROVED', 'GRADUATED', 'WITHDRAWN', 'REJECTED');

-- CreateEnum
CREATE TYPE "ClearanceDepartment" AS ENUM ('LIBRARY', 'FINANCE', 'REGISTRAR', 'DEAN', 'STUDENT_AFFAIRS', 'ATHLETICS', 'MEDICAL', 'DORMITORY', 'PROPERTY_CUSTODIAN', 'ADVISER');

-- CreateEnum
CREATE TYPE "ClearanceStatus" AS ENUM ('PENDING', 'CLEARED', 'BLOCKED');

-- CreateEnum
CREATE TYPE "HoldType" AS ENUM ('FINANCIAL', 'LIBRARY', 'DISCIPLINARY', 'MEDICAL', 'ADMINISTRATIVE', 'ACADEMIC');

-- CreateEnum
CREATE TYPE "HoldSeverity" AS ENUM ('WARNING', 'BLOCKING');

-- CreateEnum
CREATE TYPE "TransferCreditStatus" AS ENUM ('SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "DocumentKind" ADD VALUE 'HONORABLE_DISMISSAL';
ALTER TYPE "DocumentKind" ADD VALUE 'TRANSFER_CREDENTIAL';
ALTER TYPE "DocumentKind" ADD VALUE 'GOOD_MORAL_CHARACTER';
ALTER TYPE "DocumentKind" ADD VALUE 'DIPLOMA_INDICATOR';

-- AlterEnum
BEGIN;
CREATE TYPE "DocumentRequestStatus_new" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'REJECTED', 'CANCELLED');
ALTER TABLE "public"."DocumentRequest" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "DocumentRequest" ALTER COLUMN "status" TYPE "DocumentRequestStatus_new" USING (CASE WHEN "status"::text = 'FULFILLED' THEN 'COMPLETED' ELSE "status"::text END)::"DocumentRequestStatus_new";
ALTER TYPE "DocumentRequestStatus" RENAME TO "DocumentRequestStatus_old";
ALTER TYPE "DocumentRequestStatus_new" RENAME TO "DocumentRequestStatus";
DROP TYPE "public"."DocumentRequestStatus_old";
ALTER TABLE "DocumentRequest" ALTER COLUMN "status" SET DEFAULT 'PENDING';
COMMIT;

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Role" ADD VALUE 'DEAN';
ALTER TYPE "Role" ADD VALUE 'FINANCE';
ALTER TYPE "Role" ADD VALUE 'LIBRARY';

-- AlterTable
ALTER TABLE "DocumentRequest" ADD COLUMN     "copies" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "rejectionReason" TEXT;

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "transferDestination" TEXT,
ADD COLUMN     "withdrawnAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Curriculum" (
    "id" TEXT NOT NULL,
    "program" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "effectiveUntil" TIMESTAMP(3),
    "totalUnits" INTEGER NOT NULL,
    "gwaMinimum" DOUBLE PRECISION NOT NULL DEFAULT 3.0,
    "residencyUnits" INTEGER NOT NULL DEFAULT 30,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Curriculum_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CurriculumRequirement" (
    "id" TEXT NOT NULL,
    "curriculumId" TEXT NOT NULL,
    "subjectId" TEXT,
    "category" "RequirementCategory" NOT NULL,
    "isRequired" BOOLEAN NOT NULL DEFAULT true,
    "minUnits" INTEGER,
    "minGrade" TEXT,
    "minSubjects" INTEGER,
    "notes" TEXT,

    CONSTRAINT "CurriculumRequirement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DegreeAudit" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "curriculumId" TEXT NOT NULL,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "DegreeAuditStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "unitsCompleted" INTEGER NOT NULL,
    "unitsRemaining" INTEGER NOT NULL,
    "gwa" DOUBLE PRECISION NOT NULL,
    "residencyMet" BOOLEAN NOT NULL,
    "remainingJson" JSONB NOT NULL,
    "requirementStatesJson" JSONB NOT NULL,

    CONSTRAINT "DegreeAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GraduationApplication" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "curriculumId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "academicYear" TEXT NOT NULL,
    "status" "GraduationStatus" NOT NULL DEFAULT 'APPLIED',
    "appliedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "committeeEndorsedAt" TIMESTAMP(3),
    "committeeEndorsedBy" TEXT,
    "registrarApprovedAt" TIMESTAMP(3),
    "registrarApprovedBy" TEXT,
    "boardApprovedAt" TIMESTAMP(3),
    "boardApprovedBy" TEXT,
    "resolutionNumber" TEXT,
    "graduatedAt" TIMESTAMP(3),
    "withdrewAt" TIMESTAMP(3),
    "withdrawalReason" TEXT,
    "degreeTitle" TEXT,
    "honors" TEXT,
    "diplomaDocumentId" TEXT,

    CONSTRAINT "GraduationApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClearanceItem" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "department" "ClearanceDepartment" NOT NULL,
    "status" "ClearanceStatus" NOT NULL DEFAULT 'PENDING',
    "signedOffById" TEXT,
    "signedOffAt" TIMESTAMP(3),
    "remarks" TEXT,

    CONSTRAINT "ClearanceItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Hold" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "type" "HoldType" NOT NULL,
    "reason" TEXT NOT NULL,
    "severity" "HoldSeverity" NOT NULL DEFAULT 'BLOCKING',
    "blocksJson" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "releasedById" TEXT,
    "releasedAt" TIMESTAMP(3),
    "releaseReason" TEXT,

    CONSTRAINT "Hold_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TransferCredit" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "externalInstitution" TEXT NOT NULL,
    "externalSubjectCode" TEXT NOT NULL,
    "externalSubjectTitle" TEXT NOT NULL,
    "externalUnits" INTEGER NOT NULL,
    "externalGrade" TEXT NOT NULL,
    "externalSchoolYear" TEXT NOT NULL,
    "mappedSubjectId" TEXT,
    "status" "TransferCreditStatus" NOT NULL DEFAULT 'SUBMITTED',
    "evaluatedById" TEXT,
    "evaluatedAt" TIMESTAMP(3),
    "evaluationNote" TEXT,
    "documentBlobUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TransferCredit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlumniRecord" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "graduatedAt" TIMESTAMP(3) NOT NULL,
    "degreeTitle" TEXT NOT NULL,
    "honors" TEXT,
    "curriculumId" TEXT NOT NULL,
    "currentEmail" TEXT,
    "currentPhone" TEXT,
    "currentAddress" TEXT,
    "employer" TEXT,
    "jobTitle" TEXT,
    "consentToContact" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AlumniRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Curriculum_program_isActive_idx" ON "Curriculum"("program", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "Curriculum_program_version_key" ON "Curriculum"("program", "version");

-- CreateIndex
CREATE INDEX "CurriculumRequirement_curriculumId_category_idx" ON "CurriculumRequirement"("curriculumId", "category");

-- CreateIndex
CREATE INDEX "DegreeAudit_studentId_computedAt_idx" ON "DegreeAudit"("studentId", "computedAt");

-- CreateIndex
CREATE INDEX "DegreeAudit_status_idx" ON "DegreeAudit"("status");

-- CreateIndex
CREATE INDEX "GraduationApplication_status_idx" ON "GraduationApplication"("status");

-- CreateIndex
CREATE INDEX "GraduationApplication_academicYear_idx" ON "GraduationApplication"("academicYear");

-- CreateIndex
CREATE UNIQUE INDEX "GraduationApplication_studentId_termId_key" ON "GraduationApplication"("studentId", "termId");

-- CreateIndex
CREATE UNIQUE INDEX "ClearanceItem_applicationId_department_key" ON "ClearanceItem"("applicationId", "department");

-- CreateIndex
CREATE INDEX "Hold_studentId_releasedAt_idx" ON "Hold"("studentId", "releasedAt");

-- CreateIndex
CREATE INDEX "TransferCredit_studentId_status_idx" ON "TransferCredit"("studentId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "AlumniRecord_studentId_key" ON "AlumniRecord"("studentId");

-- CreateIndex
CREATE INDEX "DocumentRequest_studentId_status_idx" ON "DocumentRequest"("studentId", "status");

-- CreateIndex
CREATE INDEX "DocumentRequest_status_requestedAt_idx" ON "DocumentRequest"("status", "requestedAt");

-- AddForeignKey
ALTER TABLE "CurriculumRequirement" ADD CONSTRAINT "CurriculumRequirement_curriculumId_fkey" FOREIGN KEY ("curriculumId") REFERENCES "Curriculum"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CurriculumRequirement" ADD CONSTRAINT "CurriculumRequirement_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DegreeAudit" ADD CONSTRAINT "DegreeAudit_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DegreeAudit" ADD CONSTRAINT "DegreeAudit_curriculumId_fkey" FOREIGN KEY ("curriculumId") REFERENCES "Curriculum"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GraduationApplication" ADD CONSTRAINT "GraduationApplication_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GraduationApplication" ADD CONSTRAINT "GraduationApplication_curriculumId_fkey" FOREIGN KEY ("curriculumId") REFERENCES "Curriculum"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClearanceItem" ADD CONSTRAINT "ClearanceItem_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "GraduationApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Hold" ADD CONSTRAINT "Hold_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransferCredit" ADD CONSTRAINT "TransferCredit_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransferCredit" ADD CONSTRAINT "TransferCredit_mappedSubjectId_fkey" FOREIGN KEY ("mappedSubjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlumniRecord" ADD CONSTRAINT "AlumniRecord_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlumniRecord" ADD CONSTRAINT "AlumniRecord_curriculumId_fkey" FOREIGN KEY ("curriculumId") REFERENCES "Curriculum"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

