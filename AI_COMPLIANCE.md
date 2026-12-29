# Responsible AI Compliance Statement (CHED-aligned)

This institution uses one predictive model: **attrition-risk-v1**, a pure-TypeScript
logistic regression (`lib/analytics/models/attrition-risk.ts`). This document is the
compliance reference for every analytics action in `lib/analytics/`.

## Principles

1. **No external AI processing.** Student records are never sent to any third-party
   AI/LLM service. There are no `openai`, `anthropic`, or `gemini` calls anywhere in
   student-data flows. Inference runs entirely on institutional servers.
2. **No live training.** Coefficients are fitted offline (`scripts/train-models.ts`)
   and stored in code. Inference never retrains on student data.
3. **Explainability is mandatory.** Every prediction carries feature contributions
   (`coefficient × standardized deviation`). Alerts without explanations cannot be
   approved (`EXPLANATION_REQUIRED` enforced in `reviewPredictiveRun`).
4. **Human authority.** Model runs land in `PENDING_REVIEW`. Alerts are surfaced to
   counselors/advisers ONLY after a human approver reviews the run. Predictions are
   support prompts ("this is a prediction, not a decision") — never automated
   academic, disciplinary, or financial decisions.
5. **Fairness evaluation.** Every run computes flag-rate disparity ratios by gender,
   program, and income proxy (financial-aid status). Disparity > 1.2× flags the run
   `NEEDS_ADJUSTMENT` and blocks approval without a documented adjustment note.
6. **Students do not see their own alerts.** Predictions are internal support tools,
   not labels. Students instead have an appeal path: `requestAlertReview` routes a
   review request to a counselor and blocks downstream use of that alert until
   reviewed.
7. **Auditability.** Runs, reviews, acknowledgements, dismissals, fairness flags,
   and review requests are all written to the append-only AuditLog.

## Data sources

Attendance (Phase 9), grades/GWA trend (Phase 6 via DegreeAudit), unit load
(Phase 3), financial hold counts (Phase 8), early-warning counts (Phase 9).
Engagement telemetry (logins/LMS activity) is not yet collected in this deployment;
neutral population means are used and documented as a known limitation.

## Prohibited uses

- Automated academic probation, dismissal, or grade decisions.
- Disciplinary referrals based on model output alone.
- Sharing scores with employers, parents, or other students.
- Retraining on live data without a code-reviewed coefficient update.

## Contact

Appeals and questions: Institutional Research office
(env `AI_COMPLIANCE_CONTACT`, default: registrar office).
