/**
 * Honors rules (configurable via env, defaults per spec):
 *   Summa Cum Laude  GWA >= HONORS_SUMMA (default 3.8)
 *   Magna Cum Laude  GWA >= HONORS_MAGNA (default 3.6)
 *   Cum Laude        GWA >= HONORS_CUM    (default 3.4)
 * Downgrade rule: any grade <= HONORS_DOWNGRADE_MAX (default "2.5") caps honors at Cum Laude.
 *
 * SCALE NOTE (flagged conflict): thresholds are applied literally to the numeric
 * GWA value as specified (higher = better in this rule set), even though CHED
 * grades run 1.00 (best) to 5.00. Registrars should set HONORS_* env vars to
 * inverted equivalents (e.g. summa 1.45) if awards must follow the CHED scale.
 */
export interface HonorsConfig {
  summa: number;
  magna: number;
  cum: number;
  downgradeAtOrBelow: number;
}

export function honorsConfigFromEnv(env: Record<string, string | undefined> = process.env): HonorsConfig {
  const num = (v: string | undefined, d: number) => {
    const n = v ? Number(v) : NaN;
    return Number.isNaN(n) ? d : n;
  };
  return {
    summa: num(env.HONORS_SUMMA_GWA, 3.8),
    magna: num(env.HONORS_MAGNA_GWA, 3.6),
    cum: num(env.HONORS_CUM_GWA, 3.4),
    downgradeAtOrBelow: num(env.HONORS_DOWNGRADE_MAX_GRADE, 2.5),
  };
}

export function computeHonors(gwa: number, grades: (string | null)[], config: HonorsConfig = honorsConfigFromEnv()): string | null {
  let honors: string | null = null;
  if (gwa >= config.summa) honors = "Summa Cum Laude";
  else if (gwa >= config.magna) honors = "Magna Cum Laude";
  else if (gwa >= config.cum) honors = "Cum Laude";
  if (!honors) return null;
  const hasDowngradingGrade = grades.some((g) => {
    if (!g || !/^\d\.\d{2}$/.test(g.trim())) return false;
    return Number(g) <= config.downgradeAtOrBelow;
  });
  if (hasDowngradingGrade && honors !== "Cum Laude") return "Cum Laude";
  return honors;
}
