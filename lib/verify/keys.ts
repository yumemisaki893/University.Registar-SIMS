export const DOC_VERIFY_KEYS = [
  "valid", "reason", "kind", "recipientMasked", "program", "issuedAt", "institution",
  "firstPageUrl", "revokeReason", "revokedAt", "attemptsRemaining", "retryAfterSeconds",
] as const;

/** Explicit allowlist for public verification payloads (asserted by tests). */
export const PUBLIC_VERIFY_KEYS = [
  "valid", "reason", "studentNameMasked", "program", "status", "photoThumbUrl",
  "issuedAt", "expiresAt", "frontPngUrl", "attemptsRemaining", "retryAfterSeconds",
] as const;
