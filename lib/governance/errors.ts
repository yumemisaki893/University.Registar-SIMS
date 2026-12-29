/** Phase 15 governance errors. `code` is stable for API/test assertions. */
export class DepartmentAccessDeniedError extends Error {
  code = "DEPARTMENT_ACCESS_DENIED";
  status = 403;
  constructor(message = "This record belongs to another department.") { super(message); this.name = "DepartmentAccessDeniedError"; }
}

export class CampusAccessDeniedError extends Error {
  code = "CAMPUS_ACCESS_DENIED";
  status = 403;
  constructor(message = "This record belongs to another campus.") { super(message); this.name = "CampusAccessDeniedError"; }
}

export class AccessLimitExceededError extends Error {
  code = "ACCESS_LIMIT_EXCEEDED";
  status = 429;
  constructor(public actionType: string, public limit: number, public windowMinutes: number) {
    super(`Access limit exceeded for ${actionType}: max ${limit} per ${windowMinutes} minutes.`);
    this.name = "AccessLimitExceededError";
  }
}

export class FootprintAccessDeniedError extends Error {
  code = "FOOTPRINT_ACCESS_DENIED";
  status = 403;
  constructor(message = "You are not permitted to view this user's footprint.") { super(message); this.name = "FootprintAccessDeniedError"; }
}

export class ConditionalAccessBlockedError extends Error {
  code = "CONDITIONAL_ACCESS_BLOCKED";
  status = 403;
  constructor(public policyId: string | null, message = "Access blocked by conditional access policy.") { super(message); this.name = "ConditionalAccessBlockedError"; }
}

export class StepUpRequiredError extends Error {
  code = "STEP_UP_REQUIRED";
  status = 403;
  constructor(public challengeId: string | null, message = "Step-up verification is required for this action.") { super(message); this.name = "StepUpRequiredError"; }
}

export class InsufficientRoleError extends Error {
  code = "FORBIDDEN";
  status = 403;
  constructor(message = "Insufficient role for this action.") { super(message); this.name = "InsufficientRoleError"; }
}
