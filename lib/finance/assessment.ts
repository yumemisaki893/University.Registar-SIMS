import { Prisma } from "@/generated/prisma/client";
import { dec } from "@/lib/finance/money";

/**
 * Pure assessment computation (no DB). `assessStudentTerm` in ./actions.ts
 * fetches inputs, calls this, and persists. Money is Decimal throughout.
 *
 * Coverage semantics (coverageJson):
 *  - tuition: "full" | number → reduces tuition charge (scholarshipAmount)
 *  - fees: "full" | number → reduces fees charge
 *  - grantPerTerm / amount: fixed amount against tuition+fees (TDP-style)
 *  - stipend / bookAllowance / allowanceForBoardAndLodging / allowanceForTransportation:
 *    separate disbursements tracked on the grant — NOT deducted from assessment.
 * RA 10931: when institutionType is SUC/LUC and ra10931Applies, tuition is
 * zeroed and reported as FHE-covered (scholarshipAmount).
 */
export interface FeeItemInput {
  code: string;
  name: string;
  amount: string;
  category: string;
  mandatory: boolean;
  perUnit: boolean;
  appliesToYearLevel: number[];
}

export interface DiscountInput {
  code: string;
  type: "PERCENTAGE" | "FIXED";
  value: string;
  appliesTo: "TUITION_ONLY" | "TUITION_AND_FEES" | "TOTAL_FEES";
}

export interface GrantCoverageInput {
  scholarshipCode: string;
  coverage: Record<string, unknown>;
}

export interface ComputeAssessmentInput {
  tuitionPerUnit: string;
  totalUnits: number;
  studentYearLevel: number;
  feeItems: FeeItemInput[];
  discounts: DiscountInput[];
  grants: GrantCoverageInput[];
  institutionType?: string; // SUC | LUC | PRIVATE
  ra10931Applies?: boolean;
}

export interface ComputedAssessment {
  totalUnits: number;
  tuitionAmount: string;
  feesAmount: string;
  discountAmount: string;
  scholarshipAmount: string;
  totalAssessed: string;
  benefitsNotApplied: { scholarshipCode: string; stipend: string; bookAllowance: string; other: Record<string, string> }[];
  lineItems: Record<string, unknown>[];
}

const OTHER_BENEFIT_KEYS = ["stipend", "bookAllowance", "allowanceForBoardAndLodging", "allowanceForTransportation"] as const;

export function computeAssessmentValue(input: ComputeAssessmentInput): ComputedAssessment {
  const lines: Record<string, unknown>[] = [];
  let tuition = dec(input.tuitionPerUnit).mul(input.totalUnits);
  const ra10931Institution = input.institutionType === "SUC" || input.institutionType === "LUC";
  let fheCovered = dec(0);
  if (ra10931Institution && input.ra10931Applies) {
    fheCovered = tuition;
    lines.push({ kind: "FHE_RA10931", label: "Free Higher Education (RA 10931) tuition coverage", amount: tuition.toFixed(2) });
    tuition = dec(0);
  }
  lines.push({ kind: "TUITION", label: "Tuition", amount: tuition.toFixed(2), perUnit: input.tuitionPerUnit, units: input.totalUnits });

  let fees = dec(0);
  for (const item of input.feeItems) {
    if (!item.mandatory) continue;
    if (item.appliesToYearLevel.length > 0 && !item.appliesToYearLevel.includes(input.studentYearLevel)) continue;
    const amount = item.perUnit ? dec(item.amount).mul(input.totalUnits) : dec(item.amount);
    fees = fees.plus(amount);
    lines.push({ kind: "FEE", code: item.code, label: item.name, category: item.category, amount: amount.toFixed(2), perUnit: item.perUnit });
  }

  // Scholarships against tuition/fees.
  let scholarshipAmount = fheCovered;
  const benefitsNotApplied: ComputedAssessment["benefitsNotApplied"] = [];
  for (const grant of input.grants) {
    const cov = grant.coverage;
    let tuitionCut = dec(0);
    let feesCut = dec(0);
    if (cov.tuition === "full") tuitionCut = tuition;
    else if (typeof cov.tuition === "number" || typeof cov.tuition === "string") tuitionCut = dec(String(cov.tuition));
    if (cov.fees === "full") feesCut = fees;
    else if (typeof cov.fees === "number" || typeof cov.fees === "string") feesCut = dec(String(cov.fees));
    if (typeof cov.grantPerTerm === "number" || typeof cov.grantPerTerm === "string") {
      tuitionCut = tuitionCut.plus(dec(String(cov.grantPerTerm)));
    }
    if (typeof cov.amount === "number" || typeof cov.amount === "string") {
      tuitionCut = tuitionCut.plus(dec(String(cov.amount)));
    }
    // Cap cuts at the lines they apply to.
    tuitionCut = Prisma.Decimal.min(tuitionCut, tuition);
    feesCut = Prisma.Decimal.min(feesCut, fees);
    if (tuitionCut.gt(0) || feesCut.gt(0)) {
      lines.push({ kind: "SCHOLARSHIP", code: grant.scholarshipCode, label: `${grant.scholarshipCode} tuition/fees coverage`, amount: tuitionCut.plus(feesCut).toFixed(2) });
    }
    tuition = tuition.minus(tuitionCut);
    fees = fees.minus(feesCut);
    scholarshipAmount = scholarshipAmount.plus(tuitionCut).plus(feesCut);

    const other: Record<string, string> = {};
    for (const key of OTHER_BENEFIT_KEYS) {
      const v = cov[key];
      if (typeof v === "number" || typeof v === "string") other[key] = dec(String(v)).toFixed(2);
    }
    if (Object.keys(other).length > 0) {
      benefitsNotApplied.push({
        scholarshipCode: grant.scholarshipCode,
        stipend: other.stipend ?? "0.00",
        bookAllowance: other.bookAllowance ?? "0.00",
        other,
      });
    }
  }

  // Discounts (applied after scholarships, capped per category).
  let discountAmount = dec(0);
  for (const d of input.discounts) {
    const base =
      d.appliesTo === "TUITION_ONLY" ? tuition :
      d.appliesTo === "TOTAL_FEES" ? fees :
      tuition.plus(fees);
    let cut = d.type === "PERCENTAGE" ? base.mul(dec(d.value)).div(100) : dec(d.value);
    cut = Prisma.Decimal.min(cut, base);
    if (cut.lte(0)) continue;
    discountAmount = discountAmount.plus(cut);
    lines.push({ kind: "DISCOUNT", code: d.code, label: `${d.code} discount (${d.appliesTo})`, amount: `-${cut.toFixed(2)}` });
    if (d.appliesTo === "TUITION_ONLY") tuition = tuition.minus(cut);
    else if (d.appliesTo === "TOTAL_FEES") fees = fees.minus(cut);
    else {
      const fromTuition = Prisma.Decimal.min(cut, tuition);
      tuition = tuition.minus(fromTuition);
      fees = fees.minus(cut.minus(fromTuition));
    }
  }

  const totalAssessed = tuition.plus(fees);
  return {
    totalUnits: input.totalUnits,
    tuitionAmount: tuition.toFixed(2),
    feesAmount: fees.toFixed(2),
    discountAmount: discountAmount.toFixed(2),
    scholarshipAmount: scholarshipAmount.toFixed(2),
    totalAssessed: totalAssessed.toFixed(2),
    benefitsNotApplied,
    lineItems: lines,
  };
}
