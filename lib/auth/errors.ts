export class UnauthorizedError extends Error {
  readonly code = "UNAUTHORIZED" as const;
  readonly status = 401 as const;
  constructor(message = "You must be signed in to perform this action.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  readonly code = "FORBIDDEN" as const;
  readonly status = 403 as const;
  constructor(message = "Your role is not permitted to perform this action.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

/** Phase 7: raised when an active BLOCKING hold gates the requested resource. */
export class HeldError extends Error {
  readonly code = "HELD" as const;
  readonly status = 409 as const;
  constructor(
    message: string,
    readonly holdType?: string,
    readonly reason?: string,
  ) {
    super(message);
    this.name = "HeldError";
  }
}

export type ActionError = {
  ok: false;
  error: { code: string; status: number; message: string };
};

/**
 * Maps any thrown error to a consistent client-safe response shape. Never leaks stacks.
 * 5xx errors are additionally reported to Sentry (when a DSN is configured) with
 * tags; the client only ever sees {code,status,message}.
 */
export function toActionError(err: unknown): ActionError {
  if (err instanceof UnauthorizedError || err instanceof ForbiddenError || err instanceof HeldError) {
    return { ok: false, error: { code: err.code, status: err.status, message: err.message } };
  }
  if (err instanceof Error) {
    void captureToSentry(err);
    return { ok: false, error: { code: "ACTION_FAILED", status: 500, message: err.message } };
  }
  return { ok: false, error: { code: "ACTION_FAILED", status: 500, message: "Unexpected error." } };
}

async function captureToSentry(err: Error): Promise<void> {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
  try {
    const Sentry = await import("@sentry/nextjs");
    Sentry.captureException(err, {
      tags: { role: "unknown", source: "server-action" },
      extra: { code: "ACTION_FAILED" },
    });
  } catch {
    /* Sentry unavailable — never break the action error path */
  }
}

export function actionOk<T>(value: T): { ok: true; value: T } {
  return { ok: true, value };
}
