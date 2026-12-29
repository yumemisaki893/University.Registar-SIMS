/**
 * Pure degree-audit computation (no DB). Feed fixture inputs in tests.
 * DB fetching lives in ./fetch.ts; this module is deterministic.
 */
import { gradePassed } from "@/lib/enrollment/conflicts";

export type RequirementState = "SATISFIED" | "PARTIAL" | "UNMET";

export interface RequirementInput {
  id: string;
  subjectId: string | null;
  subjectCode?: string | null;
  category: string;
  isRequired: boolean;
  minUnits: number | null;
  minGrade: string | null;
  minSubjects: number | null;
  notes: string | null;
}

export interface CompletedInput {
  subjectId: string;
  subjectCode: string;
  units: number;
  grade: string | null;
  program: string;
}

export interface TransferCreditInput {
  mappedSubjectId: string;
  mappedSubjectCode: string;
  externalUnits: number;
  externalGrade: string;
  subjectUnits?: number;
}

export interface RequirementStateResult {
  requirementId: string;
  category: string;
  description: string;
  state: RequirementState;
  detail: string;
}

export interface DegreeAuditComputation {
  status: "IN_PROGRESS" | "READY_FOR_GRADUATION" | "DEFICIENT";
  unitsCompleted: number;
  unitsRemaining: number;
  gwa: number;
  residencyMet: boolean;
  residencyUnitsCompleted: number;
  requirementStates: RequirementStateResult[];
  remaining: { category: string; description: string; unitsNeeded?: number }[];
}

export interface ComputeAuditInput {
  curriculum: { id: string; totalUnits: number; gwaMinimum: number; residencyUnits: number; program: string };
  requirements: RequirementInput[];
  completed: CompletedInput[];
  transferCredits: TransferCreditInput[];
  hasBlockingHold: boolean;
}

function describe(req: RequirementInput): string {
  if (req.subjectId) return `${req.subjectCode ?? req.subjectId} (${req.category})`;
  return `${req.category.replace(/_/g, " ")} elective slot${req.notes ? ` — ${req.notes}` : ""}`;
}

export function computeDegreeAuditPure(input: ComputeAuditInput): DegreeAuditComputation {
  const { curriculum, requirements, completed, transferCredits, hasBlockingHold } = input;

  const transferBySubject = new Map<string, TransferCreditInput>();
  for (const t of transferCredits) {
    if (!transferBySubject.has(t.mappedSubjectId)) transferBySubject.set(t.mappedSubjectId, t);
  }
  const explicitlyRequiredSubjectIds = new Set(
    requirements.filter((r) => r.subjectId).map((r) => r.subjectId!),
  );

  const requirementStates: RequirementStateResult[] = requirements.map((req) => {
    if (req.subjectId) {
      const enrollmentHit = completed.find((c) => c.subjectId === req.subjectId);
      const transferHit = transferBySubject.get(req.subjectId);
      const passed =
        (enrollmentHit ? gradePassed(enrollmentHit.grade, req.minGrade) : false) ||
        (transferHit ? gradePassed(transferHit.externalGrade, req.minGrade) : false);
      return {
        requirementId: req.id,
        category: req.category,
        description: describe(req),
        state: passed ? "SATISFIED" : "UNMET",
        detail: passed
          ? `Completed with grade ${enrollmentHit?.grade ?? transferHit?.externalGrade ?? "—"}`
          : `Not yet completed${req.minGrade ? ` (requires grade ${req.minGrade} or better)` : ""}`,
      };
    }
    // Elective bucket: completed subjects in program not explicitly required elsewhere.
    const pool = completed.filter((c) => c.program === curriculum.program && !explicitlyRequiredSubjectIds.has(c.subjectId));
    const units = pool.reduce((s, c) => s + c.units, 0);
    const count = pool.length;
    const needSubjects = req.minSubjects ?? Infinity;
    const needUnits = req.minUnits ?? Infinity;
    const satisfied = count >= needSubjects || units >= needUnits;
    const partial = !satisfied && (count > 0 || units > 0);
    return {
      requirementId: req.id,
      category: req.category,
      description: describe(req),
      state: satisfied ? "SATISFIED" : partial ? "PARTIAL" : "UNMET",
      detail: satisfied
        ? `${count} subject(s), ${units} units`
        : `${count} subject(s), ${units} units so far (needs ${req.minSubjects ?? "?"} subjects or ${req.minUnits ?? "?"} units)`,
    };
  });

  // Totals: enrollment units + transfer units (deduped by subject when both exist).
  const completedSubjectIds = new Set(completed.map((c) => c.subjectId));
  const enrollmentUnits = completed.reduce((s, c) => s + c.units, 0);
  const transferUnits = transferCredits.reduce(
    (s, t) => s + (completedSubjectIds.has(t.mappedSubjectId) ? 0 : (t.subjectUnits ?? t.externalUnits)),
    0,
  );
  const unitsCompleted = enrollmentUnits + transferUnits;
  const unitsRemainingInit = Math.max(0, curriculum.totalUnits - unitsCompleted);

  // GWA over numeric grades only (PASS/FAIL/INC excluded), weighted by units.
  let weighted = 0;
  let unitsForGwa = 0;
  for (const c of completed) {
    const n = c.grade ? Number(c.grade) : NaN;
    if (!Number.isNaN(n) && /^\d\.\d{2}$/.test(c.grade!.trim())) {
      weighted += n * c.units;
      unitsForGwa += c.units;
    }
  }
  const gwa = unitsForGwa === 0 ? 0 : Number((weighted / unitsForGwa).toFixed(2));

  const residencyUnitsCompleted = enrollmentUnits; // transfer credits never count toward residency
  const residencyMet = residencyUnitsCompleted >= curriculum.residencyUnits;
  // CHED scale: lower GWA is better; threshold met when gwa <= gwaMinimum (config comment in spec says otherwise — see PHASE7 doc).
  const gwaMet = gwa <= curriculum.gwaMinimum;

  const allSatisfied = requirementStates.every((r) => r.state === "SATISFIED");
  const anyProgress = requirementStates.some((r) => r.state !== "UNMET") || completed.length > 0;
  const status: DegreeAuditComputation["status"] = allSatisfied && residencyMet && gwaMet && !hasBlockingHold
    ? "READY_FOR_GRADUATION"
    : anyProgress
      ? "IN_PROGRESS"
      : "DEFICIENT";

  const remaining = requirementStates
    .filter((r) => r.state !== "SATISFIED")
    .map((r) => ({
      category: r.category,
      description: r.description,
      ...(r.state === "PARTIAL" ? {} : {}),
    }));
  if (!residencyMet) {
    remaining.push({
      category: "RESIDENCY",
      description: `Residency: ${residencyUnitsCompleted}/${curriculum.residencyUnits} units at this institution`,
    });
  }
  if (!gwaMet) {
    remaining.push({ category: "GWA", description: `GWA ${gwa} above minimum ${curriculum.gwaMinimum}` });
  }

  return {
    status,
    unitsCompleted,
    unitsRemaining: unitsRemainingInit,
    gwa,
    residencyMet,
    residencyUnitsCompleted,
    requirementStates,
    remaining,
  };
}
