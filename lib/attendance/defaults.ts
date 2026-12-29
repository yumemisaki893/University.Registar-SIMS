/** Default minimum attendance by subject category token (PE/NSTP commonly 80%). */
export const ATTENDANCE_DEFAULTS: Record<string, number> = {
  PE: 80,
  NSTP: 80,
  PATHFIT: 80,
  ROTC: 80,
};

/** Resolve effective minimum: explicit subject override wins, else category default (code prefix match). */
export function effectiveMinAttendance(subject: { code: string; minAttendancePercent: number | null }): number | null {
  if (subject.minAttendancePercent !== null) return subject.minAttendancePercent;
  const prefix = subject.code.replace(/[^A-Za-z]/g, "").toUpperCase();
  for (const [token, pct] of Object.entries(ATTENDANCE_DEFAULTS)) {
    if (prefix.startsWith(token)) return pct;
  }
  return null;
}
