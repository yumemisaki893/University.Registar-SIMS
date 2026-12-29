-- CreateEnum
CREATE TYPE "StudentStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'GRADUATED');

-- CreateEnum
CREATE TYPE "RetentionClass" AS ENUM ('ACADEMIC_CRITICAL', 'TRANSCRIPT_DIPLOMA', 'NON_CRITICAL');

-- DropIndex
DROP INDEX "Student_studentNo_key";

-- AlterTable
ALTER TABLE "Student" DROP COLUMN "studentNo",
ADD COLUMN     "address" TEXT,
ADD COLUMN     "archived" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "createdById" TEXT NOT NULL,
ADD COLUMN     "curriculumVersion" TEXT NOT NULL,
ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "gender" TEXT NOT NULL,
ADD COLUMN     "lrn" TEXT NOT NULL,
ADD COLUMN     "middleName" TEXT,
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "photoUrl" TEXT,
ADD COLUMN     "program" TEXT NOT NULL,
ADD COLUMN     "retentionClass" "RetentionClass" NOT NULL DEFAULT 'ACADEMIC_CRITICAL',
ADD COLUMN     "softDeleted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "status" "StudentStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "studentId" TEXT NOT NULL,
ADD COLUMN     "suffix" TEXT,
ADD COLUMN     "updatedById" TEXT,
ADD COLUMN     "yearLevel" INTEGER NOT NULL,
ALTER COLUMN "email" SET NOT NULL,
ALTER COLUMN "dateOfBirth" SET NOT NULL;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "linkedStudentId" TEXT;

-- CreateTable
CREATE TABLE "StudentPhoto" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "blobUrl" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentIdCounter" (
    "year" INTEGER NOT NULL,
    "lastValue" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "StudentIdCounter_pkey" PRIMARY KEY ("year")
);

-- CreateIndex
CREATE INDEX "StudentPhoto_studentId_idx" ON "StudentPhoto"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "Student_studentId_key" ON "Student"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "Student_lrn_key" ON "Student"("lrn");

-- CreateIndex
CREATE INDEX "Student_lrn_idx" ON "Student"("lrn");

-- CreateIndex
CREATE INDEX "Student_lastName_firstName_idx" ON "Student"("lastName", "firstName");

-- CreateIndex
CREATE INDEX "Student_program_yearLevel_status_idx" ON "Student"("program", "yearLevel", "status");

-- CreateIndex
CREATE UNIQUE INDEX "User_linkedStudentId_key" ON "User"("linkedStudentId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_linkedStudentId_fkey" FOREIGN KEY ("linkedStudentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Student" ADD CONSTRAINT "Student_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Student" ADD CONSTRAINT "Student_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentPhoto" ADD CONSTRAINT "StudentPhoto_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

