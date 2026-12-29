/** CHED HEMIS/HEIDA submission configuration from env (spec §7).
 *  No endpoint is ever fabricated: unconfigured submission types fall back to
 *  MANUAL_OVERRIDE packaging. CHED_SANDBOX_MODE simulates acceptance locally. */
export function chedConfig() {
  return {
    hemisEndpoint: process.env.CHED_HEMIS_ENDPOINT ?? null,
    hemisClientId: process.env.CHED_HEMIS_CLIENT_ID ?? null,
    hemisClientSecret: process.env.CHED_HEMIS_CLIENT_SECRET ?? null,
    heidaEndpoint: process.env.CHED_HEIDA_ENDPOINT ?? null,
    heidaClientId: process.env.CHED_HEIDA_CLIENT_ID ?? null,
    heidaClientSecret: process.env.CHED_HEIDA_CLIENT_SECRET ?? null,
    sandbox: process.env.CHED_SANDBOX_MODE === "true",
  };
}

export function endpointForType(submissionType: string): { url: string | null; clientId: string | null; secret: string | null } {
  const cfg = chedConfig();
  if (submissionType.startsWith("HEIDA")) return { url: cfg.heidaEndpoint, clientId: cfg.heidaClientId, secret: cfg.heidaClientSecret };
  return { url: cfg.hemisEndpoint, clientId: cfg.hemisClientId, secret: cfg.hemisClientSecret };
}
