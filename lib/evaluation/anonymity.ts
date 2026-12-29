/**
 * SET anonymity separation (JSDoc contract):
 * - Response rows store studentId ONLY to enforce one-submission-per-student
 *   and enrollment validity at submit time.
 * - No query in the standard UI (faculty summary, rollups, reports) may return
 *   studentId, submittedAt timestamps precise to the second is also stripped
 *   (period-level only), or any joining identity metadata.
 * - Raw access is a separate, audited investigation flow (`getRawEvaluationResponses`)
 *   requiring Admin + mandatory reason, logged as `evaluation.raw.view`.
 * `stripIdentity` is the single choke point every summary path must pass through.
 */
export interface EvaluationResponseLike {
  id: string;
  studentId?: string;
  responsesJson: unknown;
  overallRating: number;
  submittedAt?: Date | string;
  flaggedForReview?: boolean;
}

export interface AnonymousResponse {
  responsesJson: unknown;
  overallRating: number;
  flaggedForReview: boolean;
}

export function stripIdentity(row: EvaluationResponseLike): AnonymousResponse {
  return {
    responsesJson: row.responsesJson,
    overallRating: row.overallRating,
    flaggedForReview: row.flaggedForReview ?? false,
  };
}

export function stripIdentities(rows: EvaluationResponseLike[]): AnonymousResponse[] {
  return rows.map(stripIdentity);
}

/** Extract free-text comments with ALL identifying metadata removed (text only). */
export function extractAnonymousComments(rows: EvaluationResponseLike[]): string[] {
  const comments: string[] = [];
  for (const row of rows) {
    const responses = (row.responsesJson ?? {}) as Record<string, { comment?: string } | number | string>;
    for (const value of Object.values(responses)) {
      if (value && typeof value === "object" && "comment" in value && typeof value.comment === "string" && value.comment.trim()) {
        comments.push(value.comment.trim());
      }
    }
  }
  return comments;
}
