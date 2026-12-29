import sanitizeHtml from "sanitize-html";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

export function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err && typeof err === "object" && "code" in err && "status" in err && typeof (err as { code: unknown }).code === "string") {
    const e = err as { code: string; status: number; message: string };
    return { ok: false, error: { code: e.code, status: e.status, message: e.message } };
  }
  return { ok: false, error: { code: "ACTION_FAILED", status: 500, message: err instanceof Error ? err.message : "Unexpected error." } };
}

export function coded(code: string, status: number, message: string): Error {
  const e = new Error(message);
  Object.assign(e, { code, status });
  return e;
}

/** Sanitize user-supplied markdown/HTML for knowledge + repository abstracts. */
export function sanitizeRichText(input: string): string {
  return sanitizeHtml(input, {
    allowedTags: ["p", "br", "strong", "em", "ul", "ol", "li", "a", "h1", "h2", "h3", "h4", "blockquote", "code", "pre", "table", "thead", "tbody", "tr", "th", "td"],
    allowedAttributes: { a: ["href", "title"] },
    allowedSchemes: ["http", "https", "mailto"],
  });
}

export const RESEARCH_DIRECTOR_ROLES = ["RESEARCH_DIRECTOR", "ADMIN"] as const;
export const EXTENSION_DIRECTOR_ROLES = ["EXTENSION_DIRECTOR", "ADMIN"] as const;
