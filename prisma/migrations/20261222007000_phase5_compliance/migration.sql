-- CreateEnum
CREATE TYPE "DsarType" AS ENUM ('EXPORT', 'CORRECTION', 'ERASURE');

-- CreateEnum
CREATE TYPE "DsarStatus" AS ENUM ('PENDING', 'FULFILLED', 'REJECTED');

-- CreateEnum
CREATE TYPE "BatchStatus" AS ENUM ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'PARTIAL', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BatchItemStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- AlterTable
ALTER TABLE "Enrollment" ADD COLUMN     "retentionBlocked" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "RetentionPolicy" ADD COLUMN     "minimumRetentionYears" INTEGER,
ADD COLUMN     "permanentArchive" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "recordClass" TEXT;

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "publicVerifyEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "publicVerifyToken" TEXT,
ADD COLUMN     "retentionBlocked" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "DsarRequest" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "requestedBy" TEXT NOT NULL,
    "type" "DsarType" NOT NULL,
    "status" "DsarStatus" NOT NULL DEFAULT 'PENDING',
    "fulfilledAt" TIMESTAMP(3),
    "fulfilledBy" TEXT,
    "downloadUrl" TEXT,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DsarRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdBatch" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "termId" TEXT,
    "filterJson" JSONB NOT NULL,
    "status" "BatchStatus" NOT NULL DEFAULT 'QUEUED',
    "totalCount" INTEGER NOT NULL,
    "completedCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "errorJson" JSONB,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "IdBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdBatchItem" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "status" "BatchItemStatus" NOT NULL DEFAULT 'PENDING',
    "generatedId" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IdBatchItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "linkUrl" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationPreference" (
    "userId" TEXT NOT NULL,
    "emailEnabled" BOOLEAN NOT NULL DEFAULT true,
    "inAppEnabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "PublicVerifyAttempt" (
    "id" TEXT NOT NULL,
    "ipHash" TEXT NOT NULL,
    "sid" TEXT,
    "success" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicVerifyAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DsarRequest_studentId_status_idx" ON "DsarRequest"("studentId", "status");

-- CreateIndex
CREATE INDEX "IdBatch_status_idx" ON "IdBatch"("status");

-- CreateIndex
CREATE INDEX "IdBatchItem_batchId_status_idx" ON "IdBatchItem"("batchId", "status");

-- CreateIndex
CREATE INDEX "Notification_recipientId_readAt_idx" ON "Notification"("recipientId", "readAt");

-- CreateIndex
CREATE INDEX "PublicVerifyAttempt_ipHash_createdAt_idx" ON "PublicVerifyAttempt"("ipHash", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Student_publicVerifyToken_key" ON "Student"("publicVerifyToken");

-- AddForeignKey
ALTER TABLE "DsarRequest" ADD CONSTRAINT "DsarRequest_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DsarRequest" ADD CONSTRAINT "DsarRequest_requestedBy_fkey" FOREIGN KEY ("requestedBy") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DsarRequest" ADD CONSTRAINT "DsarRequest_fulfilledBy_fkey" FOREIGN KEY ("fulfilledBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdBatch" ADD CONSTRAINT "IdBatch_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "IdTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdBatchItem" ADD CONSTRAINT "IdBatchItem_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "IdBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Phase 5: JSONB GIN index for AuditLog metadata free-text search (audit explorer)
CREATE INDEX IF NOT EXISTS "AuditLog_metadata_gin_idx" ON "AuditLog" USING GIN ("metadata");
