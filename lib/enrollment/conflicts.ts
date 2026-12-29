/**
 * Pure conflict-detection engine (no DB, no server-only imports — safe in client bundles).
 * Schedules are normalized to minute-of-week ranges: MON=0 .. SUN=6, 1440 min/day.
 */

export type ScheduleSlotLike = { day: string; start: string; end: string };

export type ConflictIssue =
  | { kind: "SCHEDULE_CONFLICT"; subjectCode: string; day: string; start: string; end: string; withSubjectCode: string }
  | { kind: "UNIT_OVERLOAD"; candidateUnits: number; existingUnits: number; maxUnits: number }
  | { kind: "DUPLICATE_SUBJECT"; subjectCode: string; subjectId: string }
  | { kind: "PREREQUISITE_UNMET"; subjectCode: string; missingPrereqCode: string; minGrade?: string | null; isCorequisite: boolean }
  | { kind: "UNIT_UNDERLOAD"; totalUnits: number; minUnits: number };

export type ConflictResult = { ok: boolean; issues: ConflictIssue[] };

const DAY_INDEX: Record<string, number> = { MON: 0, TUE: 1, WED: 2, THU: 3, FRI: 4, SAT: 5, SUN: 6 };

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function toWeekRange(slot: ScheduleSlotLike): { start: number; end: number } {
  const day = DAY_INDEX[slot.day] ?? 0;
  return { start: day * 1440 + toMinutes(slot.start), end: day * 1440 + toMinutes(slot.end) };
}

export type SchedulableSection = {
  subjectId: string;
  subjectCode: string;
  schedule: ScheduleSlotLike[];
};

/** Overlapping pairs between candidate sections and existing sections (and within candidates). */
export function detectScheduleConflict(
  candidates: SchedulableSection[],
  existing: SchedulableSection[],
): ConflictResult {
  const issues: ConflictIssue[] = [];
  const all = [
    ...candidates.map((s) => ({ ...s, tag: "candidate" as const })),
    ...existing.map((s) => ({ ...s, tag: "existing" as const })),
  ];
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i]!;
      const b = all[j]!;
      // Only report pairs involving at least one candidate.
      if (a.tag === "existing" && b.tag === "existing") continue;
      for (const sa of a.schedule) {
        const ra = toWeekRange(sa);
        for (const sb of b.schedule) {
          const rb = toWeekRange(sb);
          if (ra.start < rb.end && rb.start < ra.end) {
            const cand = a.tag === "candidate" ? a : b;
            const other = a.tag === "candidate" ? b : a;
            issues.push({
              kind: "SCHEDULE_CONFLICT",
              subjectCode: cand.subjectCode,
              day: sa.day,
              start: sa.start,
              end: sa.end,
              withSubjectCode: other.subjectCode,
            });
          }
        }
      }
    }
  }
  return { ok: issues.length === 0, issues };
}

export function detectUnitOverload(candidateUnits: number, existingUnits: number, maxUnits: number): ConflictResult {
  const total = candidateUnits + existingUnits;
  if (total > maxUnits) {
    return { ok: false, issues: [{ kind: "UNIT_OVERLOAD", candidateUnits, existingUnits, maxUnits }] };
  }
  return { ok: true, issues: [] };
}

export function detectUnitUnderload(totalUnits: number, minUnits: number): ConflictResult {
  if (minUnits > 0 && totalUnits < minUnits) {
    return { ok: false, issues: [{ kind: "UNIT_UNDERLOAD", totalUnits, minUnits }] };
  }
  return { ok: true, issues: [] };
}

/** Same subject twice among candidates (or candidate duplicating an existing enrollment's subject). */
export function detectDuplicateSubject(
  candidates: { subjectId: string; subjectCode: string }[],
  existingSubjectIds: string[] = [],
): ConflictResult {
  const issues: ConflictIssue[] = [];
  const seen = new Map<string, string>();
  for (const c of candidates) {
    if (seen.has(c.subjectId) || existingSubjectIds.includes(c.subjectId)) {
      issues.push({ kind: "DUPLICATE_SUBJECT", subjectCode: c.subjectCode, subjectId: c.subjectId });
    }
    seen.set(c.subjectId, c.subjectCode);
  }
  return { ok: issues.length === 0, issues };
}

export type CompletedRecord = { subjectId: string; subjectCode: string; grade: string | null };
export type PrerequisiteLike = {
  prereqSubjectId: string;
  prereqSubjectCode: string;
  minGrade?: string | null;
  isCorequisite: boolean;
};

/** Parse a grade: numeric (lower is better, PH scale) or PASS/FAIL/INC. INC never counts as passed. */
export function gradePassed(grade: string | null | undefined, minGrade?: string | null): boolean {
  if (!grade) return false;
  const g = grade.trim().toUpperCase();
  if (g === "INC" || g === "FAIL") return false;
  if (g === "PASS") return true;
  const n = Number(g);
  if (Number.isNaN(n)) return false;
  if (minGrade && /^\d\.\d{2}$/.test(minGrade.trim())) {
    return n <= Number(minGrade); // 1.00 best — must be at or better than threshold
  }
  if (minGrade && minGrade.trim().toUpperCase() === "PASS") return n <= 3.0;
  return n <= 3.0; // default passing threshold
}

export function detectPrerequisiteGaps(
  completed: CompletedRecord[],
  prerequisites: (PrerequisiteLike & { subjectCode: string })[],
): ConflictResult {
  const issues: ConflictIssue[] = [];
  for (const p of prerequisites) {
    const rec = completed.find((c) => c.subjectId === p.prereqSubjectId);
    if (!rec || !gradePassed(rec.grade, p.minGrade)) {
      issues.push({
        kind: "PREREQUISITE_UNMET",
        subjectCode: p.subjectCode,
        missingPrereqCode: p.prereqSubjectCode,
        minGrade: p.minGrade ?? null,
        isCorequisite: p.isCorequisite,
      });
    }
  }
  return { ok: issues.length === 0, issues };
}
