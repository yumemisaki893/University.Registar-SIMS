ALTER TABLE "ConversionApproval" ADD CONSTRAINT "ConversionApproval_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
