import { prisma } from "@/lib/prisma";
import { authenticateScim, logScim, SCIM_GROUP_SCHEMA, SCIM_LIST_SCHEMA } from "@/lib/scim/handler";

export async function GET(req: Request, { params }: { params: Promise<{ basePath: string }> }) {
  const { basePath } = await params;
  const auth = await authenticateScim(req, basePath);
  if (auth.error) return auth.error;
  const config = auth.config!;
  const assignments = await prisma.roleAssignment.findMany({
    where: { status: "ACTIVE" },
    select: { userId: true, role: true },
  });
  const byRole = new Map<string, string[]>();
  for (const a of assignments) {
    if (!byRole.has(a.role)) byRole.set(a.role, []);
    byRole.get(a.role)!.push(a.userId);
  }
  const Resources = [...byRole.entries()].map(([role, members]) => ({
    schemas: [SCIM_GROUP_SCHEMA],
    id: role,
    externalId: role,
    displayName: role,
    members: members.map((m) => ({ value: m })),
  }));
  await logScim(config.id, "group.sync", "groups", "success", { groups: Resources.length });
  return Response.json({ schemas: [SCIM_LIST_SCHEMA], totalResults: Resources.length, startIndex: 1, itemsPerPage: Resources.length, Resources });
}
