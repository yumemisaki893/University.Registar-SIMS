import { z } from "zod";

export const identityProviderCreateSchema = z.object({
  code: z.string().trim().min(2),
  name: z.string().trim().min(1),
  protocol: z.enum(["OIDC", "SAML2"]),
  kind: z.enum(["INTERNAL_EXTERNAL", "NATIONAL_PARTNER", "CAMPUS_PARTNER"]),
  issuerUrl: z.string().url().optional(),
  authorizationUrl: z.string().url().optional(),
  tokenUrl: z.string().url().optional(),
  userinfoUrl: z.string().url().optional(),
  jwksUrl: z.string().url().optional(),
  samlEntityId: z.string().trim().optional(),
  samlSsoUrl: z.string().url().optional(),
  samlCertificatePem: z.string().optional(),
  clientId: z.string().trim().optional(),
  clientSecret: z.string().optional(),
  scopesJson: z.array(z.string()).optional(),
  attributeMappingJson: z.record(z.string(), z.string()).default({ email: "email", firstName: "given_name", lastName: "family_name" }),
  jitProvisioningEnabled: z.boolean().default(true),
  jitDefaultRole: z.string().trim().optional(),
  requireVerifiedEmail: z.boolean().default(true),
  allowedEmailDomainsJson: z.array(z.string()).optional(),
}).superRefine((v, ctx) => {
  if (v.protocol === "OIDC") {
    if (!v.issuerUrl) ctx.addIssue({ code: "custom", path: ["issuerUrl"], message: "OIDC requires issuerUrl." });
    if (!v.clientId) ctx.addIssue({ code: "custom", path: ["clientId"], message: "OIDC requires clientId." });
  }
  if (v.protocol === "SAML2") {
    if (!v.samlEntityId) ctx.addIssue({ code: "custom", path: ["samlEntityId"], message: "SAML2 requires samlEntityId." });
    if (!v.samlSsoUrl) ctx.addIssue({ code: "custom", path: ["samlSsoUrl"], message: "SAML2 requires samlSsoUrl." });
    if (!v.samlCertificatePem) ctx.addIssue({ code: "custom", path: ["samlCertificatePem"], message: "SAML2 requires samlCertificatePem." });
  }
});
export type IdentityProviderCreateInput = z.infer<typeof identityProviderCreateSchema>;

export const scimConfigurationCreateSchema = z.object({
  providerName: z.string().trim().min(1),
  basePath: z.string().trim().regex(/^[A-Za-z0-9_-]+$/, "basePath must be URL-safe."),
  attributeMappingJson: z.record(z.string(), z.string()).optional(),
  defaultRole: z.string().trim().optional(),
});
export type ScimConfigurationCreateInput = z.infer<typeof scimConfigurationCreateSchema>;

export const scimUserPayloadSchema = z.object({
  userName: z.string().min(1),
  externalId: z.string().optional(),
  name: z.object({ givenName: z.string().optional(), familyName: z.string().optional(), formatted: z.string().optional() }).passthrough().optional(),
  emails: z.array(z.object({ value: z.string(), primary: z.boolean().optional(), type: z.string().optional() }).passthrough()).optional(),
  active: z.boolean().default(true),
  title: z.string().optional(),
  displayName: z.string().optional(),
  groups: z.array(z.object({ value: z.string().optional(), display: z.string().optional() }).passthrough()).optional(),
  roles: z.array(z.object({ value: z.string().optional() }).passthrough()).optional(),
  schemas: z.array(z.string()).optional(),
}).passthrough();

export const deviceRegistrationSchema = z.object({
  fingerprint: z.string().trim().min(16).max(200),
  deviceName: z.string().trim().max(120).optional(),
  platform: z.string().trim().max(60).optional(),
  browser: z.string().trim().max(120).optional(),
});

export const conditionalAccessConditionSchema = z.object({
  requires: z.object({
    mfa: z.boolean().optional(),
    trustedDevice: z.boolean().optional(),
    network: z.enum(["internal", "any"]).optional(),
    countryAllowList: z.array(z.string()).optional(),
    ipAllowListCidrs: z.array(z.string()).optional(),
    timeOfDayRange: z.tuple([z.number().int().min(0).max(23), z.number().int().min(0).max(23)]).optional(),
    riskScoreMax: z.number().min(0).max(100).optional(),
  }).default({}),
});

