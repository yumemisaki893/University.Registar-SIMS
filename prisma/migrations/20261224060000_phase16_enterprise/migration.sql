-- CreateEnum
CREATE TYPE "IdpProtocol" AS ENUM ('OIDC', 'SAML2');

-- CreateEnum
CREATE TYPE "IdpKind" AS ENUM ('INTERNAL_EXTERNAL', 'NATIONAL_PARTNER', 'CAMPUS_PARTNER');

-- CreateEnum
CREATE TYPE "AccessEffect" AS ENUM ('ALLOW', 'BLOCK', 'REQUIRE_STEP_UP', 'DENY_AND_ALERT');

-- CreateEnum
CREATE TYPE "StepUpType" AS ENUM ('MFA_TOTP', 'WEBAUTHN_PASSKEY', 'EMAIL_OTP', 'SMS_OTP', 'APPROVAL_BY_MANAGER');

-- CreateEnum
CREATE TYPE "FederationPartnerKind" AS ENUM ('INTERNAL_CAMPUS', 'PARTNER_HEI', 'DEPED', 'CHED', 'PRC', 'LGU', 'DBM', 'OTHER_GOVERNMENT');

-- CreateEnum
CREATE TYPE "FederationTrustLevel" AS ENUM ('INTERNAL', 'HIGH', 'STANDARD', 'EXTERNAL', 'LOW');

-- CreateEnum
CREATE TYPE "FederationDirection" AS ENUM ('INBOUND', 'OUTBOUND');

-- CreateEnum
CREATE TYPE "FederationTxStatus" AS ENUM ('PENDING', 'SUCCESS', 'FAILURE', 'REJECTED', 'TIMEOUT');

-- CreateEnum
CREATE TYPE "DataClassification" AS ENUM ('PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED', 'PII', 'PHI');

-- CreateEnum
CREATE TYPE "DatasetKind" AS ENUM ('RAW_TABLE', 'MATERIALIZED_VIEW', 'OLAP_CUBE', 'REPORT', 'SNAPSHOT', 'EXPORT');

-- CreateEnum
CREATE TYPE "ChedSubmissionType" AS ENUM ('HEMIS_ENROLLMENT', 'HEMIS_GRADUATES', 'HEMIS_PROGRAMS', 'HEIDA_FACULTY', 'HEIDA_FACILITIES', 'COPC_ANNUAL_REPORT', 'GRADUATE_TRACER', 'OTHER');

-- CreateEnum
CREATE TYPE "ChedSubmissionStatus" AS ENUM ('QUEUED', 'SUBMITTING', 'ACCEPTED', 'ACKNOWLEDGED', 'REJECTED', 'FAILED', 'RETRY_EXHAUSTED', 'MANUAL_OVERRIDE');

-- CreateEnum
CREATE TYPE "SiemProtocol" AS ENUM ('SPLUNK_HEC', 'SENTINEL_LOG_ANALYTICS', 'ELASTIC_BULK', 'SYSLOG_TCP', 'SYSLOG_TLS', 'WEBHOOK');

-- CreateEnum
CREATE TYPE "MultiSigStatus" AS ENUM ('PENDING', 'PARTIAL_QUORUM', 'QUORUM_REACHED', 'EXPIRED', 'REJECTED');

-- CreateEnum
CREATE TYPE "HardwareDeviceType" AS ENUM ('ID_CARD_PRINTER', 'BIOMETRIC_SCANNER', 'RFID_READER', 'BARCODE_SCANNER', 'ATTENDANCE_TERMINAL', 'KIOSK', 'PAYMENT_TERMINAL', 'DOCUMENT_SCANNER', 'OTHER');

-- CreateEnum
CREATE TYPE "HardwareJobStatus" AS ENUM ('QUEUED', 'IN_PROGRESS', 'SUCCESS', 'FAILURE', 'CANCELLED', 'TIMEOUT');

-- CreateEnum
CREATE TYPE "ControlStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'IMPLEMENTED', 'VERIFIED', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "IncidentCategory2" AS ENUM ('DATA_BREACH', 'UNAUTHORIZED_ACCESS', 'DOS_ATTACK', 'MALWARE', 'INSIDER_THREAT', 'PHISHING', 'CREDENTIAL_STUFFING', 'ACCOUNT_COMPROMISE', 'PHYSICAL_SECURITY', 'SYSTEM_OUTAGE', 'OTHER');

