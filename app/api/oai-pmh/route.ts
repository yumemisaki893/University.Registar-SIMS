import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";
import { checkRateLimit } from "@/lib/rate-limit";

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function dcRecord(item: {
  id: string; oaiIdentifier: string | null; title: string; abstract: string | null; keywordsJson: unknown;
  authorsJson: unknown; publisher: string | null; publicationDate: Date; doi: string | null; language: string;
  itemType: string; publishedAt: Date | null; fileBlobUrl: string;
}): string {
  const keywords = (item.keywordsJson as string[] | null) ?? [];
  const authors = (item.authorsJson as Array<{ name: string }>) ?? [];
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const id = esc(item.oaiIdentifier ?? `oai:repository:${item.id}`);
  const lines = [
    `<dc:title>${esc(item.title)}</dc:title>`,
    ...(item.abstract ? [`<dc:description>${esc(item.abstract)}</dc:description>`] : []),
    ...authors.map((a) => `<dc:creator>${esc(a.name)}</dc:creator>`),
    ...keywords.map((k) => `<dc:subject>${esc(k)}</dc:subject>`),
    `<dc:publisher>${esc(item.publisher ?? process.env.INSTITUTION_NAME ?? "University Registrar")}</dc:publisher>`,
    `<dc:date>${item.publicationDate.toISOString().slice(0, 10)}</dc:date>`,
    `<dc:type>${esc(item.itemType)}</dc:type>`,
    `<dc:format>application/pdf</dc:format>`,
    `<dc:identifier>${esc(item.doi ? `https://doi.org/${item.doi}` : `${base}/repository/${item.id}`)}</dc:identifier>`,
    `<dc:language>${esc(item.language)}</dc:language>`,
    `<dc:relation>${esc(item.id)}</dc:relation>`,
    `<dc:rights>Open Access (see item license)</dc:rights>`,
  ];
  return `<record><header><identifier>${id}</identifier><datestamp>${(item.publishedAt ?? item.publicationDate).toISOString().slice(0, 10)}</datestamp></header><metadata><oai_dc:dc xmlns:oai_dc="http://www.openarchives.org/OAI/2.0/oai_dc/" xmlns:dc="http://purl.org/dc/elements/1.1/">${lines.join("")}</oai_dc:dc></metadata></record>`;
}

