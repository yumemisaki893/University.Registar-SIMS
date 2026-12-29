import * as Sentry from "@sentry/nextjs";

/** Edge-runtime Sentry init (proxy). No-op without a DSN. */
Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 0,
  environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "development",
});
