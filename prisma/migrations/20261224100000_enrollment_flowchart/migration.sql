-- AlterTable
ALTER TABLE "EnrollmentWindow" ADD COLUMN "flowchartEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "EnrollmentWindow" ADD COLUMN "flowchartTitle" TEXT;
ALTER TABLE "EnrollmentWindow" ADD COLUMN "flowchartNote" TEXT;
