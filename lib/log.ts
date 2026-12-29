/**
 * Structured JSON logger → stdout (Vercel log drains ingest JSON lines).
 * Emits { level, msg, ts, requestId?, userId?, action?, ...meta }.
 * requestId is set by proxy.ts (x-request-id header) — pass it via meta where
 * available (cron routes, verify); Server Actions log through toActionError/Sentry.
 */
export type LogMeta = {
  requestId?: string;
  userId?: string | null;
  action?: string;
  [key: string]: unknown;
};

function emit(level: "info" | "warn" | "error", msg: string, meta: LogMeta = {}) {
  const entry = {
    level,
    msg,
    ts: new Date().toISOString(),
    ...meta,
  };
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const logger = {
  info: (msg: string, meta?: LogMeta) => emit("info", msg, meta),
  warn: (msg: string, meta?: LogMeta) => emit("warn", msg, meta),
  error: (msg: string, meta?: LogMeta) => emit("error", msg, meta),
};