export const conditionalAccessPolicySchema = z.object({
  code: z.string().trim().min(2),
  name: z.string().trim().min(1),
  description: z.string().trim().optional(),
  priority: z.coerce.number().int().min(1).max(1000).default(100),
  appliesToRolesJson: z.array(z.string()).nullable().optional(),
  appliesToDepartmentsJson: z.array(z.string()).nullable().optional(),
  appliesToActionsJson: z.array(z.string()).nullable().optional(),
  conditionJson: conditionalAccessConditionSchema,
  effect: z.enum(["ALLOW", "BLOCK", "REQUIRE_STEP_UP", "DENY_AND_ALERT"]).default("ALLOW"),
});
export type ConditionalAccessPolicyInput = z.infer<typeof conditionalAccessPolicySchema>;

const CIDR = /^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$|^([0-9a-fA-F:]+)\/(\d{1,3})$/;
export const trustedNetworkSchema = z.object({
  label: z.string().trim().min(1),
  cidr: z.string().trim().refine((v) => CIDR.test(v), "cidr must be valid IPv4/IPv6 CIDR notation."),
  campusId: z.string().optional(),
  isInternal: z.boolean().default(false),
  notes: z.string().trim().optional(),
});

export const federationPartnerSchema = z.object({
  code: z.string().trim().min(2),
  name: z.string().trim().min(1),
  kind: z.enum(["INTERNAL_CAMPUS", "PARTNER_HEI", "DEPED", "CHED", "PRC", "LGU", "DBM", "OTHER_GOVERNMENT"]),
  institutionName: z.string().trim().min(1),
  campusId: z.string().optional(),
  trustLevel: z.enum(["INTERNAL", "HIGH", "STANDARD", "EXTERNAL", "LOW"]).default("EXTERNAL"),
  verificationUrl: z.string().url().optional(),
  oauthClientId: z.string().trim().optional(),
});
export type FederationPartnerInput = z.infer<typeof federationPartnerSchema>;

export const transferAgreementSchema = z.object({
  partnerId: z.string().min(1),
  programCode: z.string().trim().min(1),
  partnerProgramCode: z.string().trim().min(1),
  creditEquivalencyJson: z.array(z.object({
    ourSubjectCode: z.string().min(1),
    partnerSubjectCode: z.string().min(1),
    ourUnits: z.coerce.number().min(0),
    partnerUnits: z.coerce.number().min(0),
    minGrade: z.string().optional(),
  })).min(1),
  effectiveFrom: z.coerce.date(),
  effectiveUntil: z.coerce.date().optional(),
});
export type TransferAgreementInput = z.infer<typeof transferAgreementSchema>;

export const DATA_CLASSIFICATIONS = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED", "PII", "PHI"] as const;
export const dataDomainSchema = z.object({
  code: z.string().trim().min(2),
  name: z.string().trim().min(1),
  description: z.string().trim().optional(),
  ownerUserId: z.string().min(1),
  classification: z.enum(DATA_CLASSIFICATIONS),
  defaultRetentionYears: z.coerce.number().int().min(0).default(10),
});

export const dataDatasetSchema = z.object({
  domainId: z.string().min(1),
  code: z.string().trim().min(2),
  kind: z.enum(["RAW_TABLE", "MATERIALIZED_VIEW", "OLAP_CUBE", "REPORT", "SNAPSHOT", "EXPORT"]),
  description: z.string().trim().optional(),
  sourceQuerySql: z.string().optional(),
  classification: z.enum(DATA_CLASSIFICATIONS),
  pii: z.boolean().default(false),
  phi: z.boolean().default(false),
  containsMinorData: z.boolean().default(false),
  refreshCadence: z.string().trim().optional(),
  ownerUserId: z.string().min(1),
});

export const olapCubeSchema = z.object({
  code: z.string().trim().min(2),
  name: z.string().trim().min(1),
  description: z.string().trim().optional(),
  factDatasetCode: z.string().min(1),
  dimensionsJson: z.array(z.object({
    name: z.string().min(1), sourceDatasetCode: z.string().optional(), keyField: z.string().min(1), labelField: z.string().optional(), hierarchy: z.string().optional(),
  })).min(1),
  measuresJson: z.array(z.object({
    name: z.string().min(1),
    aggregation: z.enum(["SUM", "COUNT", "AVG", "MIN", "MAX"]),
    field: z.string().min(1),
  })).min(1),
  classification: z.enum(DATA_CLASSIFICATIONS),
  refreshCadence: z.string().trim().default("daily"),
});

export const chedSubmissionSchema = z.object({
  submissionType: z.enum(["HEMIS_ENROLLMENT", "HEMIS_GRADUATES", "HEMIS_PROGRAMS", "HEIDA_FACULTY", "HEIDA_FACILITIES", "COPC_ANNUAL_REPORT", "GRADUATE_TRACER", "CHED_RESEARCH_REPORT", "CHED_EXTENSION_REPORT", "OTHER"]),
  academicYear: z.string().trim().regex(/^\d{4}-\d{4}$/, "academicYear must look like 2026-2027."),
  semester: z.enum(["FIRST", "SECOND", "SUMMER"]).optional(),
  termId: z.string().optional(),
  campusId: z.string().optional(),
}).superRefine((v, ctx) => {
  if ((v.submissionType === "HEMIS_ENROLLMENT" || v.submissionType === "HEMIS_GRADUATES") && !v.termId) {
    ctx.addIssue({ code: "custom", path: ["termId"], message: "termId is required for HEMIS_ENROLLMENT and HEMIS_GRADUATES submissions." });
  }
});
export type ChedSubmissionInput = z.infer<typeof chedSubmissionSchema>;

