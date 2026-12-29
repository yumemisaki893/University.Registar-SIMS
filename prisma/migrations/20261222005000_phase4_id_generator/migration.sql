-- CreateEnum
CREATE TYPE "LayoutMode" AS ENUM ('CARD_ONLY', 'MOCKUP');

-- DropForeignKey
ALTER TABLE "GeneratedId" DROP CONSTRAINT "GeneratedId_templateId_fkey";

-- DropForeignKey
ALTER TABLE "IdTemplate" DROP CONSTRAINT "IdTemplate_createdById_fkey";

-- AlterTable
ALTER TABLE "GeneratedId" DROP COLUMN "blobUrl",
ADD COLUMN     "backPngBlobUrl" TEXT,
ADD COLUMN     "frontPngBlobUrl" TEXT NOT NULL,
ADD COLUMN     "generatedById" TEXT NOT NULL,
ADD COLUMN     "mappingSnapshotJson" JSONB NOT NULL,
ADD COLUMN     "revokedAt" TIMESTAMP(3),
ADD COLUMN     "snapshotBlobUrl" TEXT,
ADD COLUMN     "studentSnapshotJson" JSONB NOT NULL,
ADD COLUMN     "termId" TEXT;

-- AlterTable
ALTER TABLE "IdTemplate" DROP COLUMN "height",
DROP COLUMN "width",
ADD COLUMN     "backLayerCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "cardMaskLayerName" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "frontLayerCount" INTEGER NOT NULL,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "isDefault" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "layerMappingJson" JSONB NOT NULL,
ADD COLUMN     "layoutMode" "LayoutMode" NOT NULL DEFAULT 'CARD_ONLY',
ADD COLUMN     "previewThumbUrl" TEXT,
ADD COLUMN     "psdBlobKey" TEXT NOT NULL,
ADD COLUMN     "psdParsedCacheKey" TEXT NOT NULL,
ADD COLUMN     "psdSizeBytes" INTEGER NOT NULL,
ALTER COLUMN "psdBlobUrl" SET NOT NULL,
ALTER COLUMN "createdById" SET NOT NULL;

-- CreateIndex
CREATE INDEX "GeneratedId_studentId_createdAt_idx" ON "GeneratedId"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "GeneratedId_templateId_idx" ON "GeneratedId"("templateId");

-- CreateIndex
CREATE INDEX "IdTemplate_isActive_isDefault_idx" ON "IdTemplate"("isActive", "isDefault");

-- AddForeignKey
ALTER TABLE "IdTemplate" ADD CONSTRAINT "IdTemplate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GeneratedId" ADD CONSTRAINT "GeneratedId_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "IdTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

