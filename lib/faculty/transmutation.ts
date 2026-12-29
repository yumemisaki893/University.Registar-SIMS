/**
 * Percentage → grade transmutation (Philippine 1.00–5.00 scale, lower is better).
 * Default table (used unless a program override below applies):
 *   ≥97→1.00 ≥94→1.25 ≥91→1.50 ≥88→1.75 ≥85→2.00 ≥82→2.25 ≥79→2.50 ≥76→2.75 ≥75→3.00 else 5.00 (FAIL)
 * Admins can override per program by editing PROGRAM_TRANSMUTATION (bands as [minPercent, grade]).
 */
export type TransmutationBand = { minPercent: number; grade: string };

export const DEFAULT_TRANSMUTATION: TransmutationBand[] = [
  { minPercent: 97, grade: "1.00" },
  { minPercent: 94, grade: "1.25" },
  { minPercent: 91, grade: "1.5" },
  { minPercent: 88, grade: "1.75" },
  { minPercent: 85, grade: "2.00" },
  { minPercent: 82, grade: "2.25" },
  { minPercent: 79, grade: "2.50" },
  { minPercent: 76, grade: "2.75" },
  { minPercent: 75, grade: "3.00" },
  { minPercent: 0, grade: "5.00" },
];

export const PROGRAM_TRANSMUTATION: Record<string, TransmutationBand[]> = {
  // Example override slot (empty = default table):
  // "BS Nursing": [...DEFAULT_TRANSMUTATION],
};

export function transmute(percent: number, program?: string | null): string {
  const table = (program && PROGRAM_TRANSMUTATION[program]) || DEFAULT_TRANSMUTATION;
  const sorted = [...table].sort((a, b) => b.minPercent - a.minPercent);
  for (const band of sorted) {
    if (percent >= band.minPercent) return band.grade;
  }
  return "5.00";
}

/** Weighted completion percentage from assessment scores: Σ(score/max × weight) / Σweights × 100. */
export function weightedPercent(
  assessments: { assessmentId: string; maxScore: number; weightPercent: number }[],
  scores: Map<string, number | null>,
): number | null {
  let weighted = 0;
  let totalWeight = 0;
  for (const a of assessments) {
    const raw = scores.get(a.assessmentId);
    if (raw === null || raw === undefined) return null; // incomplete
    if (a.maxScore <= 0) continue;
    weighted += (raw / a.maxScore) * a.weightPercent;
    totalWeight += a.weightPercent;
  }
  if (totalWeight === 0) return null;
  return (weighted / totalWeight) * 100;
}
