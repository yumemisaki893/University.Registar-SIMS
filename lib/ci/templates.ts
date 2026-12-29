/**
 * PDCA worksheet templates for Continuous Improvement cycles (Phase 11).
 * Seed data for `createCICycle` when no explicit plan is supplied.
 */
export const CI_PLAN_TEMPLATE = {
  goals: [
    { goal: "Improve program outcome attainment", metric: "average attainment ratio", target: 0.75 },
    { goal: "Reduce failure rate in gateway subjects", metric: "pass rate", target: 0.85 },
  ],
  outcomes: [],
  metrics: ["outcome attainment ratio", "course pass rate", "student satisfaction"],
  owner: "",
  timeline: "One academic year",
};

export const CI_DO_TEMPLATE = {
  implementedActions: [] as string[],
  startDate: null as string | null,
  endDate: null as string | null,
};

export const CI_CHECK_TEMPLATE = {
  measuredResults: "",
  outcomeAttainmentDelta: 0,
};

export const CI_ACT_TEMPLATE = {
  decisions: [] as string[],
  standardizations: [] as string[],
  nextIteration: "",
};