function envelope(body: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><OAI-PMH xmlns="http://www.openarchives.org/OAI/2.0/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.openarchives.org/OAI/2.0/ http://www.openarchives.org/OAI/2.0/OAI-PMH.xsd"><responseDate>${new Date().toISOString()}</responseDate><request>${esc(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000")}/api/oai-pmh</request>${body}</OAI-PMH>`;
}

function errorEnvelope(code: string, message: string): string {
  return envelope(`<error code="${code}">${esc(message)}</error>`);
}

/** OAI-PMH 2.0 endpoint (public by design, rate-limited). */
export async function GET(request: Request) {
  const rate = await checkRateLimit("oai-pmh", "public").catch(() => ({ ok: true, remaining: 999, retryAfterSeconds: 0, limit: 999, windowMs: 60000, backend: "memory" as const }));
  if (!rate.ok) {
    return new Response(errorEnvelope("tooManyRequests", "Rate limit exceeded. Retry later."), {
      status: 429,
      headers: { "Content-Type": "text/xml; charset=utf-8", "Retry-After": String(rate.retryAfterSeconds) },
    });
  }
  const url = new URL(request.url);
  const verb = url.searchParams.get("verb") ?? "";
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const xmlHeaders = { "Content-Type": "text/xml; charset=utf-8" };
  const nowEmbargo = new Date();
  const publishedWhere = {
    status: "PUBLISHED" as const,
    OR: [{ embargoUntil: null }, { embargoUntil: { lt: nowEmbargo } }],
  };

  if (verb === "Identify") {
    return new Response(envelope(`<Identify><repositoryName>${esc(process.env.INSTITUTION_NAME ?? "University Registrar")} Institutional Repository</repositoryName><baseURL>${esc(base)}/api/oai-pmh</baseURL><protocolVersion>2.0</protocolVersion><adminEmail>repository@${esc((() => { try { return new URL(base).hostname; } catch { return "ua.edu.ph"; } })())}</adminEmail><earliestDatestamp>2020-01-01</earliestDatestamp><deletedRecord>no</deletedRecord><granularity>YYYY-MM-DD</granularity></Identify>`), { headers: xmlHeaders });
  }
  if (verb === "ListMetadataFormats") {
    const fm = (prefix: string, schema: string, ns: string) => `<metadataFormat><metadataPrefix>${prefix}</metadataPrefix><schema>${schema}</schema><metadataNamespace>${ns}</metadataNamespace></metadataFormat>`;
    return new Response(envelope(`<ListMetadataFormats>${fm("oai_dc", "http://www.openarchives.org/OAI/2.0/oai_dc.xsd", "http://purl.org/dc/elements/1.1/")}</ListMetadataFormats>`), { headers: xmlHeaders });
  }
  if (verb === "ListSets") {
    return new Response(envelope(`<ListSets></ListSets>`), { headers: xmlHeaders });
  }
  if (verb === "ListIdentifiers" || verb === "ListRecords") {
    const metadataPrefix = url.searchParams.get("metadataPrefix") ?? "";
    if (metadataPrefix && metadataPrefix !== "oai_dc") {
      return new Response(errorEnvelope("cannotDisseminateFormat", "Only oai_dc is supported."), { headers: xmlHeaders });
    }
    const items = await prisma.repositoryItem.findMany({
      where: publishedWhere,
      orderBy: { publishedAt: "desc" },
      take: 500,
      select: { id: true, oaiIdentifier: true, title: true, abstract: true, keywordsJson: true, authorsJson: true, publisher: true, publicationDate: true, doi: true, language: true, itemType: true, publishedAt: true, fileBlobUrl: true },
    }).catch(() => []);
    if (verb === "ListRecords") {
      // Aggregate audit only (avoid per-item log spam), actorId public marker via metadata.
      await writeAudit({
        actorId: null, action: "repository.oai.listrecords", entityType: "RepositoryItem", entityId: null,
        after: { count: items.length, actorKind: "public" },
      }).then(() => undefined).catch(() => undefined);
      if (!items.length) return new Response(errorEnvelope("noRecordsMatch", "No published records."), { headers: xmlHeaders });
      return new Response(envelope(`<ListRecords>${items.map(dcRecord).join("")}</ListRecords>`), { headers: xmlHeaders });
    }
    const ids = items.map((i) => `<header><identifier>${esc(i.oaiIdentifier ?? `oai:repository:${i.id}`)}</identifier><datestamp>${(i.publishedAt ?? i.publicationDate).toISOString().slice(0, 10)}</datestamp></header>`).join("");
    return new Response(envelope(`<ListIdentifiers>${ids || ""}</ListIdentifiers>`), { headers: xmlHeaders });
  }
  if (verb === "GetRecord") {
    const identifier = url.searchParams.get("identifier") ?? "";
    const metadataPrefix = url.searchParams.get("metadataPrefix") ?? "oai_dc";
    if (metadataPrefix !== "oai_dc") return new Response(errorEnvelope("cannotDisseminateFormat", "Only oai_dc is supported."), { headers: xmlHeaders });
    const item = identifier
      ? await prisma.repositoryItem.findFirst({
          where: { ...publishedWhere, OR: [{ oaiIdentifier: identifier }, { id: identifier }] },
          select: { id: true, oaiIdentifier: true, title: true, abstract: true, keywordsJson: true, authorsJson: true, publisher: true, publicationDate: true, doi: true, language: true, itemType: true, publishedAt: true, fileBlobUrl: true },
        }).catch(() => null)
      : null;
    if (!item) return new Response(errorEnvelope("idDoesNotExist", "No matching record."), { headers: xmlHeaders });
    return new Response(envelope(`<GetRecord>${dcRecord(item)}</GetRecord>`), { headers: xmlHeaders });
  }
  return new Response(errorEnvelope("badVerb", "Verb is required and must be one of Identify, ListMetadataFormats, ListSets, ListIdentifiers, ListRecords, GetRecord."), { headers: xmlHeaders });
}
