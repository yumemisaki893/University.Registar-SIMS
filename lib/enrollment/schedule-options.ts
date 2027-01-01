import { detectScheduleConflict, type ScheduleSlotLike } from "./conflicts";

/**
 * Generates multiple conflict-free schedule options for a student's intended
 * subjects. Each option picks one section per subject (full combinations are
 * classified by unit load):
 * - REGULAR   — total units within the term's regular [minUnits, maxUnits] band
 * - IRREGULAR — light/underload (below min, e.g. a dropped subject) or overload
 *               above max (up to the overload cap when the window allows it)
 * Drop-one combinations are also generated as irregular options so the
 * Registrar can relieve a conflict by deferring a single subject.
 */

export type ScheduleOptionSection = {
  sectionId: string;
  subjectId: string;
  subjectCode: string;
  sectionCode: string;
  instructor: string | null;
  room: string | null;
  units: number;
  seatsLeft: number;
  schedule: ScheduleSlotLike[];
};

export type ScheduleOption = {
  id: string;
  kind: "REGULAR" | "IRREGULAR";
  note: string;
  totalUnits: number;
  droppedSubjectCode: string | null;
  sections: ScheduleOptionSection[];
};

export type ScheduleOptionLimits = {
  minUnits: number;
  maxUnits: number;
  allowOverload: boolean;
  overloadMaxUnits: number | null;
};

const MAX_SEARCH_STEPS = 20000;

export function generateScheduleOptions(
  subjects: { subjectId: string; subjectCode: string; sections: ScheduleOptionSection[] }[],
  limits: ScheduleOptionLimits,
  limit = 8,
): ScheduleOption[] {
  if (subjects.length === 0) return [];
  const overloadCap = limits.allowOverload && limits.overloadMaxUnits ? limits.overloadMaxUnits : limits.maxUnits;

  // Candidate sections per subject: seats available, deterministic order.
  const bySubject = subjects
    .map((s) => ({
      ...s,
      sections: s.sections
        .filter((sec) => sec.seatsLeft > 0)
        .sort((a, b) => a.sectionCode.localeCompare(b.sectionCode)),
    }))
    .filter((s) => s.sections.length > 0);
  if (bySubject.length === 0) return [];

  const full: ScheduleOptionSection[][] = [];
  const dropped: { sections: ScheduleOptionSection[]; droppedSubjectCode: string }[] = [];
  let steps = 0;

  const conflictsWithChosen = (cand: ScheduleOptionSection, chosen: ScheduleOptionSection[]) =>
    !detectScheduleConflict(
      [{ subjectId: cand.subjectId, subjectCode: cand.subjectCode, schedule: cand.schedule }],
      chosen.map((c) => ({ subjectId: c.subjectId, subjectCode: c.subjectCode, schedule: c.schedule })),
    ).ok;

  function walk(index: number, chosen: ScheduleOptionSection[], droppedCode: string | null) {
    if (steps++ > MAX_SEARCH_STEPS) return;
    if (full.length + dropped.length >= limit * 2 && droppedCode === null) {
      // keep searching a little for irregular variants below, bounded by steps
    }
    if (index === bySubject.length) {
      if (chosen.length === 0) return;
      if (droppedCode === null) full.push([...chosen]);
      else dropped.push({ sections: [...chosen], droppedSubjectCode: droppedCode });
      return;
    }
    const subject = bySubject[index]!;
    for (const sec of subject.sections) {
      if (steps++ > MAX_SEARCH_STEPS) return;
      if (!conflictsWithChosen(sec, chosen)) walk(index + 1, [...chosen, sec], droppedCode);
    }
    // Defer this subject (irregular variant) — only once per combination.
    if (droppedCode === null && chosen.length > 0) walk(index + 1, chosen, subject.subjectCode);
  }
  walk(0, [], null);

  const seen = new Set<string>();
  const options: ScheduleOption[] = [];
  const toOption = (sections: ScheduleOptionSection[], droppedSubjectCode: string | null): ScheduleOption | null => {
    const key = sections.map((s) => s.sectionId).sort().join("|");
    if (seen.has(key)) return null;
    seen.add(key);
    const totalUnits = sections.reduce((n, s) => n + s.units, 0);
    if (totalUnits > overloadCap) return null;
    const regular = totalUnits >= limits.minUnits && totalUnits <= limits.maxUnits && droppedSubjectCode === null;
    return {
      id: `opt-${options.length + 1}`,
      kind: regular ? "REGULAR" : "IRREGULAR",
      note: regular
        ? "Regular load — within the term unit band."
        : droppedSubjectCode
          ? `Irregular load — ${droppedSubjectCode} deferred.`
          : totalUnits < limits.minUnits
            ? "Irregular load — below the regular minimum units."
            : "Irregular load — overload above the regular maximum.",
      totalUnits,
      droppedSubjectCode,
      sections,
    };
  };

  // Regular options first, then irregular (incl. drop-one), capped per kind.
  let regularCount = 0;
  let irregularCount = 0;
  const perKindCap = Math.ceil(limit / 2);
  for (const combo of full) {
    if (options.length >= limit) break;
    const opt = toOption(combo, null);
    if (!opt) continue;
    if (opt.kind === "REGULAR") {
      if (regularCount >= perKindCap) continue;
      regularCount++;
    } else {
      if (irregularCount >= perKindCap) continue;
      irregularCount++;
    }
    options.push(opt);
  }
  for (const d of dropped) {
    if (options.length >= limit) break;
    const opt = toOption(d.sections, d.droppedSubjectCode);
    if (!opt || irregularCount >= perKindCap) continue;
    irregularCount++;
    options.push(opt);
  }

  return options.map((o, i) => ({ ...o, id: `opt-${i + 1}` }));
}
