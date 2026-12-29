"use client";

import * as Sentry from "@sentry/nextjs";

/** Browser Sentry init. No-op without NEXT_PUBLIC_SENTRY_DSN. [MANUAL: create Sentry project] */
Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 0,
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 0,
});
