/** Minimal email templates (plain text + tiny HTML wrapper). Link targets are in-app routes. */
export type NotificationType =
  | "rectification.requested"
  | "rectification.approved"
  | "rectification.rejected"
  | "dsar.fulfilled"
  | "enrollment.confirmed"
  | "enrollment.dropped"
  | "id.generated"
  | "id.batch.completed"
  | "retention.blocked"
  | "hold.created"
  | "hold.released"
  | "graduation.applied"
  | "graduation.clearance.updated"
  | "graduation.endorsed"
  | "graduation.approved"
  | "graduation.graduated"
  | "graduation.withdrawn"
  | "transfer.submitted"
  | "transfer.evaluated"
  | "document.request.status";

const SUBJECTS: Record<string, string> = {
  "rectification.requested": "Correction request received",
  "rectification.approved": "Correction approved",
  "rectification.rejected": "Correction request update",
  "dsar.fulfilled": "Your data request is ready",
  "enrollment.confirmed": "Enrollment confirmed",
  "enrollment.dropped": "Enrollment dropped",
  "id.generated": "Your school ID is ready",
  "id.batch.completed": "ID batch finished",
  "retention.blocked": "Retention blocked record",
  "hold.created": "Hold placed on your account",
  "hold.released": "Hold released",
  "graduation.applied": "Graduation application received",
  "graduation.clearance.updated": "Clearance update",
  "graduation.endorsed": "Graduation endorsed by committee",
  "graduation.approved": "Graduation approved",
  "graduation.graduated": "Congratulations — you graduated",
  "graduation.withdrawn": "Graduation application withdrawn",
  "transfer.submitted": "Transfer credit received",
  "transfer.evaluated": "Transfer credit evaluated",
  "document.request.status": "Document request update",
};

export function emailSubject(type: string): string {
  return SUBJECTS[type] ?? "University Registrar notification";
}

export function emailBody(input: { title: string; body: string; linkUrl?: string | null; unsubscribeUrl: string }): string {
  return [
    input.title,
    "",
    input.body,
    "",
    input.linkUrl ? `View: ${input.linkUrl}` : "",
    "",
    `Unsubscribe from email notifications: ${input.unsubscribeUrl}`,
  ]
    .filter(Boolean)
    .join("\n");
}
