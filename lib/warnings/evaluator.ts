/**
 * Pure early-warning evaluator (no DB). Persist via lib/warnings/actions.ts.
 * Rules (severity):
 *  - ATTENDANCE_GAP: PE/NSTP (or subject override) attendance < minimum, or >15pts below cohort avg (HIGH; CRITICAL if <60%)
 *  - GRADE_DROP: current-term computed average >1.0 worse (higher numeric) than previous term (HIGH)
 *  - FAILING_SUBJECT: any current subject computed grade >= 4.0 numeric (CRITICAL) — spec "4.0 or below" on inverted reporting scale reads as failing band here
 *  - FINANCIAL_STRESS: balance > ₱10,000 AND ≥1 overdue installment (HIGH)
 *  - UNPAID_BALANCE: balance > BALANCE_THRESHOLD config amount (MEDIUM; CRITICAL if >2×)
 *  - DISCIPLINARY_RISK: active SUSPENSION/EXPULSION sanction (CRITICAL)
 *  - LOAD_OVERLOAD: units > 24 or > normalLoad+20% (MEDIUM/LOW)
 *  - NO_ENGAGEMENT: no score activity in 14d while enrolled in active term (MEDIUM)
 */
export type WarningCategory =
  | "ATTENDANCE_GAP" | "GRADE_DROP" | "FAILING_SUBJECT" | "FINANCIAL_STRESS"
  | "UNPAID_BALANCE" | "DISCIPLINARY_RISK" | "LOAD_OVERLOAD" | "NO_ENGAGEMENT";

export interface EvaluatorInput {
  attendance: { subjectCode: string; percent: number | null; minimumPercent: number | null; cohortAveragePercent: number | null }[];
  currentTermGrades: { subjectCode: string; computedGrade: number | null }[];
  previousTermAverage: number | null;
  balance: string;
  balanceThreshold: string;
  hasOverdueInstallment: boolean;
  activeSanctions: string[];
  enrolledUnits: number;
  normalLoadUnits: number;
  daysSinceLastEngagement: number | null;
  enrolledInActiveTerm: boolean;
}

export interface EvaluatorAlert {
  category: WarningCategory;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  rationale: string;
  dataSnapshot: Record<string, unknown>;
}

export function evaluateStudentRisk(input: EvaluatorInput): EvaluatorAlert[] {
  const alerts: EvaluatorAlert[] = [];
  const push = (category: WarningCategory, severity: EvaluatorAlert["severity"], rationale: string, dataSnapshot: Record<string, unknown>) =>
    alerts.push({ category, severity, rationale, dataSnapshot });

  for (const a of input.attendance) {
    if (a.percent === null) continue;
    const belowMin = a.minimumPercent !== null && a.percent < a.minimumPercent;
    const belowCohort = a.cohortAveragePercent !== null && a.percent < a.cohortAveragePercent - 15;
    if (belowMin || belowCohort) {
      push(
        "ATTENDANCE_GAP",
        a.percent < 60 ? "CRITICAL" : "HIGH",
        `${a.subjectCode} attendance ${a.percent}%${a.minimumPercent !== null ? ` below minimum ${a.minimumPercent}%` : ""}${belowCohort ? ` (cohort avg ${a.cohortAveragePercent}%)` : ""}`,
        { subjectCode: a.subjectCode, percent: a.percent, minimumPercent: a.minimumPercent, cohortAveragePercent: a.cohortAveragePercent },
      );
    }
  }

  const currentNumeric = input.currentTermGrades.filter((g) => g.computedGrade !== null).map((g) => g.computedGrade!);
  if (currentNumeric.length > 0 && input.previousTermAverage !== null) {
    const currentAvg = currentNumeric.reduce((s, n) => s + n, 0) / currentNumeric.length;
    if (currentAvg - input.previousTermAverage > 1.0) {
      push("GRADE_DROP", "HIGH", `Current-term average ${currentAvg.toFixed(2)} is >1.0 worse than previous term ${input.previousTermAverage.toFixed(2)}`, {
        currentAverage: Number(currentAvg.toFixed(2)),
        previousAverage: input.previousTermAverage,
      });
    }
  }

  for (const g of input.currentTermGrades) {
    if (g.computedGrade !== null && g.computedGrade >= 4.0) {
      push("FAILING_SUBJECT", "CRITICAL", `${g.subjectCode} computed grade ${g.computedGrade.toFixed(2)} is in the failing band`, {
        subjectCode: g.subjectCode,
        computedGrade: g.computedGrade,
      });
    }
  }

  const balance = Number(input.balance);
  const threshold = Number(input.balanceThreshold);
  if (balance > 10000 && input.hasOverdueInstallment) {
    push("FINANCIAL_STRESS", "HIGH", `Balance ₱${balance.toFixed(2)} with overdue installment(s)`, { balance: input.balance });
  }
  if (balance > threshold) {
    push("UNPAID_BALANCE", balance > threshold * 2 ? "CRITICAL" : "MEDIUM", `Outstanding balance ₱${balance.toFixed(2)} exceeds threshold ₱${threshold.toFixed(2)}`, {
      balance: input.balance,
      threshold: input.balanceThreshold,
    });
  }

  if (input.activeSanctions.some((s) => s === "SUSPENSION" || s === "EXPULSION")) {
    push("DISCIPLINARY_RISK", "CRITICAL", `Active sanction(s): ${input.activeSanctions.join(", ")}`, { sanctions: input.activeSanctions });
  }

  if (input.enrolledUnits > 24 || input.enrolledUnits > input.normalLoadUnits * 1.2) {
    push(
      "LOAD_OVERLOAD",
      input.enrolledUnits > 24 ? "MEDIUM" : "LOW",
      `${input.enrolledUnits} enrolled units exceeds normal load ${input.normalLoadUnits}`,
      { enrolledUnits: input.enrolledUnits, normalLoadUnits: input.normalLoadUnits },
    );
  }

  if (input.enrolledInActiveTerm && input.daysSinceLastEngagement !== null && input.daysSinceLastEngagement >= 14) {
    push("NO_ENGAGEMENT", "MEDIUM", `No engagement (scores/activity) in ${input.daysSinceLastEngagement} days while enrolled in the active term`, {
      daysSinceLastEngagement: input.daysSinceLastEngagement,
    });
  }

  return alerts;
}