-- CreateEnum
CREATE TYPE "SecuritySeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "SecurityIncidentStatus" AS ENUM ('OPEN', 'CONTAINED', 'ERADICATED', 'RECOVERED', 'CLOSED', 'POSTMORTEM_DONE');

-- AlterTable
ALTER TABLE "Enrollment" ADD COLUMN     "isCrossCampus" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "IdentityProvider" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "protocol" "IdpProtocol" NOT NULL,
    "kind" "IdpKind" NOT NULL,
    "issuerUrl" TEXT,
    "authorizationUrl" TEXT,
    "tokenUrl" TEXT,
    "userinfoUrl" TEXT,
    "jwksUrl" TEXT,
    "samlEntityId" TEXT,
    "samlSsoUrl" TEXT,
    "samlCertificatePem" TEXT,
    "clientId" TEXT,
    "clientSecretEncrypted" TEXT,
    "scopesJson" JSONB,
    "attributeMappingJson" JSONB NOT NULL,
    "jitProvisioningEnabled" BOOLEAN NOT NULL DEFAULT true,
    "jitDefaultRole" TEXT,
    "requireVerifiedEmail" BOOLEAN NOT NULL DEFAULT true,
    "allowedEmailDomainsJson" JSONB,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IdentityProvider_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserIdentityLink" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "identityProviderId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "externalEmail" TEXT,
    "attributesJson" JSONB,
    "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),

    CONSTRAINT "UserIdentityLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScimConfiguration" (
    "id" TEXT NOT NULL,
    "providerName" TEXT NOT NULL,
    "bearerTokenHash" TEXT NOT NULL,
    "basePath" TEXT NOT NULL,
    "attributeMappingJson" JSONB,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastSyncAt" TIMESTAMP(3),
    "lastSyncStatus" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScimConfiguration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScimSyncLog" (
    "id" TEXT NOT NULL,
    "configurationId" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "detailJson" JSONB,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScimSyncLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeviceRegistration" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "deviceFingerprint" TEXT NOT NULL,
    "deviceName" TEXT,
    "platform" TEXT,
    "browser" TEXT,
    "publicKeyJwkJson" JSONB,
    "isTrusted" BOOLEAN NOT NULL DEFAULT false,
    "trustedAt" TIMESTAMP(3),
    "trustedById" TEXT,
    "revokedAt" TIMESTAMP(3),
    "revokedById" TEXT,
    "revocationReason" TEXT,
    "lastSeenAt" TIMESTAMP(3),
    "lastSeenIpHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeviceRegistration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConditionalAccessPolicy" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "appliesToRolesJson" JSONB,
    "appliesToDepartmentsJson" JSONB,
    "appliesToActionsJson" JSONB,
    "conditionJson" JSONB NOT NULL,
    "effect" "AccessEffect" NOT NULL DEFAULT 'ALLOW',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConditionalAccessPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StepUpChallenge" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "challengeType" "StepUpType" NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "contextJson" JSONB,

    CONSTRAINT "StepUpChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrustedNetwork" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "cidr" TEXT NOT NULL,
    "campusId" TEXT,
    "isInternal" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrustedNetwork_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FederationPartner" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "FederationPartnerKind" NOT NULL,
    "institutionName" TEXT NOT NULL,
    "campusId" TEXT,
    "trustLevel" "FederationTrustLevel" NOT NULL DEFAULT 'EXTERNAL',
    "signingKeyId" TEXT,
    "verificationUrl" TEXT,
    "oauthClientId" TEXT,
    "oauthClientSecretEncrypted" TEXT,
    "callbackSecretEncrypted" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FederationPartner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FederationTransaction" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "direction" "FederationDirection" NOT NULL,
    "transactionType" TEXT NOT NULL,
    "subjectReference" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "payloadDigest" TEXT NOT NULL,
    "responseDigest" TEXT,
    "status" "FederationTxStatus" NOT NULL DEFAULT 'PENDING',
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "durationMs" INTEGER,
    "signedByUs" BOOLEAN NOT NULL DEFAULT false,
    "verifiedPartnerSig" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "FederationTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TransferAgreement" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "programCode" TEXT NOT NULL,
    "partnerProgramCode" TEXT NOT NULL,
    "creditEquivalencyJson" JSONB NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "effectiveUntil" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TransferAgreement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DataDomain" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "ownerUserId" TEXT NOT NULL,
    "classification" "DataClassification" NOT NULL,
    "defaultRetentionYears" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DataDomain_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DataDataset" (
    "id" TEXT NOT NULL,
    "domainId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "kind" "DatasetKind" NOT NULL,
    "description" TEXT,
    "sourceQuerySql" TEXT,
    "classification" "DataClassification" NOT NULL,
    "pii" BOOLEAN NOT NULL DEFAULT false,
    "phi" BOOLEAN NOT NULL DEFAULT false,
    "containsMinorData" BOOLEAN NOT NULL DEFAULT false,
    "refreshCadence" TEXT,
    "lastRefreshedAt" TIMESTAMP(3),
    "ownerUserId" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DataDataset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DatasetLineage" (
    "id" TEXT NOT NULL,
    "sourceDatasetId" TEXT NOT NULL,
    "targetDatasetId" TEXT NOT NULL,
    "transformation" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DatasetLineage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OlapCube" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "factDatasetCode" TEXT NOT NULL,
    "dimensionsJson" JSONB NOT NULL,
    "measuresJson" JSONB NOT NULL,
    "classification" "DataClassification" NOT NULL,
    "refreshCadence" TEXT NOT NULL,
    "lastBuiltAt" TIMESTAMP(3),
    "rowCount" INTEGER,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OlapCube_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExportAudit" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "datasetCode" TEXT NOT NULL,
    "queryJson" JSONB NOT NULL,
    "rowCount" INTEGER NOT NULL,
    "byteSize" INTEGER,
    "format" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "destinationRef" TEXT,
    "classification" "DataClassification" NOT NULL,
    "containsPii" BOOLEAN NOT NULL DEFAULT false,
    "accessLimitHit" BOOLEAN NOT NULL DEFAULT false,
    "exportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ipHash" TEXT,

    CONSTRAINT "ExportAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DataAccessRequest" (
    "id" TEXT NOT NULL,
    "datasetCode" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "intendedUse" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNotes" TEXT,
    "grantExpiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DataAccessRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChedSubmission" (
    "id" TEXT NOT NULL,
    "submissionType" "ChedSubmissionType" NOT NULL,
    "academicYear" TEXT NOT NULL,
    "semester" TEXT,
    "termId" TEXT,
    "campusId" TEXT,
    "payloadBlobUrl" TEXT NOT NULL,
    "payloadDigest" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedById" TEXT NOT NULL,
    "referenceNumber" TEXT,
    "status" "ChedSubmissionStatus" NOT NULL DEFAULT 'QUEUED',
    "responseBlobUrl" TEXT,
    "acknowledgmentBlobUrl" TEXT,
    "errorMessage" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastAttemptAt" TIMESTAMP(3),
    "nextRetryAt" TIMESTAMP(3),
    "signedByUs" BOOLEAN NOT NULL DEFAULT false,
    "signatureMethod" TEXT,

    CONSTRAINT "ChedSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChedSubmissionLog" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "attemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "httpStatus" INTEGER,
    "responseSnippet" TEXT,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "durationMs" INTEGER,

    CONSTRAINT "ChedSubmissionLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiemConfiguration" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "protocol" "SiemProtocol" NOT NULL,
    "endpointUrl" TEXT NOT NULL,
    "apiKeyEncrypted" TEXT,
    "format" TEXT NOT NULL,
    "includeCategoriesJson" JSONB,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastFlushAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiemConfiguration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiemForwardQueue" (
    "id" TEXT NOT NULL,
    "configurationId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "payloadJson" JSONB NOT NULL,
    "queuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attemptedAt" TIMESTAMP(3),
    "forwardedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,

    CONSTRAINT "SiemForwardQueue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SignaturePolicy" (
    "id" TEXT NOT NULL,
    "documentKind" "DocumentKind" NOT NULL,
    "requiredSigners" INTEGER NOT NULL,
    "totalSignerSlots" INTEGER NOT NULL,
    "eligibleSignerRolesJson" JSONB NOT NULL,
    "eligibleSignerUserIdsJson" JSONB,
    "requireDistinctDepartments" BOOLEAN NOT NULL DEFAULT true,
    "requireDistinctCampuses" BOOLEAN NOT NULL DEFAULT false,
    "policyBlobUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SignaturePolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MultiSignatureRequest" (
    "id" TEXT NOT NULL,
    "signaturePolicyId" TEXT NOT NULL,
    "documentKind" "DocumentKind" NOT NULL,
    "documentId" TEXT NOT NULL,
    "documentDigest" TEXT NOT NULL,
    "initiatedById" TEXT NOT NULL,
    "initiatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "status" "MultiSigStatus" NOT NULL DEFAULT 'PENDING',
    "completedAt" TIMESTAMP(3),
    "threshold" INTEGER NOT NULL,

    CONSTRAINT "MultiSignatureRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MultiSignatureContribution" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "signerId" TEXT NOT NULL,
    "signerRole" TEXT NOT NULL,
    "signerDepartmentId" TEXT,
    "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "signatureValue" TEXT NOT NULL,
    "publicKeyJwkJson" JSONB,
    "documentDigestAtSigning" TEXT NOT NULL,
    "ipHash" TEXT,
    "deviceFingerprint" TEXT,

    CONSTRAINT "MultiSignatureContribution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HardwareDevice" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "deviceType" "HardwareDeviceType" NOT NULL,
    "campusId" TEXT NOT NULL,
    "departmentId" TEXT,
    "manufacturer" TEXT,
    "model" TEXT,
    "serialNumber" TEXT,
    "ipAddress" TEXT,
    "firmwareVersion" TEXT,
    "apiEndpointUrl" TEXT,
    "apiKeyEncrypted" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastHealthCheckAt" TIMESTAMP(3),
    "lastHealthStatus" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HardwareDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HardwareJob" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "jobType" TEXT NOT NULL,
    "payloadJson" JSONB NOT NULL,
    "initiatedById" TEXT NOT NULL,
    "status" "HardwareJobStatus" NOT NULL DEFAULT 'QUEUED',
    "queuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "errorMessage" TEXT,
    "outputBlobUrl" TEXT,

    CONSTRAINT "HardwareJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ComplianceControl" (
    "id" TEXT NOT NULL,
    "frameworkCode" TEXT NOT NULL,
    "controlId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "implementationStatus" "ControlStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "evidenceBlobUrlsJson" JSONB,
    "ownerUserId" TEXT,
    "lastReviewedAt" TIMESTAMP(3),
    "nextReviewAt" TIMESTAMP(3),
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ComplianceControl_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SystemEvidenceLink" (
    "id" TEXT NOT NULL,
    "controlId" TEXT NOT NULL,
    "artifactType" TEXT NOT NULL,
    "artifactRef" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SystemEvidenceLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ComplianceAssessment" (
    "id" TEXT NOT NULL,
    "frameworkCode" TEXT NOT NULL,
    "assessmentDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assessorName" TEXT NOT NULL,
    "overallScore" DOUBLE PRECISION,
    "findingsJson" JSONB NOT NULL,
    "reportBlobUrl" TEXT,
    "nextAssessmentDueAt" TIMESTAMP(3),

    CONSTRAINT "ComplianceAssessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IncidentResponseRecord" (
    "id" TEXT NOT NULL,
    "incidentNumber" TEXT NOT NULL,
    "category" "IncidentCategory2" NOT NULL,
    "severity" "SecuritySeverity" NOT NULL,
    "detectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "detectedBy" TEXT NOT NULL,
    "affectedSystemsJson" JSONB,
    "affectedUserCount" INTEGER,
    "dataCategoryAffectedJson" JSONB,
    "description" TEXT NOT NULL,
    "containmentSummary" TEXT,
    "eradicationSummary" TEXT,
    "recoverySummary" TEXT,
    "postMortemSummary" TEXT,
    "status" "SecurityIncidentStatus" NOT NULL DEFAULT 'OPEN',
    "openedById" TEXT NOT NULL,
    "closedById" TEXT,
    "closedAt" TIMESTAMP(3),
    "reportableToNpc" BOOLEAN NOT NULL DEFAULT false,
    "npcNotifiedAt" TIMESTAMP(3),
    "npcReferenceNumber" TEXT,
    "lessonsLearned" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IncidentResponseRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "IdentityProvider_code_key" ON "IdentityProvider"("code");

-- CreateIndex
CREATE INDEX "IdentityProvider_protocol_isActive_idx" ON "IdentityProvider"("protocol", "isActive");

-- CreateIndex
CREATE INDEX "IdentityProvider_kind_isActive_idx" ON "IdentityProvider"("kind", "isActive");

-- CreateIndex
CREATE INDEX "UserIdentityLink_userId_idx" ON "UserIdentityLink"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "UserIdentityLink_identityProviderId_externalId_key" ON "UserIdentityLink"("identityProviderId", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "UserIdentityLink_userId_identityProviderId_key" ON "UserIdentityLink"("userId", "identityProviderId");

-- CreateIndex
CREATE UNIQUE INDEX "ScimConfiguration_basePath_key" ON "ScimConfiguration"("basePath");

-- CreateIndex
CREATE INDEX "ScimSyncLog_configurationId_occurredAt_idx" ON "ScimSyncLog"("configurationId", "occurredAt");

-- CreateIndex
CREATE INDEX "DeviceRegistration_userId_revokedAt_idx" ON "DeviceRegistration"("userId", "revokedAt");

-- CreateIndex
CREATE INDEX "DeviceRegistration_isTrusted_revokedAt_idx" ON "DeviceRegistration"("isTrusted", "revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceRegistration_userId_deviceFingerprint_key" ON "DeviceRegistration"("userId", "deviceFingerprint");

-- CreateIndex
CREATE UNIQUE INDEX "ConditionalAccessPolicy_code_key" ON "ConditionalAccessPolicy"("code");

-- CreateIndex
CREATE INDEX "ConditionalAccessPolicy_isActive_priority_idx" ON "ConditionalAccessPolicy"("isActive", "priority");

-- CreateIndex
CREATE INDEX "StepUpChallenge_userId_consumedAt_expiresAt_idx" ON "StepUpChallenge"("userId", "consumedAt", "expiresAt");

-- CreateIndex
CREATE INDEX "TrustedNetwork_isActive_idx" ON "TrustedNetwork"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "FederationPartner_code_key" ON "FederationPartner"("code");

-- CreateIndex
CREATE INDEX "FederationPartner_kind_isActive_idx" ON "FederationPartner"("kind", "isActive");

-- CreateIndex
CREATE INDEX "FederationPartner_trustLevel_idx" ON "FederationPartner"("trustLevel");

-- CreateIndex
CREATE INDEX "FederationTransaction_partnerId_startedAt_idx" ON "FederationTransaction"("partnerId", "startedAt");

-- CreateIndex
CREATE INDEX "FederationTransaction_transactionType_status_idx" ON "FederationTransaction"("transactionType", "status");

-- CreateIndex
CREATE INDEX "FederationTransaction_subjectReference_idx" ON "FederationTransaction"("subjectReference");

-- CreateIndex
CREATE INDEX "TransferAgreement_partnerId_programCode_isActive_idx" ON "TransferAgreement"("partnerId", "programCode", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "DataDomain_code_key" ON "DataDomain"("code");

-- CreateIndex
CREATE INDEX "DataDomain_classification_isActive_idx" ON "DataDomain"("classification", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "DataDataset_code_key" ON "DataDataset"("code");

-- CreateIndex
CREATE INDEX "DataDataset_domainId_kind_idx" ON "DataDataset"("domainId", "kind");

-- CreateIndex
CREATE INDEX "DataDataset_classification_isActive_idx" ON "DataDataset"("classification", "isActive");

-- CreateIndex
CREATE INDEX "DataDataset_code_idx" ON "DataDataset"("code");

-- CreateIndex
CREATE INDEX "DatasetLineage_targetDatasetId_idx" ON "DatasetLineage"("targetDatasetId");

-- CreateIndex
CREATE UNIQUE INDEX "DatasetLineage_sourceDatasetId_targetDatasetId_key" ON "DatasetLineage"("sourceDatasetId", "targetDatasetId");

-- CreateIndex
CREATE UNIQUE INDEX "OlapCube_code_key" ON "OlapCube"("code");

-- CreateIndex
CREATE INDEX "OlapCube_code_idx" ON "OlapCube"("code");

-- CreateIndex
CREATE INDEX "ExportAudit_actorId_exportedAt_idx" ON "ExportAudit"("actorId", "exportedAt");

-- CreateIndex
CREATE INDEX "ExportAudit_destination_exportedAt_idx" ON "ExportAudit"("destination", "exportedAt");

-- CreateIndex
CREATE INDEX "ExportAudit_datasetCode_exportedAt_idx" ON "ExportAudit"("datasetCode", "exportedAt");

-- CreateIndex
CREATE INDEX "DataAccessRequest_requesterId_status_idx" ON "DataAccessRequest"("requesterId", "status");

-- CreateIndex
CREATE INDEX "DataAccessRequest_datasetCode_status_idx" ON "DataAccessRequest"("datasetCode", "status");

-- CreateIndex
CREATE INDEX "ChedSubmission_submissionType_academicYear_status_idx" ON "ChedSubmission"("submissionType", "academicYear", "status");

-- CreateIndex
CREATE INDEX "ChedSubmission_campusId_academicYear_idx" ON "ChedSubmission"("campusId", "academicYear");

-- CreateIndex
CREATE INDEX "ChedSubmission_status_nextRetryAt_idx" ON "ChedSubmission"("status", "nextRetryAt");

-- CreateIndex
CREATE INDEX "ChedSubmissionLog_submissionId_attemptNumber_idx" ON "ChedSubmissionLog"("submissionId", "attemptNumber");

-- CreateIndex
CREATE UNIQUE INDEX "SiemConfiguration_code_key" ON "SiemConfiguration"("code");

-- CreateIndex
CREATE INDEX "SiemConfiguration_isActive_idx" ON "SiemConfiguration"("isActive");

-- CreateIndex
CREATE INDEX "SiemForwardQueue_configurationId_forwardedAt_idx" ON "SiemForwardQueue"("configurationId", "forwardedAt");

-- CreateIndex
CREATE INDEX "SiemForwardQueue_queuedAt_idx" ON "SiemForwardQueue"("queuedAt");

-- CreateIndex
CREATE INDEX "SignaturePolicy_documentKind_isActive_idx" ON "SignaturePolicy"("documentKind", "isActive");

-- CreateIndex
CREATE INDEX "MultiSignatureRequest_documentKind_documentId_idx" ON "MultiSignatureRequest"("documentKind", "documentId");

-- CreateIndex
CREATE INDEX "MultiSignatureRequest_status_expiresAt_idx" ON "MultiSignatureRequest"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "MultiSignatureContribution_requestId_signedAt_idx" ON "MultiSignatureContribution"("requestId", "signedAt");

-- CreateIndex
CREATE UNIQUE INDEX "MultiSignatureContribution_requestId_signerId_key" ON "MultiSignatureContribution"("requestId", "signerId");

-- CreateIndex
CREATE UNIQUE INDEX "HardwareDevice_code_key" ON "HardwareDevice"("code");

-- CreateIndex
CREATE INDEX "HardwareDevice_deviceType_isActive_idx" ON "HardwareDevice"("deviceType", "isActive");

-- CreateIndex
CREATE INDEX "HardwareDevice_campusId_isActive_idx" ON "HardwareDevice"("campusId", "isActive");

-- CreateIndex
CREATE INDEX "HardwareJob_deviceId_status_queuedAt_idx" ON "HardwareJob"("deviceId", "status", "queuedAt");

-- CreateIndex
CREATE INDEX "ComplianceControl_frameworkCode_implementationStatus_idx" ON "ComplianceControl"("frameworkCode", "implementationStatus");

-- CreateIndex
CREATE UNIQUE INDEX "ComplianceControl_frameworkCode_controlId_key" ON "ComplianceControl"("frameworkCode", "controlId");

-- CreateIndex
CREATE INDEX "SystemEvidenceLink_controlId_idx" ON "SystemEvidenceLink"("controlId");

-- CreateIndex
CREATE UNIQUE INDEX "SystemEvidenceLink_controlId_artifactRef_key" ON "SystemEvidenceLink"("controlId", "artifactRef");

-- CreateIndex
CREATE INDEX "ComplianceAssessment_frameworkCode_assessmentDate_idx" ON "ComplianceAssessment"("frameworkCode", "assessmentDate");

-- CreateIndex
CREATE UNIQUE INDEX "IncidentResponseRecord_incidentNumber_key" ON "IncidentResponseRecord"("incidentNumber");

-- CreateIndex
CREATE INDEX "IncidentResponseRecord_status_detectedAt_idx" ON "IncidentResponseRecord"("status", "detectedAt");

-- CreateIndex
CREATE INDEX "IncidentResponseRecord_severity_status_idx" ON "IncidentResponseRecord"("severity", "status");

-- CreateIndex
CREATE INDEX "IncidentResponseRecord_reportableToNpc_npcNotifiedAt_idx" ON "IncidentResponseRecord"("reportableToNpc", "npcNotifiedAt");

-- AddForeignKey
ALTER TABLE "UserIdentityLink" ADD CONSTRAINT "UserIdentityLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserIdentityLink" ADD CONSTRAINT "UserIdentityLink_identityProviderId_fkey" FOREIGN KEY ("identityProviderId") REFERENCES "IdentityProvider"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScimSyncLog" ADD CONSTRAINT "ScimSyncLog_configurationId_fkey" FOREIGN KEY ("configurationId") REFERENCES "ScimConfiguration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeviceRegistration" ADD CONSTRAINT "DeviceRegistration_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StepUpChallenge" ADD CONSTRAINT "StepUpChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrustedNetwork" ADD CONSTRAINT "TrustedNetwork_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "InstitutionCampus"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FederationPartner" ADD CONSTRAINT "FederationPartner_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "InstitutionCampus"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FederationTransaction" ADD CONSTRAINT "FederationTransaction_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "FederationPartner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransferAgreement" ADD CONSTRAINT "TransferAgreement_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "FederationPartner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DataDataset" ADD CONSTRAINT "DataDataset_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "DataDomain"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DatasetLineage" ADD CONSTRAINT "DatasetLineage_sourceDatasetId_fkey" FOREIGN KEY ("sourceDatasetId") REFERENCES "DataDataset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DatasetLineage" ADD CONSTRAINT "DatasetLineage_targetDatasetId_fkey" FOREIGN KEY ("targetDatasetId") REFERENCES "DataDataset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChedSubmission" ADD CONSTRAINT "ChedSubmission_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChedSubmission" ADD CONSTRAINT "ChedSubmission_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "InstitutionCampus"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChedSubmissionLog" ADD CONSTRAINT "ChedSubmissionLog_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "ChedSubmission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiemForwardQueue" ADD CONSTRAINT "SiemForwardQueue_configurationId_fkey" FOREIGN KEY ("configurationId") REFERENCES "SiemConfiguration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MultiSignatureRequest" ADD CONSTRAINT "MultiSignatureRequest_signaturePolicyId_fkey" FOREIGN KEY ("signaturePolicyId") REFERENCES "SignaturePolicy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MultiSignatureContribution" ADD CONSTRAINT "MultiSignatureContribution_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "MultiSignatureRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MultiSignatureContribution" ADD CONSTRAINT "MultiSignatureContribution_signerId_fkey" FOREIGN KEY ("signerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HardwareDevice" ADD CONSTRAINT "HardwareDevice_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "InstitutionCampus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HardwareDevice" ADD CONSTRAINT "HardwareDevice_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HardwareJob" ADD CONSTRAINT "HardwareJob_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "HardwareDevice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemEvidenceLink" ADD CONSTRAINT "SystemEvidenceLink_controlId_fkey" FOREIGN KEY ("controlId") REFERENCES "ComplianceControl"("id") ON DELETE CASCADE ON UPDATE CASCADE;

