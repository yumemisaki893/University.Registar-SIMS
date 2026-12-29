import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";
import { authenticateScim, logScim, roleFromScim, scimError, SCIM_LIST_SCHEMA, toScimUser } from "@/lib/scim/handler";
import { scimUserPayloadSchema } from "@/lib/enterprise/schemas";

export async function POST(req: Request, { params }: { params: Promise<{ basePath: string }> }) {
  const { basePath } = await params;
  const auth = await authenticateScim(req, basePath);
  if (auth.error) return auth.error;
  const config = auth.config!;
  const body = await req.json().catch(() => null);
  const parsed = scimUserPayloadSchema.safeParse(body);
  if (!parsed.success) {
    await logScim(config.id, "user.create", "", "error", { message: "Invalid SCIM payload." });
    return scimError(400, "Invalid SCIM User payload.");
  }
  const p = parsed.data as unknown as Record<string, unknown>;
  const emails = (p.emails as Array<{ value: string }> | undefined) ?? [];
  const email = (emails[0]?.value ?? String(p.userName ?? "")).toLowerCase();
  const nameObj = (p.name as { givenName?: string; familyName?: string; formatted?: string } | undefined) ?? {};
  const fullName = nameObj.formatted ?? [nameObj.givenName, nameObj.familyName].filter(Boolean).join(" ") ?? email;
  if (!email.includes("@")) {
    await logScim(config.id, "user.create", "", "error", { message: "Missing email/userName." });
    return scimError(400, "SCIM User requires an email address.");
  }
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } }).catch(() => null);
  if (existing) {
    await logScim(config.id, "user.create", existing.id, "conflict", { message: "Email already exists." });
    return scimError(409, "User with this email already exists.");
  }
  const role = roleFromScim(p, config.attributeMappingJson);
  const created = await prisma.user.create({
    data: { email, name: fullName, role: role as never, isActive: p.active !== false },
    select: { id: true, email: true, name: true, role: true, isActive: true, createdAt: true, updatedAt: true },
  });
  await prisma.roleAssignment.create({
    data: { userId: created.id, role, reason: `SCIM provisioning via ${config.providerName}`, status: "ACTIVE", assignedById: created.id },
  }).catch(() => undefined);
  await writeAudit({ actorId: created.id, action: "identity.provisioned", entityType: "User", entityId: created.id, contextJson: { configId: config.id, providerName: config.providerName, actorKind: "SYSTEM" } }).catch(() => undefined);
  await logScim(config.id, "user.create", created.id, "success", { email, role });
  return Response.json(toScimUser(created), { status: 201 });
}

export async function GET(req: Request, { params }: { params: Promise<{ basePath: string }> }) {
  const { basePath } = await params;
  const auth = await authenticateScim(req, basePath);
  if (auth.error) return auth.error;
  const config = auth.config!;
  const url = new URL(req.url);
  const startIndex = Math.max(1, Number(url.searchParams.get("startIndex") ?? 1) || 1);
  const count = Math.min(200, Math.max(1, Number(url.searchParams.get("count") ?? 100) || 100));
  const filter = url.searchParams.get("filter") ?? "";
  const emailMatch = /userName\s+eq\s+"([^"]+)"/i.exec(filter)?.[1];
  const users = await prisma.user.findMany({
    where: emailMatch ? { email: emailMatch.toLowerCase() } : {},
    orderBy: { createdAt: "asc" },
    skip: startIndex - 1,
    take: count,
    select: { id: true, email: true, name: true, role: true, isActive: true, createdAt: true, updatedAt: true },
  });
  const totalResults = await prisma.user.count({ where: emailMatch ? { email: emailMatch.toLowerCase() } : {} });
  await logScim(config.id, "user.list", "list", "success", { startIndex, count });
  return Response.json({
    schemas: [SCIM_LIST_SCHEMA],
    totalResults,
    startIndex,
    itemsPerPage: users.length,
    Resources: users.map(toScimUser),
  });
}
