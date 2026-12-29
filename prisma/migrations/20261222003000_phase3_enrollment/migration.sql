-- AlterEnum
ALTER TYPE "EnrollmentStatus" ADD VALUE 'PENDING';

-- DropForeignKey
ALTER TABLE "Enrollment" DROP CONSTRAINT "Enrollment_subjectId_fkey";

-- DropIndex
DROP INDEX "Enrollment_studentId_subjectId_term_key";

-- AlterTable
ALTER TABLE "Enrollment" DROP COLUMN "subjectId",
DROP COLUMN "term",
ADD COLUMN     "archived" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "createdById" TEXT NOT NULL,
ADD COLUMN     "droppedAt" TIMESTAMP(3),
ADD COLUMN     "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "grade" TEXT,
ADD COLUMN     "gradeRemarks" TEXT,
ADD COLUMN     "sectionId" TEXT NOT NULL,
ADD COLUMN     "softDeleted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "termId" TEXT NOT NULL,
ADD COLUMN     "updatedById" TEXT,
ALTER COLUMN "status" SET DEFAULT 'PENDING';

-- AlterTable
ALTER TABLE "Subject" ADD COLUMN     "curriculumVersion" TEXT NOT NULL,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "labHours" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lectureHours" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "outcomeMappingsJson" JSONB,
ADD COLUMN     "program" TEXT NOT NULL,
ADD COLUMN     "termOffered" TEXT NOT NULL DEFAULT 'BOTH',
ADD COLUMN     "yearLevel" INTEGER NOT NULL,
ALTER COLUMN "units" DROP DEFAULT;

-- CreateTable
CREATE TABLE "Term" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "academicYear" TEXT NOT NULL,
    "semester" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "enrollmentOpen" BOOLEAN NOT NULL DEFAULT false,
    "enrollmentStart" TIMESTAMP(3),
    "enrollmentEnd" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Term_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgramOutcome" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "program" TEXT NOT NULL DEFAULT '*',

    CONSTRAINT "ProgramOutcome_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Section" (
    "id" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "sectionCode" TEXT NOT NULL,
    "instructor" TEXT,
    "room" TEXT,
    "scheduleJson" JSONB NOT NULL,
    "capacity" INTEGER NOT NULL,
    "enrolledCount" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Section_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Prerequisite" (
    "id" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "prereqSubjectId" TEXT NOT NULL,
    "minGrade" TEXT,
    "isCorequisite" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Prerequisite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EnrollmentWindow" (
    "id" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "opensAt" TIMESTAMP(3) NOT NULL,
    "closesAt" TIMESTAMP(3) NOT NULL,
    "maxUnits" INTEGER NOT NULL DEFAULT 24,
    "minUnits" INTEGER NOT NULL DEFAULT 12,
    "allowOverload" BOOLEAN NOT NULL DEFAULT false,
    "overloadMaxUnits" INTEGER,

    CONSTRAINT "EnrollmentWindow_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Term_code_key" ON "Term"("code");

-- CreateIndex
CREATE UNIQUE INDEX "ProgramOutcome_code_key" ON "ProgramOutcome"("code");

-- CreateIndex
CREATE INDEX "Section_termId_isActive_idx" ON "Section"("termId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "Section_subjectId_termId_sectionCode_key" ON "Section"("subjectId", "termId", "sectionCode");

-- CreateIndex
CREATE UNIQUE INDEX "Prerequisite_subjectId_prereqSubjectId_isCorequisite_key" ON "Prerequisite"("subjectId", "prereqSubjectId", "isCorequisite");

-- CreateIndex
CREATE UNIQUE INDEX "EnrollmentWindow_termId_key" ON "EnrollmentWindow"("termId");

-- CreateIndex
CREATE INDEX "Enrollment_studentId_termId_status_idx" ON "Enrollment"("studentId", "termId", "status");

-- CreateIndex
CREATE INDEX "Enrollment_sectionId_status_idx" ON "Enrollment"("sectionId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Enrollment_studentId_sectionId_key" ON "Enrollment"("studentId", "sectionId");

-- AddForeignKey
ALTER TABLE "Section" ADD CONSTRAINT "Section_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Section" ADD CONSTRAINT "Section_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prerequisite" ADD CONSTRAINT "Prerequisite_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prerequisite" ADD CONSTRAINT "Prerequisite_prereqSubjectId_fkey" FOREIGN KEY ("prereqSubjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnrollmentWindow" ADD CONSTRAINT "EnrollmentWindow_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE CASCADE ON UPDATE CASCADE;

