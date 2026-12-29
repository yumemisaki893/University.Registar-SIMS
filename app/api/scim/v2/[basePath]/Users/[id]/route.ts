import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";
import { authenticateScim, disableScimUser, logScim, scimError, toScimUser } from "@/lib/scim/handler";

async function loadUser(id: string) {
  return prisma.user.findUnique({
    where: { id },
    select: { id: true, email: true, name: true, role: true, isActive: true, createdAt: true, updatedAt: true },
  }).catch(() => null);
}

export async function GET(req: Request, { params }: { params: Promise<{ basePath: string; id: string }> }) {
  const { basePath, id } = await params;
  const auth = await authenticateScim(req, basePath);
  if (auth.error) return auth.error;
  const user = await loadUser(id);
  if (!user) return scimError(404, "User not found.");
  return Response.json(toScimUser(user));
}

export async function PATCH(req: Request, { params }: { params: Promise<{ basePath: string; id: string }> }) {
  const { basePath, id } = await params;
  const auth = await authenticateScim(req, basePath);
  if (auth.error) return auth.error;
  const config = auth.config!;
  const user = await loadUser(id);
  if (!user) return scimError(404, "User not found.");
  const body = await req.json().catch(() => null) as { Operations?: Array<{ op: string; path?: string; value: unknown }> } | null;
  const ops = body?.Operations ?? [];
  let disable = false;
  const data: { name?: string; isActive?: boolean } = {};
  for (const op of ops) {
    const path = (op.path ?? "").toLowerCase();
    if (path === "active" && op.value === false) disable = true;
    if (path === "active" && op.value === true) data.isActive = true;
    if (path.startsWith("name")) {
      const given = path.includes("givenname") ? String(op.value ?? "") : "";
      const family = path.includes("familyname") ? String(op.value ?? "") : "";
      if (given || family) data.name = [given || resultName(user).given, family || resultName(user).family].filter(Boolean).join(" ");
    }
    if (path === "displayname" && typeof op.value === "string") data.name = op.value;
  }
  if (disable) {
    await disableScimUser(id);
    await writeAudit({ actorId: id, action: "identity.scim.user.disable", entityType: "User", entityId: id, contextJson: { configId: config.id } }).catch(() => undefined);
    await logScim(config.id, "user.disable", id, "success");
    const after = await loadUser(id);
    return Response.json(after ? toScimUser(after) : {});
  }
  if (Object.keys(data).length) {
    await prisma.user.update({ where: { id }, data });
  }
  await writeAudit({ actorId: id, action: "identity.scim.user.update", entityType: "User", entityId: id, contextJson: { configId: config.id } }).catch(() => undefined);
  await logScim(config.id, "user.update", id, "success");
  const after = await loadUser(id);
  return Response.json(after ? toScimUser(after) : {});
}

function resultName(u: { name: string | null }): { given: string; family: string } {
  const parts = (u.name ?? "").split(" ");
  return { given: parts[0] ?? "", family: parts.slice(1).join(" ") };
}

export async function PUT(req: Request, { params }: { params: Promise<{ basePath: string; id: string }> }) {
  const { basePath, id } = await params;
  const auth = await authenticateScim(req, basePath);
  if (auth.error) return auth.error;
  const config = auth.config!;
  const user = await loadUser(id);
  if (!user) return scimError(404, "User not found.");
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const nameObj = (body.name as { formatted?: string; givenName?: string; familyName?: string } | undefined) ?? {};
  const fullName = nameObj.formatted ?? [nameObj.givenName, nameObj.familyName].filter(Boolean).join(" ") ?? user.name ?? user.email;
  await prisma.user.update({ where: { id }, data: { name: fullName, isActive: body.active !== false } });
  await writeAudit({ actorId: id, action: "identity.scim.user.update", entityType: "User", entityId: id, contextJson: { configId: config.id, via: "PUT" } }).catch(() => undefined);
  await logScim(config.id, "user.update", id, "success");
  const after = await loadUser(id);
  return Response.json(after ? toScimUser(after) : {});
}

export async function DELETE(req: Request, { params }: { params: Promise<{ basePath: string; id: string }> }) {
  const { basePath, id } = await params;
  const auth = await authenticateScim(req, basePath);
  if (auth.error) return auth.error;
  const config = auth.config!;
  const user = await loadUser(id);
  if (!user) return scimError(404, "User not found.");
  await disableScimUser(id);
  await writeAudit({ actorId: id, action: "identity.scim.user.disable", entityType: "User", entityId: id, contextJson: { configId: config.id, via: "DELETE" } }).catch(() => undefined);
  await logScim(config.id, "user.disable", id, "success");
  return new Response(null, { status: 204 });
}

