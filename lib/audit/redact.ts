/** Fields stripped from audit diff rendering + exports. */
export const REDACTED_FIELDS = ["passwordHash", "password", "publicVerifyToken", "token", "secret"] as const;

export function redactDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactDeep);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = (REDACTED_FIELDS as readonly string[]).includes(k) ? "[redacted]" : redactDeep(v);
    }
    return out;
  }
  return value;
}
