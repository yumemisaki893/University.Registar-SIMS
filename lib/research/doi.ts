"use server";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { ForbiddenError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { fail, type ActionResult } from "@/lib/research/shared";
import { notify } from "@/lib/notifications/send";
import { revalidateTag } from "next/cache";

function assertLibrarian(actor: { role: string }) {
  if (!["REPOSITORY_LIBRARIAN", "ADMIN"].includes(actor.role)) throw new ForbiddenError("REPOSITORY_LIBRARIAN or ADMIN required.");
}

export async function getDoiMetadata(itemId: string): Promise<ActionResult<Record<string, unknown>>> {
  try {
    const actor = await requireUser();
    assertLibrarian(actor);
    const item = await prisma.repositoryItem.findUniqueOrThrow({ where: { id: itemId } });
    const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
    const authors = (item.authorsJson as Array<{ name: string; orcid?: string }>) ?? [];
    const payload = {
      data: {
        type: "dois",
        attributes: {
          titles: [{ title: item.title }],
          creators: authors.map((a) => ({
            name: a.name,
            ...(a.orcid ? { nameIdentifiers: [{ nameIdentifier: `https://orcid.org/${a.orcid}`, nameIdentifierScheme: "ORCID" }] } : {}),
          })),
          publisher: item.publisher ?? process.env.INSTITUTION_NAME ?? "University Registrar",
          publicationYear: item.publicationDate.getFullYear(),
          types: { resourceTypeGeneral: item.resourceType ?? "Text", resourceType: item.itemType },
          subjects: ((item.keywordsJson as string[] | null) ?? []).map((s) => ({ subject: s })),
          url: `${base}/repository/${item.id}`,
          ...(item.doi ? { doi: item.doi } : {}),
        },
      },
    };
    return { ok: true, data: payload as unknown as Record<string, unknown> };
  } catch (err) { return fail(err); }
}

/**
 * Mint a DOI. DataCite REST when DATACITE_* env configured; DOI_SANDBOX_MODE
 * returns a clearly-fake sandbox DOI; otherwise doiStatus records FAILED —
 * never fabricate a resolvable DOI without a provider.
 */
export async function requestDoi(itemId: string): Promise<ActionResult<{ id: string; doi: string | null; doiStatus: string }>> {
  try {
    const actor = await requireUser();
    assertLibrarian(actor);
    const item = await prisma.repositoryItem.findUniqueOrThrow({ where: { id: itemId } });
    if (item.doiStatus === "MINTED" && item.doi) {
      return { ok: true, data: { id: itemId, doi: item.doi, doiStatus: "MINTED" } };
    }
    const meta = await getDoiMetadata(itemId);
    if (!meta.ok) throw new Error("Could not build DOI metadata.");
    const username = process.env.DATACITE_USERNAME;
    const password = process.env.DATACITE_PASSWORD;
    const apiUrl = (process.env.DATACITE_API_URL ?? "https://api.datacite.org").replace(/\/$/, "");
    let doi: string | null = null;
    let provider = "DATACITE";
    let failure: string | null = null;
    if (process.env.DOI_SANDBOX_MODE === "true") {
      doi = `10.00000/ua.repository.sandbox.${item.id.slice(-6)}`;
      provider = "DATACITE-SANDBOX";
    } else if (username && password) {
      const auth = Buffer.from(`${username}:${password}`).toString("base64");
      const res = await fetch(`${apiUrl}/dois`, {
        method: "POST",
        headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
        body: JSON.stringify(meta.data),
        signal: AbortSignal.timeout(20000),
      }).catch(() => null);
      if (res?.ok) {
        const j = (await res.json().catch(() => ({}))) as { data?: { attributes?: { doi?: string } } };
        doi = j.data?.attributes?.doi ?? null;
        if (!doi) failure = "DataCite response missing doi.";
      } else {
        failure = `DataCite HTTP ${res?.status ?? "unreachable"}`;
      }
    } else {
      failure = "DataCite credentials not configured (DATACITE_USERNAME/DATACITE_PASSWORD). Set DOI_SANDBOX_MODE=true for local testing, or configure DataCite/Crossref membership.";
    }
    const row = await withAudit(
      { action: "repository.doi.request", entityType: "RepositoryItem", roles: ["REPOSITORY_LIBRARIAN", "ADMIN"] },
      async (tx) => {
        const updated = await tx.repositoryItem.update({
          where: { id: itemId },
          data: {
            doi: doi ?? item.doi,
            doiStatus: doi ? "MINTED" : "FAILED",
            doiMintedAt: doi ? new Date() : null,
            doiProvider: provider,
            reviewerNotes: failure ? `DOI mint failed: ${failure} — ${item.reviewerNotes ?? ""}`.trim() : item.reviewerNotes,
          },
          select: { id: true, doi: true, doiStatus: true },
        });
        return { entityId: itemId, value: { id: updated.id, doi: updated.doi, doiStatus: updated.doiStatus } };
      },
    );
    if (doi) {
      const submitter = item.submittedById;
      await notify({ recipientId: submitter, type: "research.repository.doi.minted", title: "DOI minted", body: `Your repository item received DOI ${doi}.`, linkUrl: `/repository/items/${itemId}` }).catch(() => undefined);
    }
    revalidateTag("repository-stats", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}
