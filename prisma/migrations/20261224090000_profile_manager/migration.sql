-- AlterTable
ALTER TABLE "User" ADD COLUMN "username" TEXT;
ALTER TABLE "User" ADD COLUMN "image" TEXT;
ALTER TABLE "User" ADD COLUMN "contactNumbersJson" JSONB;
ALTER TABLE "User" ADD COLUMN "secondaryEmailsJson" JSONB;
ALTER TABLE "User" ADD COLUMN "socialAccountsJson" JSONB;

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
