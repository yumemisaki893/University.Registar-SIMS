/** Shared cron guard: CRON_SECRET required; preview deployments blocked by proxy.ts too. */
export function authorizeCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return request.headers.get("authorization") === `Bearer ${secret}`;
}