export const siemConfigurationSchema = z.object({
  code: z.string().trim().min(2),
  name: z.string().trim().min(1),
  protocol: z.enum(["SPLUNK_HEC", "SENTINEL_LOG_ANALYTICS", "ELASTIC_BULK", "SYSLOG_TCP", "SYSLOG_TLS", "WEBHOOK"]),
  endpointUrl: z.string().url(),
  apiKey: z.string().optional(),
  format: z.enum(["CEF", "JSON", "SYSLOG"]).default("JSON"),
  includeCategoriesJson: z.array(z.string()).optional(),
});

export const signaturePolicySchema = z.object({
  documentKind: z.string().trim().min(1),
  requiredSigners: z.coerce.number().int().min(2),
  totalSignerSlots: z.coerce.number().int().min(2),
  eligibleSignerRolesJson: z.array(z.string()).min(1),
  eligibleSignerUserIdsJson: z.array(z.string()).optional(),
  requireDistinctDepartments: z.boolean().default(true),
  requireDistinctCampuses: z.boolean().default(false),
  isActive: z.boolean().default(true),
}).refine((v) => v.requiredSigners <= v.totalSignerSlots, { message: "requiredSigners must be <= totalSignerSlots.", path: ["requiredSigners"] });

export const hardwareDeviceSchema = z.object({
  code: z.string().trim().min(2),
  name: z.string().trim().min(1),
  deviceType: z.enum(["ID_CARD_PRINTER", "BIOMETRIC_SCANNER", "RFID_READER", "BARCODE_SCANNER", "ATTENDANCE_TERMINAL", "KIOSK", "PAYMENT_TERMINAL", "DOCUMENT_SCANNER", "OTHER"]),
  campusId: z.string().min(1),
  departmentId: z.string().optional(),
  manufacturer: z.string().trim().optional(),
  model: z.string().trim().optional(),
  serialNumber: z.string().trim().optional(),
  ipAddress: z.string().trim().optional(),
  firmwareVersion: z.string().trim().optional(),
  apiEndpointUrl: z.string().url().optional(),
  apiKey: z.string().optional(),
});

export const complianceControlSchema = z.object({
  frameworkCode: z.string().trim().min(1),
  controlId: z.string().trim().min(1),
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  category: z.string().trim().min(1),
  implementationStatus: z.enum(["NOT_STARTED", "IN_PROGRESS", "IMPLEMENTED", "VERIFIED", "NOT_APPLICABLE"]).optional(),
  evidenceBlobUrlsJson: z.array(z.string()).optional(),
  ownerUserId: z.string().optional(),
  nextReviewAt: z.coerce.date().optional(),
  notes: z.string().trim().optional(),
});

export const complianceAssessmentSchema = z.object({
  frameworkCode: z.string().trim().min(1),
  assessorName: z.string().trim().min(1),
  overallScore: z.coerce.number().min(0).max(100).optional(),
  findingsJson: z.array(z.unknown()).default([]),
  reportBlobUrl: z.string().optional(),
  nextAssessmentDueAt: z.coerce.date().optional(),
});

export const incidentResponseRecordSchema = z.object({
  category: z.enum(["DATA_BREACH", "UNAUTHORIZED_ACCESS", "DOS_ATTACK", "MALWARE", "INSIDER_THREAT", "PHISHING", "CREDENTIAL_STUFFING", "ACCOUNT_COMPROMISE", "PHYSICAL_SECURITY", "SYSTEM_OUTAGE", "OTHER"]),
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
  description: z.string().trim().min(10),
  affectedSystemsJson: z.array(z.string()).optional(),
  affectedUserCount: z.coerce.number().int().min(0).optional(),
  dataCategoryAffectedJson: z.array(z.string()).optional(),
  reportableToNpc: z.boolean().default(false),
  npcNotifiedAt: z.coerce.date().optional(),
  npcReferenceNumber: z.string().trim().optional(),
}).superRefine((v, ctx) => {
  if (v.reportableToNpc && !v.npcNotifiedAt) {
    ctx.addIssue({ code: "custom", path: ["npcNotifiedAt"], message: "npcNotifiedAt is required when reportableToNpc is true." });
  }
});
