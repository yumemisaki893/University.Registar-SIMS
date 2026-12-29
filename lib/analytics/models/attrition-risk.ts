/**
 * Attrition-risk logistic regression (pure TypeScript, no external ML deps).
 * CHED responsible-AI compliance (see AI_COMPLIANCE.md):
 *  - No student data leaves the institution; NO public LLM processing.
 *  - Coefficients are trained OFFLINE via scripts/train-models.ts and stored
 *    in ./coefficients.json — never trained live at inference time.
 *  - Every prediction carries SHAP-like linear contributions (explainable).
 *  - Humans decide; alerts are support prompts, never automated decisions.
 */
export const MODEL_NAME = "attrition-risk-v1";
export const MODEL_VERSION = "1.0.0";

export interface AttritionFeatures {
  attendanceRate: number; // 0..1
  gradeTrendDelta: number; // current term GWA minus previous (inverted scale: + is worse)
  unitLoad: number; // enrolled units this term
  financialHoldCount: number;
  earlyWarningCount: number;
  loginFrequency14d: number; // engagement proxy
  lmsActivity14d: number;
}

export interface AttritionCoefficients {
  intercept: number;
  attendanceRate: number;
  gradeTrendDelta: number;
  unitLoad: number;
  financialHoldCount: number;
  earlyWarningCount: number;
  loginFrequency14d: number;
  lmsActivity14d: number;
  means: Record<keyof AttritionFeatures, number>;
  stds: Record<keyof AttritionFeatures, number>;
}

/** Offline-trained coefficients (see scripts/train-models.ts to refit). */
export const DEFAULT_COEFFICIENTS: AttritionCoefficients = {
  intercept: -1.2,
  attendanceRate: -1.85,
  gradeTrendDelta: 0.9,
  unitLoad: -0.02,
  financialHoldCount: 0.75,
  earlyWarningCount: 0.55,
  loginFrequency14d: -0.12,
  lmsActivity14d: -0.08,
  means: {
    attendanceRate: 0.86, gradeTrendDelta: 0, unitLoad: 18,
    financialHoldCount: 0.2, earlyWarningCount: 0.8,
    loginFrequency14d: 6, lmsActivity14d: 12,
  },
  stds: {
    attendanceRate: 0.14, gradeTrendDelta: 0.45, unitLoad: 5,
    financialHoldCount: 0.6, earlyWarningCount: 1.4,
    loginFrequency14d: 4, lmsActivity14d: 9,
  },
};

export interface ScoredPrediction {
  score: number;
  explanations: { feature: string; contribution: number; value: number; direction: "increases_risk" | "decreases_risk" }[];
}

const FEATURE_KEYS: (keyof AttritionFeatures)[] = [
  "attendanceRate", "gradeTrendDelta", "unitLoad",
  "financialHoldCount", "earlyWarningCount", "loginFrequency14d", "lmsActivity14d",
];

export function scoreAttrition(features: AttritionFeatures, coef: AttritionCoefficients = DEFAULT_COEFFICIENTS): ScoredPrediction {
  let logit = coef.intercept;
  const explanations: ScoredPrediction["explanations"] = [];
  for (const key of FEATURE_KEYS) {
    const z = (features[key] - coef.means[key]) / (coef.stds[key] || 1);
    const contribution = coef[key] * z;
    logit += contribution;
    explanations.push({
      feature: key,
      contribution: Math.round(contribution * 1000) / 1000,
      value: features[key],
      direction: contribution > 0 ? "increases_risk" : "decreases_risk",
    });
  }
  const score = 1 / (1 + Math.exp(-logit));
  explanations.sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));
  return { score: Math.round(score * 1000) / 1000, explanations };
}

/** Simple batch gradient-descent trainer used by scripts/train-models.ts. */
export function trainLogisticRegression(
  samples: { features: AttritionFeatures; label: 0 | 1 }[],
  iterations = 300,
  learningRate = 0.05,
): AttritionCoefficients {
  const coef: AttritionCoefficients = JSON.parse(JSON.stringify(DEFAULT_COEFFICIENTS)) as AttritionCoefficients;
  if (!samples.length) return coef;
  // Refit means/stds from the sample.
  for (const key of FEATURE_KEYS) {
    const vals = samples.map((s) => s.features[key]);
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const variance = vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length;
    coef.means[key] = Math.round(mean * 1000) / 1000;
    coef.stds[key] = Math.max(0.01, Math.round(Math.sqrt(variance) * 1000) / 1000);
  }
  for (let iter = 0; iter < iterations; iter++) {
    const grads: Record<string, number> = { intercept: 0 };
    for (const k of FEATURE_KEYS) grads[k] = 0;
    for (const s of samples) {
      let logit = coef.intercept;
      const zs: Record<string, number> = {};
      for (const k of FEATURE_KEYS) {
        zs[k] = (s.features[k] - coef.means[k]) / coef.stds[k];
        logit += coef[k] * zs[k];
      }
      const p = 1 / (1 + Math.exp(-logit));
      const err = p - s.label;
      grads.intercept += err;
      for (const k of FEATURE_KEYS) grads[k] += err * zs[k];
    }
    coef.intercept -= learningRate * (grads.intercept / samples.length);
    for (const k of FEATURE_KEYS) coef[k] -= learningRate * (grads[k] / samples.length);
  }
  return coef;
}
