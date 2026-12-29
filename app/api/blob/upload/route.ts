import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * Vercel Blob client-upload token endpoint.
 * Security: the session is re-validated, the client payload (kind/template/student)
 * is checked against the actor (Student = self only), and the generated pathname
 * is CONSTRAINED to ids/{actorId}/{templateId}/{studentId}/… — finalizeGeneratedId
 * re-verifies the same prefix before writing the GeneratedId row.
 * Requires BLOB_READ_WRITE_TOKEN in the environment (manual Vercel setup).
 */
export async function POST(request: Request) {
  const body = (await request.json()) as HandleUploadBody;
  try {
    const json = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const session = await auth();
        if (!session?.user?.id) throw new Error("UNAUTHENTICATED");
        const payload = JSON.parse(clientPayload ?? "{}") as {
          kind?: string;
          templateId?: string;
          studentId?: string;
        };
        if (!payload.templateId || !payload.studentId || !payload.kind) {
          throw new Error("Missing upload payload (kind/templateId/studentId).");
        }
        if (session.user.role === "STUDENT") {
          const me = await prisma.user.findUnique({
            where: { id: session.user.id },
            select: { linkedStudentId: true },
          });
          if (!me?.linkedStudentId || me.linkedStudentId !== payload.studentId) {
            throw new Error("FORBIDDEN: students may upload only for themselves.");
          }
        } else if (session.user.role !== "ADMIN" && session.user.role !== "REGISTRAR" && session.user.role !== "FACULTY") {
          throw new Error("FORBIDDEN");
        }
        // Phase 6: document pages use documents/{actorId}/{studentId}/{kind}/… prefix.
        const prefix = payload.kind.startsWith("document")
          ? `documents/${session.user.id}/${payload.studentId}/`
          : `ids/${session.user.id}/${payload.templateId}/${payload.studentId}/`;
        if (!pathname.startsWith(prefix) || !pathname.toLowerCase().endsWith(".png")) {
          throw new Error(`FORBIDDEN: pathname must start with ${prefix} and end with .png`);
        }
        return {
          allowedContentTypes: ["image/png"],
          maximumSizeInBytes: 10 * 1024 * 1024,
          addRandomSuffix: false,
          tokenPayload: JSON.stringify({ actorId: session.user.id, ...payload }),
        };
      },
      onUploadCompleted: async () => {
        // Row creation happens in finalizeGeneratedId (two-step flow); nothing to do here.
      },
    });
    return NextResponse.json(json);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Upload token failed (is BLOB_READ_WRITE_TOKEN set?)." },
      { status: 400 },
    );
  }
}
