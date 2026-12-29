/** Static OpenAPI 3.1 description for the partner API (served at /admin/api-docs). */
export const OPENAPI_SPEC = {
  openapi: "3.1.0",
  info: {
    title: "University Registrar Partner API",
    version: "1.0.0",
    description: "Server-to-server partner integrations (DepEd LRN verification, cross-HEI transfer verification). All endpoints require a Bearer access token (client_credentials or authorization_code) with the listed scope. Rate limiting is per client (X-RateLimit-* headers; 429 + Retry-After on excess).",
  },
  servers: [{ url: "/api/v1" }],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT (HS256, 1h client_credentials / 30m delegated)" },
    },
    schemas: {
      Error: { type: "object", properties: { error: { type: "string" } } },
      LrnVerifyRequest: { type: "object", required: ["lrn"], properties: { lrn: { type: "string", description: "12-digit DepEd LRN" } } },
      LrnVerifyResponse: { type: "object", properties: { valid: { type: "boolean" }, exists: { type: "boolean" } } },
      DocumentInfo: {
        type: "object",
        properties: {
          kind: { type: "string" },
          issuedAt: { type: "string", format: "date-time" },
          revoked: { type: "boolean" },
          signatureValid: { type: "boolean" },
          recipientMasked: { type: "string", nullable: true },
        },
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    "/oauth/token": {
      post: {
        summary: "Issue access token (client_credentials or authorization_code)",
        requestBody: { content: { "application/x-www-form-urlencoded": { schema: { type: "object", properties: { grant_type: { type: "string" }, client_id: { type: "string" }, client_secret: { type: "string" }, code: { type: "string" } } } } } },
        responses: { "200": { description: "Token issued" }, "401": { description: "Invalid client" } },
      },
    },
    "/oauth/authorize": { get: { summary: "User consent screen (session required)", responses: { "302": { description: "Redirect with code" } } } },
    "/oauth/userinfo": { get: { summary: "Minimal user info for delegated tokens", responses: { "200": { description: "User info" } } } },
    "/lrn/verify": {
      post: {
        summary: "Verify a DepEd LRN exists (no personal data returned)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "scope", in: "header", schema: { type: "string" }, description: "Requires lrn:verify scope (enforced server-side)" }],
        requestBody: { content: { "application/json": { schema: { $ref: "#/components/schemas/LrnVerifyRequest" } } } },
        responses: { "200": { description: "Verification result", content: { "application/json": { schema: { $ref: "#/components/schemas/LrnVerifyResponse" } } } }, "429": { description: "Rate limited" } },
      },
    },
    "/transfer/verify": { post: { summary: "Verify a transferred document by verification code (masked payload)", responses: { "200": { description: "Masked verification result" } } } },
    "/documents/{verificationCode}": { get: { summary: "Document info by verification code (document:verify scope)", parameters: [{ name: "verificationCode", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Masked document info" }, "404": { description: "Not found" } } } },
    "/students/{studentId}/enrollment-summary": { get: { summary: "Minimal enrollment summary (student:read:minimal scope)", parameters: [{ name: "studentId", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Minimal summary" } } } },
    "/webhooks/register": { post: { summary: "Register/update the client's document-event webhook URL", responses: { "200": { description: "Registered" } } } },
  },
} as const;
