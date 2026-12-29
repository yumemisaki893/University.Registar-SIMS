/**
 * Document checklists per applicant type (Phase 10, deliverable 5).
 * This is the SOLE source of truth for submission gating — `submitApplication`
 * must not add ad-hoc document checks; extend definitions here instead.
 * `ProgramSlot.checklistOverridesJson` may override per (cycle, program):
 * `{ add?: string[], remove?: string[], required?: Record<string, boolean> }`.
 */
export interface ChecklistItemDef {
  documentCode: string;
  label: string;
  required: boolean;
  /** System-generated or auto-attached — not uploaded by the applicant. */
  systemGenerated?: boolean;
}

const base = (extra: ChecklistItemDef[] = []): ChecklistItemDef[] => [
  { documentCode: "PSA_BIRTH", label: "PSA Birth Certificate", required: true },
  { documentCode: "FORM_138", label: "Form 138 (Report Card) or Form 137", required: true },
  { documentCode: "GOOD_MORAL", label: "Certificate of Good Moral Character", required: true },
  { documentCode: "MEDICAL_CLEARANCE", label: "Medical Clearance", required: true },
  { documentCode: "ID_PHOTO", label: "2×2 ID Photo", required: true },
  { documentCode: "ADMISSION_TEST_PERMIT", label: "Admission Test Permit", required: false, systemGenerated: true },
  { documentCode: "APPLICATION_FEE_RECEIPT", label: "Application Fee Receipt", required: false, systemGenerated: true },
  { documentCode: "NCAE_RESULT", label: "NCAE Result (if available)", required: false },
  ...extra,
];

export const CHECKLISTS: Record<string, ChecklistItemDef[]> = {
  FRESHMEN: base(),
  TRANSFER: base([
    { documentCode: "TOR", label: "Transcript of Records (previous school)", required: true },
    { documentCode: "HONORABLE_DISMISSAL", label: "Honorable Dismissal", required: true },
    { documentCode: "TRANSFER_CREDENTIAL", label: "Transfer Credential", required: true },
    { documentCode: "COURSE_DESCRIPTIONS", label: "Course Descriptions (for credit evaluation)", required: true },
  ]),
  SHIFTEE: [
    { documentCode: "PSA_BIRTH", label: "PSA Birth Certificate", required: true },
    { documentCode: "GOOD_MORAL", label: "Certificate of Good Moral Character", required: true },
    { documentCode: "ID_PHOTO", label: "2×2 ID Photo", required: true },
    { documentCode: "CURRENT_STUDENT_CLEARANCE", label: "Current Student Clearance (good standing)", required: true, systemGenerated: true },
    { documentCode: "APPLICATION_FEE_RECEIPT", label: "Application Fee Receipt", required: false, systemGenerated: true },
  ],
  SECOND_DEGREE: [
    { documentCode: "TOR", label: "Transcript of Records", required: true },
    { documentCode: "GOOD_MORAL", label: "Certificate of Good Moral Character", required: true },
    { documentCode: "PSA_BIRTH", label: "PSA Birth Certificate", required: true },
    { documentCode: "ID_PHOTO", label: "2×2 ID Photo", required: true },
    { documentCode: "APPLICATION_FEE_RECEIPT", label: "Application Fee Receipt", required: false, systemGenerated: true },
  ],
  INTERNATIONAL: base([
    { documentCode: "PASSPORT", label: "Passport copy", required: true },
    { documentCode: "IELTS", label: "IELTS / TOEFL result", required: false },
    { documentCode: "ENGLISH_PROFICIENCY_WAIVER", label: "English Proficiency Waiver", required: false },
    { documentCode: "STUDENT_VISA_INTENT", label: "Student Visa Intent letter", required: true },
    { documentCode: "AUTHENTICATED_TOR", label: "Authenticated TOR (apostilled)", required: true },
    { documentCode: "FINANCIAL_CAPACITY", label: "Proof of Financial Capacity", required: true },
  ]),
  RETURNEE: base(),
  CROSS_ENROLLEE: [
    { documentCode: "GOOD_MORAL", label: "Certificate of Good Moral Character", required: true },
    { documentCode: "ID_PHOTO", label: "2×2 ID Photo", required: true },
    { documentCode: "TOR", label: "Transcript of Records", required: true },
  ],
};

export interface ChecklistOverrides {
  add?: string[];
  remove?: string[];
  required?: Record<string, boolean>;
}

/** Resolve the active checklist for (type, program, cycle) applying ProgramSlot overrides. */
export function resolveChecklist(
  applicantType: string,
  overridesJson?: unknown,
): ChecklistItemDef[] {
  let items = (CHECKLISTS[applicantType] ?? CHECKLISTS.FRESHMEN!).map((i) => ({ ...i }));
  const o = (overridesJson ?? null) as ChecklistOverrides | null;
  if (o) {
    if (o.remove) items = items.filter((i) => !o.remove!.includes(i.documentCode));
    if (o.required) {
      for (const item of items) {
        if (item.documentCode in o.required) item.required = o.required[item.documentCode]!;
      }
    }
    if (o.add) {
      for (const code of o.add) {
        if (!items.some((i) => i.documentCode === code)) {
          items.push({ documentCode: code, label: code.replace(/_/g, " "), required: true });
        }
      }
    }
  }
  return items;
}
