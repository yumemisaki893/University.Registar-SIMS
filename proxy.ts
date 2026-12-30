import { NextResponse, type NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import type { Role } from "@/generated/prisma/client";

/**
 * Next 16 `proxy` (formerly middleware). Edge-light by design: it only decodes
 * the Auth.js session JWT (`getToken`) — it must NEVER import lib/auth.ts
 * (Prisma/pg cannot run here). Real authorization still happens server-side in
 * layouts/guards; this is the coarse route gate.
 *
 * Phase 5 additions:
 *  - Security headers on every response (CSP below).
 *  - x-request-id threaded to server code via request headers (lib/log.ts).
 *  - Preview guard: /api/cron/* rejected outside production without CRON_SECRET.
 *
 * CSP notes:
 *  - `img-src blob:` — canvas-generated ID previews/snapshots are object URLs.
 *  - `worker-src 'self' blob:` — the PSD worker is bundled by Next but also
 *    instantiated from a blob URL in some bundling paths; both origins required.
 *  - `connect-src` allows Blob storage + Sentry ingest; Three.js environment is
 *    generated locally (Lightformers), no external HDRI fetch needed.
 *  - Permissions-Policy: camera=(self) only so /verify/scan can scan QR codes.
 */
const ROLE_PREFIXES: { prefix: string; roles: Role[] }[] = [
  { prefix: "/admin/terms", roles: ["ADMIN"] },
  { prefix: "/admin/overrides", roles: ["ADMIN"] },
  { prefix: "/admin/subjects", roles: ["ADMIN", "REGISTRAR"] },
  { prefix: "/admin/sections", roles: ["ADMIN", "REGISTRAR"] },
  { prefix: "/admin/rosters", roles: ["ADMIN", "REGISTRAR"] },
  { prefix: "/admin/reports", roles: ["ADMIN", "REGISTRAR"] },
  { prefix: "/admin/grade-submissions", roles: ["ADMIN", "REGISTRAR", "REGISTRAR_DIRECTOR", "DEPARTMENT_REGISTRAR"] },
  { prefix: "/admin/graduations", roles: ["ADMIN", "REGISTRAR", "DEAN", "FINANCE", "LIBRARY"] },
  { prefix: "/admin/curricula", roles: ["ADMIN", "REGISTRAR"] },
  { prefix: "/admin/transfer-credits", roles: ["ADMIN", "REGISTRAR"] },
  { prefix: "/admin/alumni", roles: ["ADMIN", "REGISTRAR"] },
  { prefix: "/admin/documents", roles: ["ADMIN", "REGISTRAR"] },
  { prefix: "/admin/document-requests", roles: ["ADMIN", "REGISTRAR"] },
  { prefix: "/admin/audit", roles: ["ADMIN"] },
  { prefix: "/admin/ids", roles: ["ADMIN", "REGISTRAR"] },
  { prefix: "/admin/templates", roles: ["ADMIN"] },
  { prefix: "/admin/accreditation", roles: ["QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "ADMIN", "REGISTRAR"] },
  { prefix: "/admin/evidence", roles: ["QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "INSTITUTIONAL_RESEARCHER", "ADMIN", "REGISTRAR"] },
  { prefix: "/admin/lms", roles: ["LMS_INTEGRATION_ADMIN", "ADMIN"] },
  { prefix: "/admin/analytics", roles: ["INSTITUTIONAL_RESEARCHER", "ADMIN", "COUNSELOR"] },
  { prefix: "/admin/ched-submissions", roles: ["ADMIN", "REGISTRAR_DIRECTOR", "REGISTRAR"] },
  { prefix: "/admin", roles: ["ADMIN"] },
  { prefix: "/templates", roles: ["ADMIN"] },
  { prefix: "/admissions", roles: ["ADMISSIONS_OFFICER", "ADMISSIONS_EVALUATOR", "ADMIN", "REGISTRAR"] },
  { prefix: "/qa", roles: ["QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "ADMIN", "REGISTRAR"] },
  { prefix: "/library", roles: ["LIBRARIAN", "ADMIN", "REGISTRAR", "STUDENT", "FACULTY"] },
  { prefix: "/health", roles: ["HEALTH_OFFICER", "ADMIN"] },
  { prefix: "/dormitory", roles: ["DORM_MANAGER", "ADMIN", "REGISTRAR"] },
  { prefix: "/career", roles: ["CAREER_COUNSELOR", "ADMIN", "REGISTRAR"] },
  { prefix: "/orgs", roles: ["STUDENT_AFFAIRS_COORDINATOR", "ADMIN", "REGISTRAR", "STUDENT", "FACULTY"] },
  { prefix: "/athletics", roles: ["ATHLETICS_COORDINATOR", "ADMIN", "REGISTRAR"] },
  { prefix: "/ojt", roles: ["OJT_COORDINATOR", "ADMIN", "REGISTRAR"] },
  { prefix: "/grad-studies", roles: ["GRADUATE_STUDIES_DIRECTOR", "THESIS_ADVISOR", "ADMIN", "REGISTRAR"] },
  { prefix: "/credentials", roles: ["ADMIN", "REGISTRAR", "QUALITY_ASSURANCE_OFFICER"] },
  { prefix: "/employer", roles: ["EMPLOYER_PARTNER", "ADMIN", "CAREER_COUNSELOR", "ALUMNI_RELATIONS_OFFICER"] },
  { prefix: "/alumni", roles: ["ALUMNI_RELATIONS_OFFICER", "ADMIN", "REGISTRAR"] },
  { prefix: "/ce", roles: ["CE_ADMINISTRATOR", "PRC_LIAISON", "BOARD_REVIEW_COORDINATOR", "ADMIN"] },
  { prefix: "/my-ce", roles: ["STUDENT", "CE_ADMINISTRATOR", "PRC_LIAISON", "ADMIN"] },
  { prefix: "/ict", roles: ["ICT_ADMIN", "ICT_SENIOR", "ADMIN", "SENIOR_ADMIN"] },
  { prefix: "/irb", roles: ["RESEARCH_DIRECTOR", "IRB_CHAIR", "IRB_MEMBER", "ADMIN", "ICT_SENIOR"] },
  { prefix: "/extension", roles: ["EXTENSION_DIRECTOR", "ADMIN", "DEPARTMENT_HEAD", "ICT_SENIOR", "FACULTY"] },
  { prefix: "/knowledge", roles: ["KNOWLEDGE_MANAGER", "ADMIN", "RESEARCH_DIRECTOR", "EXTENSION_DIRECTOR", "ICT_SENIOR", "FACULTY", "STUDENT"] },
  { prefix: "/repository/items", roles: ["REPOSITORY_LIBRARIAN", "RESEARCH_DIRECTOR", "ADMIN"] },
  { prefix: "/repository/doi", roles: ["REPOSITORY_LIBRARIAN", "RESEARCH_DIRECTOR", "ADMIN"] },
  { prefix: "/account", roles: ["ICT_ADMIN", "ICT_SENIOR", "REGISTRAR_DIRECTOR", "ADMIN", "REGISTRAR", "DEPARTMENT_ADMIN", "DEPARTMENT_HEAD", "DEPARTMENT_REGISTRAR", "FACULTY", "STUDENT", "OBSERVER", "FINANCE", "DEAN", "COUNSELOR"] },
  { prefix: "/signatures", roles: ["ADMIN", "REGISTRAR", "REGISTRAR_DIRECTOR"] },
  { prefix: "/compliance", roles: ["ADMIN", "ICT_ADMIN", "ICT_SENIOR"] },
  { prefix: "/security", roles: ["ADMIN", "ICT_ADMIN", "ICT_SENIOR"] },
  { prefix: "/governance", roles: ["ICT_ADMIN", "ICT_SENIOR", "REGISTRAR_DIRECTOR", "ADMIN", "DEPARTMENT_ADMIN", "DEPARTMENT_HEAD", "DEPARTMENT_REGISTRAR", "FACULTY", "STUDENT", "OBSERVER"] },
  { prefix: "/my-footprint", roles: ["ICT_ADMIN", "ICT_SENIOR", "REGISTRAR_DIRECTOR", "ADMIN", "REGISTRAR", "DEPARTMENT_ADMIN", "DEPARTMENT_HEAD", "DEPARTMENT_REGISTRAR", "FACULTY", "STUDENT", "OBSERVER", "DEAN", "COUNSELOR"] },
  { prefix: "/eteeap/applications", roles: ["CE_ADMINISTRATOR", "ADMIN"] },
  { prefix: "/eteeap/assessments", roles: ["FACULTY", "CE_ADMINISTRATOR", "ADMIN"] },
  { prefix: "/eteeap/decisions", roles: ["CE_ADMINISTRATOR", "ADMIN"] },
  { prefix: "/eteeap/dashboard", roles: ["CE_ADMINISTRATOR", "FACULTY", "ADMIN"] },
  { prefix: "/research", roles: ["INSTITUTIONAL_RESEARCHER", "ADMIN", "REGISTRAR_DIRECTOR", "ICT_SENIOR", "ICT_ADMIN", "DEPARTMENT_HEAD", "DEPARTMENT_ADMIN", "RESEARCH_DIRECTOR", "EXTENSION_DIRECTOR", "IRB_CHAIR", "IRB_MEMBER", "TECHNOLOGY_TRANSFER_OFFICER", "KNOWLEDGE_MANAGER", "REPOSITORY_LIBRARIAN", "FACULTY", "STUDENT"] },
  { prefix: "/executive", roles: ["ADMIN", "INSTITUTIONAL_RESEARCHER", "REGISTRAR_DIRECTOR", "ICT_SENIOR"] },
  { prefix: "/faculty", roles: ["FACULTY", "ADMIN", "REGISTRAR"] },
  { prefix: "/finance", roles: ["FINANCE", "ADMIN", "REGISTRAR"] },
];

const PROTECTED_PREFIXES = ["/dashboard", "/students", "/enrollment", "/enroll", "/templates", "/id-generator", "/ids", "/profile", "/admin", "/403", "/rectifications", "/privacy", "/notifications", "/faculty", "/my-documents", "/my-degree", "/my-alumni", "/alumni", "/clearance", "/finance", "/pay", "/my-finances", "/admissions", "/conduct", "/counselor", "/parent", "/my", "/my-settings", "/my-attendance", "/my-evaluations", "/qa", "/research", "/executive", "/library", "/health", "/dormitory", "/career", "/orgs", "/athletics", "/my-library", "/my-health", "/my-dormitory", "/my-career", "/my-orgs", "/my-athletics", "/ojt", "/grad-studies", "/credentials", "/employer", "/alumni", "/my-ojt", "/my-graduate-studies", "/my-credentials", "/my-alumni", "/ce", "/my-ce", "/eteeap/applications", "/eteeap/assessments", "/eteeap/decisions", "/eteeap/dashboard", "/ict", "/governance", "/my-footprint", "/account", "/signatures", "/compliance", "/security", "/irb", "/extension", "/knowledge", "/repository/items", "/repository/doi", "/my-irb", "/my-ip", "/my-faculty-development", "/my-repository", "/my-extension"];

function isProtected(pathname: string) {
  return PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

const CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  `form-action 'self'${process.env.NODE_ENV !== "production" ? " http://localhost:* http://127.0.0.1:*" : ""}`,
  "object-src 'none'",
  "img-src 'self' data: blob: https://*.public.blob.vercel-storage.com",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "worker-src 'self' blob:",
  "connect-src 'self' https://*.public.blob.vercel-storage.com https://*.ingest.sentry.io https://*.ingest.us.sentry.io",
].join("; ");

function withSecurityHeaders(res: NextResponse, requestId: string): NextResponse {
  res.headers.set("Content-Security-Policy", CSP);
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set("Permissions-Policy", "camera=(self), microphone=(), geolocation=()");
  res.headers.set("x-request-id", requestId);
  return res;
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();

  // Preview-environment cron guard: no CRON_SECRET outside production → 403.
  if (pathname.startsWith("/api/cron/")) {
    const vercelEnv = process.env.VERCEL_ENV;
    if (vercelEnv && vercelEnv !== "production" && !process.env.CRON_SECRET) {
      return withSecurityHeaders(NextResponse.json({ error: "Cron disabled outside production" }, { status: 403 }), requestId);
    }
    return withSecurityHeaders(NextResponse.next(), requestId);
  }

  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET });
  const role = (token?.role as Role | undefined) ?? undefined;

  const pass = () => {
    const requestHeaders = new Headers(req.headers);
    requestHeaders.set("x-request-id", requestId);
    return withSecurityHeaders(NextResponse.next({ request: { headers: requestHeaders } }), requestId);
  };

  if (pathname === "/") {
    return withSecurityHeaders(NextResponse.redirect(new URL(token ? "/dashboard" : "/login", req.url)), requestId);
  }

  if (!isProtected(pathname)) return pass();

  if (!token) {
    const url = new URL("/login", req.url);
    url.searchParams.set("callbackUrl", pathname);
    return withSecurityHeaders(NextResponse.redirect(url), requestId);
  }

  const gate = ROLE_PREFIXES.find((g) => pathname === g.prefix || pathname.startsWith(`${g.prefix}/`));
  if (gate && (!role || !gate.roles.includes(role))) {
    return withSecurityHeaders(NextResponse.redirect(new URL("/403", req.url)), requestId);
  }

  return pass();
}

export const config = {
  matcher: [
    "/",
    "/dashboard/:path*", "/students/:path*", "/enrollment/:path*", "/enroll/:path*",
    "/templates/:path*", "/id-generator/:path*", "/ids/:path*", "/profile/:path*",
    "/admin/:path*", "/403/:path*", "/rectifications/:path*", "/privacy/:path*", "/notifications/:path*", "/faculty/:path*", "/my-documents/:path*", "/verify-doc/:path*", "/my-degree/:path*", "/my-alumni/:path*", "/alumni/:path*", "/clearance/:path*", "/finance/:path*", "/pay/:path*", "/my-finances/:path*",
    "/verify/:path*", "/login/:path*", "/api/cron/:path*",
    "/((?!_next/static|_next/image|favicon.ico|api/health).*)",
  ],
};
