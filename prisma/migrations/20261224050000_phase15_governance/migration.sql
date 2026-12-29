-- CreateEnum
CREATE TYPE "DepartmentType" AS ENUM ('COLLEGE', 'DEPARTMENT', 'OFFICE', 'UNIT');

-- CreateEnum
CREATE TYPE "RoleAssignmentStatus" AS ENUM ('PENDING_APPROVAL', 'ACTIVE', 'REJECTED', 'REVOKED');

-- CreateEnum
CREATE TYPE "ReadAccessOutcome" AS ENUM ('ALLOWED', 'DENIED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Role" ADD VALUE 'ICT_ADMIN';
ALTER TYPE "Role" ADD VALUE 'ICT_SENIOR';
ALTER TYPE "Role" ADD VALUE 'REGISTRAR_DIRECTOR';
ALTER TYPE "Role" ADD VALUE 'DEPARTMENT_REGISTRAR';
ALTER TYPE "Role" ADD VALUE 'DEPARTMENT_ADMIN';
ALTER TYPE "Role" ADD VALUE 'DEPARTMENT_HEAD';
ALTER TYPE "Role" ADD VALUE 'OBSERVER';

-- AlterTable
ALTER TABLE "AuditLog" ADD COLUMN     "actorRole" TEXT,
ADD COLUMN     "campusId" TEXT,
ADD COLUMN     "departmentId" TEXT,
ADD COLUMN     "outcome" TEXT,
ADD COLUMN     "requestId" TEXT;

-- AlterTable
ALTER TABLE "Faculty" ADD COLUMN     "canViewDepartmentRoster" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "departmentId" TEXT,
ADD COLUMN     "isAssociateDean" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isDepartmentHead" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Section" ADD COLUMN     "departmentId" TEXT;

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "departmentId" TEXT;

-- AlterTable
ALTER TABLE "Subject" ADD COLUMN     "departmentId" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "defaultDepartmentId" TEXT,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "passwordResetExpiresAt" TIMESTAMP(3),
ADD COLUMN     "passwordResetTokenHash" TEXT,
ADD COLUMN     "tokenVersion" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "Department" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shortName" TEXT,
    "type" "DepartmentType" NOT NULL DEFAULT 'COLLEGE',
    "parentId" TEXT,
    "headId" TEXT,
    "campusId" TEXT NOT NULL,
    "contactEmail" TEXT,
    "contactPhone" TEXT,
    "officeLocation" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Program" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "degreeType" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Program_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgramCampusOffering" (
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "campusId" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "openingYear" INTEGER,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProgramCampusOffering_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserDepartmentScope" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "roleInDepartment" TEXT NOT NULL,
    "campusId" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "grantedById" TEXT NOT NULL,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "UserDepartmentScope_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoleAssignment" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "departmentId" TEXT,
    "reason" TEXT NOT NULL,
    "status" "RoleAssignmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "assignedById" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "approvalNote" TEXT,
    "revokedAt" TIMESTAMP(3),
    "revokedById" TEXT,
    "revocationReason" TEXT,

    CONSTRAINT "RoleAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReadAccessLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "departmentId" TEXT,
    "campusId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "entityOwnerId" TEXT,
    "accessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "requestId" TEXT,
    "ipHash" TEXT,
    "userAgent" TEXT,
    "outcome" "ReadAccessOutcome" NOT NULL DEFAULT 'ALLOWED',
    "reason" TEXT,

    CONSTRAINT "ReadAccessLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserAccessLimit" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "role" TEXT,
    "departmentId" TEXT,
    "campusId" TEXT,
    "actionType" TEXT NOT NULL,
    "windowMinutes" INTEGER NOT NULL DEFAULT 60,
    "maxCount" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserAccessLimit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccessLimitViolation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "actionType" TEXT NOT NULL,
    "limitId" TEXT,
    "attemptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "countInWindow" INTEGER NOT NULL,
    "maxAllowed" INTEGER NOT NULL,
    "windowMinutes" INTEGER NOT NULL,
    "blocked" BOOLEAN NOT NULL DEFAULT true,
    "notifiedAdminAt" TIMESTAMP(3),

    CONSTRAINT "AccessLimitViolation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FootprintViewLog" (
    "id" TEXT NOT NULL,
    "viewerId" TEXT NOT NULL,
    "viewerRole" TEXT NOT NULL,
    "viewerDepartmentId" TEXT,
    "targetUserId" TEXT NOT NULL,
    "targetRole" TEXT NOT NULL,
    "targetDepartmentId" TEXT,
    "action" TEXT NOT NULL,
    "filterJson" JSONB,
    "accessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "requestId" TEXT,
    "ipHash" TEXT,

    CONSTRAINT "FootprintViewLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Department_code_key" ON "Department"("code");

-- CreateIndex
CREATE INDEX "Department_campusId_isActive_idx" ON "Department"("campusId", "isActive");

-- CreateIndex
CREATE INDEX "Department_parentId_type_idx" ON "Department"("parentId", "type");

-- CreateIndex
CREATE INDEX "Department_code_idx" ON "Department"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Program_code_key" ON "Program"("code");

-- CreateIndex
CREATE INDEX "Program_departmentId_isActive_idx" ON "Program"("departmentId", "isActive");

-- CreateIndex
CREATE INDEX "ProgramCampusOffering_campusId_isActive_idx" ON "ProgramCampusOffering"("campusId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "ProgramCampusOffering_programId_campusId_key" ON "ProgramCampusOffering"("programId", "campusId");

-- CreateIndex
CREATE INDEX "UserDepartmentScope_userId_isActive_idx" ON "UserDepartmentScope"("userId", "isActive");

-- CreateIndex
CREATE INDEX "UserDepartmentScope_departmentId_roleInDepartment_isActive_idx" ON "UserDepartmentScope"("departmentId", "roleInDepartment", "isActive");

-- CreateIndex
CREATE INDEX "UserDepartmentScope_campusId_isActive_idx" ON "UserDepartmentScope"("campusId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "UserDepartmentScope_userId_departmentId_roleInDepartment_ca_key" ON "UserDepartmentScope"("userId", "departmentId", "roleInDepartment", "campusId");

-- CreateIndex
CREATE INDEX "RoleAssignment_userId_role_status_idx" ON "RoleAssignment"("userId", "role", "status");

-- CreateIndex
CREATE INDEX "RoleAssignment_departmentId_role_status_idx" ON "RoleAssignment"("departmentId", "role", "status");

-- CreateIndex
CREATE INDEX "ReadAccessLog_actorId_accessedAt_idx" ON "ReadAccessLog"("actorId", "accessedAt");

-- CreateIndex
CREATE INDEX "ReadAccessLog_entityType_entityId_accessedAt_idx" ON "ReadAccessLog"("entityType", "entityId", "accessedAt");

-- CreateIndex
CREATE INDEX "ReadAccessLog_departmentId_accessedAt_idx" ON "ReadAccessLog"("departmentId", "accessedAt");

-- CreateIndex
CREATE INDEX "ReadAccessLog_campusId_accessedAt_idx" ON "ReadAccessLog"("campusId", "accessedAt");

-- CreateIndex
CREATE INDEX "ReadAccessLog_outcome_accessedAt_idx" ON "ReadAccessLog"("outcome", "accessedAt");

-- CreateIndex
CREATE INDEX "UserAccessLimit_userId_actionType_isActive_idx" ON "UserAccessLimit"("userId", "actionType", "isActive");

-- CreateIndex
CREATE INDEX "UserAccessLimit_role_actionType_isActive_idx" ON "UserAccessLimit"("role", "actionType", "isActive");

-- CreateIndex
CREATE INDEX "UserAccessLimit_departmentId_actionType_isActive_idx" ON "UserAccessLimit"("departmentId", "actionType", "isActive");

-- CreateIndex
CREATE INDEX "UserAccessLimit_campusId_actionType_isActive_idx" ON "UserAccessLimit"("campusId", "actionType", "isActive");

-- CreateIndex
CREATE INDEX "AccessLimitViolation_userId_actionType_attemptedAt_idx" ON "AccessLimitViolation"("userId", "actionType", "attemptedAt");

-- CreateIndex
CREATE INDEX "AccessLimitViolation_blocked_attemptedAt_idx" ON "AccessLimitViolation"("blocked", "attemptedAt");

-- CreateIndex
CREATE INDEX "FootprintViewLog_viewerId_accessedAt_idx" ON "FootprintViewLog"("viewerId", "accessedAt");

-- CreateIndex
CREATE INDEX "FootprintViewLog_targetUserId_accessedAt_idx" ON "FootprintViewLog"("targetUserId", "accessedAt");

-- CreateIndex
CREATE INDEX "FootprintViewLog_viewerRole_accessedAt_idx" ON "FootprintViewLog"("viewerRole", "accessedAt");

-- CreateIndex
CREATE INDEX "AuditLog_departmentId_createdAt_idx" ON "AuditLog"("departmentId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_campusId_createdAt_idx" ON "AuditLog"("campusId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_userId_createdAt_idx" ON "AuditLog"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "Student" ADD CONSTRAINT "Student_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Faculty" ADD CONSTRAINT "Faculty_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Section" ADD CONSTRAINT "Section_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "InstitutionCampus"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Department" ADD CONSTRAINT "Department_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Department" ADD CONSTRAINT "Department_headId_fkey" FOREIGN KEY ("headId") REFERENCES "Faculty"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Department" ADD CONSTRAINT "Department_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "InstitutionCampus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Program" ADD CONSTRAINT "Program_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgramCampusOffering" ADD CONSTRAINT "ProgramCampusOffering_programId_fkey" FOREIGN KEY ("programId") REFERENCES "Program"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgramCampusOffering" ADD CONSTRAINT "ProgramCampusOffering_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "InstitutionCampus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserDepartmentScope" ADD CONSTRAINT "UserDepartmentScope_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserDepartmentScope" ADD CONSTRAINT "UserDepartmentScope_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserDepartmentScope" ADD CONSTRAINT "UserDepartmentScope_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "InstitutionCampus"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoleAssignment" ADD CONSTRAINT "RoleAssignment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoleAssignment" ADD CONSTRAINT "RoleAssignment_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadAccessLog" ADD CONSTRAINT "ReadAccessLog_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadAccessLog" ADD CONSTRAINT "ReadAccessLog_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "InstitutionCampus"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserAccessLimit" ADD CONSTRAINT "UserAccessLimit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserAccessLimit" ADD CONSTRAINT "UserAccessLimit_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserAccessLimit" ADD CONSTRAINT "UserAccessLimit_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "InstitutionCampus"("id") ON DELETE SET NULL ON UPDATE CASCADE;

