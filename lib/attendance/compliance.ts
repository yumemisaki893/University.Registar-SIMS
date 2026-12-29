/**
 * Pure attendance compliance: given a student's records (statuses), compute
 * present/late/excused/absent counts and percentage. PRESENT+LATE+EXCUSED count
 * as attended for compliance percentage denominators recorded sessions.
 */
export type AttendanceCounts = {
  total: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  incomplete: number;
  percent: number | null;
};

export function summarizeAttendance(statuses: string[]): AttendanceCounts {
  const counts: AttendanceCounts = { total: statuses.length, present: 0, absent: 0, late: 0, excused: 0, incomplete: 0, percent: null };
  for (const s of statuses) {
    if (s === "PRESENT") counts.present += 1;
    else if (s === "ABSENT") counts.absent += 1;
    else if (s === "LATE") counts.late += 1;
    else if (s === "EXCUSED") counts.excused += 1;
    else counts.incomplete += 1;
  }
  if (counts.total > 0) {
    counts.percent = Number((((counts.present + counts.late + counts.excused) / counts.total) * 100).toFixed(1));
  }
  return counts;
}

export function isBelowMinimum(counts: AttendanceCounts, minimumPercent: number | null): boolean {
  if (minimumPercent === null || counts.percent === null) return false;
  return counts.percent < minimumPercent;
}
