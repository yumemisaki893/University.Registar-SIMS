-- CreateEnum
CREATE TYPE "FeeCategory" AS ENUM ('TUITION', 'MISC', 'LABORATORY', 'LIBRARY', 'ATHLETIC', 'MEDICAL', 'ID_CARD', 'TECHNOLOGY', 'DEVELOPMENT', 'DORMITORY', 'NSTP', 'OTHER');

-- CreateEnum
CREATE TYPE "AssessmentStatus" AS ENUM ('ASSESSED', 'PARTIALLY_PAID', 'FULLY_PAID', 'OVERDUE', 'WRITTEN_OFF', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'CHECK', 'BANK_TRANSFER', 'GCASH', 'MAYA', 'CREDIT_CARD', 'DEBIT_CARD', 'ONLINE_GATEWAY', 'SCHOLARSHIP_CREDIT', 'OTHER');

-- CreateEnum
CREATE TYPE "InstallmentStatus" AS ENUM ('PENDING', 'PARTIALLY_PAID', 'PAID', 'OVERDUE');

-- CreateEnum
CREATE TYPE "DiscountType" AS ENUM ('PERCENTAGE', 'FIXED');

-- CreateEnum
CREATE TYPE "DiscountAppliesTo" AS ENUM ('TUITION_ONLY', 'TUITION_AND_FEES', 'TOTAL_FEES');

-- CreateEnum
CREATE TYPE "DiscountStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "ScholarshipType" AS ENUM ('GRANT', 'FULL', 'SCHOLARSHIP', 'PARTIAL', 'SUBSIDY', 'LOAN');

-- CreateEnum
CREATE TYPE "GrantStatus" AS ENUM ('APPLIED', 'UNDER_REVIEW', 'APPROVED', 'DISBURSED', 'LIQUIDATED', 'REJECTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "FeeStructure" (
    "id" TEXT NOT NULL,
    "program" TEXT NOT NULL,
    "curriculumVersion" TEXT,
    "yearLevel" INTEGER,
    "academicYear" TEXT NOT NULL,
    "tuitionPerUnit" DECIMAL(10,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'PHP',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "effectiveUntil" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeeStructure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeeItem" (
    "id" TEXT NOT NULL,
    "feeStructureId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "category" "FeeCategory" NOT NULL,
    "mandatory" BOOLEAN NOT NULL DEFAULT true,
    "perUnit" BOOLEAN NOT NULL DEFAULT false,
    "refundable" BOOLEAN NOT NULL DEFAULT false,
    "appliesToYearLevel" INTEGER[],

    CONSTRAINT "FeeItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeeAssessment" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "feeStructureId" TEXT,
    "totalUnits" INTEGER NOT NULL,
    "tuitionAmount" DECIMAL(12,2) NOT NULL,
    "feesAmount" DECIMAL(12,2) NOT NULL,
    "discountAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "scholarshipAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "totalAssessed" DECIMAL(12,2) NOT NULL,
    "amountPaid" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "balance" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "status" "AssessmentStatus" NOT NULL DEFAULT 'ASSESSED',
    "lineItemsJson" JSONB NOT NULL,
    "paymentTermJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT NOT NULL,

    CONSTRAINT "FeeAssessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "assessmentId" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'PHP',
    "method" "PaymentMethod" NOT NULL,
    "referenceNumber" TEXT NOT NULL,
    "gatewayProvider" TEXT,
    "gatewayPayloadJson" JSONB,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recordedById" TEXT NOT NULL,
    "voidedAt" TIMESTAMP(3),
    "voidedById" TEXT,
    "voidReason" TEXT,
    "receiptBlobUrl" TEXT,
    "notes" TEXT,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Installment" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "amountDue" DECIMAL(12,2) NOT NULL,
    "amountPaid" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "status" "InstallmentStatus" NOT NULL DEFAULT 'PENDING',
    "paidAt" TIMESTAMP(3),

    CONSTRAINT "Installment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Discount" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "type" "DiscountType" NOT NULL,
    "value" DECIMAL(12,2) NOT NULL,
    "appliesTo" "DiscountAppliesTo" NOT NULL,
    "program" TEXT,
    "yearLevel" INTEGER,
    "minUnits" INTEGER,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "effectiveUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Discount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentDiscount" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "discountId" TEXT NOT NULL,
    "termId" TEXT,
    "status" "DiscountStatus" NOT NULL DEFAULT 'PENDING',
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "verifiedDocBlobUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentDiscount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Scholarship" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "type" "ScholarshipType" NOT NULL,
    "sponsor" TEXT NOT NULL,
    "coverageJson" JSONB NOT NULL,
    "maxBenefitAmount" DECIMAL(12,2),
    "perTerm" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "effectiveUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Scholarship_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScholarshipGrant" (
    "id" TEXT NOT NULL,
    "scholarshipId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "termId" TEXT,
    "academicYear" TEXT NOT NULL,
    "status" "GrantStatus" NOT NULL DEFAULT 'APPLIED',
    "appliedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "disbursedAt" TIMESTAMP(3),
    "disbursedAmount" DECIMAL(12,2),
    "disbursementRef" TEXT,
    "disbursementPayloadJson" JSONB,
    "liquidationDueAt" TIMESTAMP(3),
    "liquidatedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "requiredDocumentsJson" JSONB NOT NULL,

    CONSTRAINT "ScholarshipGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialHoldConfig" (
    "id" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "thresholdAmount" DECIMAL(12,2),
    "gracePeriodDays" INTEGER NOT NULL DEFAULT 0,
    "holdType" "HoldType" NOT NULL DEFAULT 'FINANCIAL',
    "blocksJson" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinancialHoldConfig_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FeeStructure_program_yearLevel_academicYear_idx" ON "FeeStructure"("program", "yearLevel", "academicYear");

-- CreateIndex
CREATE INDEX "FeeStructure_isActive_idx" ON "FeeStructure"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "FeeItem_feeStructureId_code_key" ON "FeeItem"("feeStructureId", "code");

-- CreateIndex
CREATE INDEX "FeeAssessment_status_idx" ON "FeeAssessment"("status");

-- CreateIndex
CREATE INDEX "FeeAssessment_termId_idx" ON "FeeAssessment"("termId");

-- CreateIndex
CREATE UNIQUE INDEX "FeeAssessment_studentId_termId_key" ON "FeeAssessment"("studentId", "termId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_referenceNumber_key" ON "Payment"("referenceNumber");

-- CreateIndex
CREATE INDEX "Payment_studentId_paidAt_idx" ON "Payment"("studentId", "paidAt");

-- CreateIndex
CREATE INDEX "Payment_assessmentId_idx" ON "Payment"("assessmentId");

-- CreateIndex
CREATE INDEX "Payment_voidedAt_idx" ON "Payment"("voidedAt");

-- CreateIndex
CREATE INDEX "Installment_status_dueDate_idx" ON "Installment"("status", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "Installment_assessmentId_sequence_key" ON "Installment"("assessmentId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "Discount_code_key" ON "Discount"("code");

-- CreateIndex
CREATE INDEX "StudentDiscount_studentId_status_idx" ON "StudentDiscount"("studentId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "StudentDiscount_studentId_discountId_termId_key" ON "StudentDiscount"("studentId", "discountId", "termId");

-- CreateIndex
CREATE UNIQUE INDEX "Scholarship_code_key" ON "Scholarship"("code");

-- CreateIndex
CREATE INDEX "ScholarshipGrant_studentId_status_idx" ON "ScholarshipGrant"("studentId", "status");

-- CreateIndex
CREATE INDEX "ScholarshipGrant_scholarshipId_academicYear_idx" ON "ScholarshipGrant"("scholarshipId", "academicYear");

-- CreateIndex
CREATE INDEX "ScholarshipGrant_status_liquidationDueAt_idx" ON "ScholarshipGrant"("status", "liquidationDueAt");

-- AddForeignKey
ALTER TABLE "FeeItem" ADD CONSTRAINT "FeeItem_feeStructureId_fkey" FOREIGN KEY ("feeStructureId") REFERENCES "FeeStructure"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeAssessment" ADD CONSTRAINT "FeeAssessment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeAssessment" ADD CONSTRAINT "FeeAssessment_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeAssessment" ADD CONSTRAINT "FeeAssessment_feeStructureId_fkey" FOREIGN KEY ("feeStructureId") REFERENCES "FeeStructure"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "FeeAssessment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Installment" ADD CONSTRAINT "Installment_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "FeeAssessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentDiscount" ADD CONSTRAINT "StudentDiscount_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentDiscount" ADD CONSTRAINT "StudentDiscount_discountId_fkey" FOREIGN KEY ("discountId") REFERENCES "Discount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScholarshipGrant" ADD CONSTRAINT "ScholarshipGrant_scholarshipId_fkey" FOREIGN KEY ("scholarshipId") REFERENCES "Scholarship"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScholarshipGrant" ADD CONSTRAINT "ScholarshipGrant_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

