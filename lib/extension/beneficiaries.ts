"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { ForbiddenError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { extensionBeneficiarySchema } from "@/lib/research/schemas";
import { EXTENSION_DIRECTOR_ROLES, coded, fail, type ActionResult } from "@/lib/research/shared";
import { assertCampusAccess, assertDepartmentAccess } from "@/lib/governance/scope";
import { logReadAccess } from "@/lib/governance/read-log";
import { enforceAccessLimit } from "@/lib/governance/rate-limits";
import { revalidateTag } from "next/cache";

/**
 * Beneficiary PII handling (DPA): consent mandatory, every full-record read
 * read-logged + access-limited (extension.beneficiary.view, default 200/day),
 * lists are masked by default, anonymization is the erasure mechanism.
 * There is intentionally NO bulk PII export action.
 */
const VIEW_ACTION = "extension.beneficiary.view";

async function assertProgramAccess(actor: { id: string; role: string }, programId: string) {
  const program = await prisma.extensionProgram.findUniqueOrThrow({ where: { id: programId } });
  if ((EXTENSION_DIRECTOR_ROLES as readonly string[]).includes(actor.role)) return program;
  const fid = await prisma.faculty.findFirst({ where: { userId: actor.id }, select: { id: true } }).catch(() => null);
  if (fid?.id === program.leadFacultyId) return program;
  await assertDepartmentAccess(actor, program.departmentId);
  await assertCampusAccess({ ...actor, role: actor.role as never }, program.campusId);
  return program;
}

export async function registerBeneficiary(programId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = extensionBeneficiarySchema.parse(input);
    if (!data.consentObtainedAt || !data.consentFormBlobUrl) {
      return { ok: false, error: { code: "CONSENT_REQUIRED", status: 422, message: "DPA consent (consentObtainedAt + consentFormBlobUrl) is mandatory before registering a beneficiary." } };
    }
    const actor = await requireUser();
    const program = await assertProgramAccess(actor, programId);
    const row = await withAudit(
      { action: "extension.beneficiary.register", entityType: "ExtensionBeneficiary", roles: ["EXTENSION_DIRECTOR", "ADMIN", "FACULTY", "DEPARTMENT_HEAD"], departmentId: program.departmentId, campusId: program.campusId },
      async (tx) => {
        const created = await tx.extensionBeneficiary.create({
          data: {
            programId,
            firstName: data.firstName, middleName: data.middleName ?? null, lastName: data.lastName,
            sex: data.sex ?? null, birthDate: data.birthDate ?? null, contactNumber: data.contactNumber ?? null,
            address: data.address, barangay: data.barangay ?? null, city: data.city ?? null,
            province: data.province ?? null, region: data.region, occupation: data.occupation ?? null,
            householdSize: data.householdSize ?? null,
            isIP: data.isIP, isPWD: data.isPWD, isSeniorCitizen: data.isSeniorCitizen, is4Ps: data.is4Ps,
            educationLevel: data.educationLevel ?? null, incomeBracket: data.incomeBracket ?? null,
            consentObtainedAt: data.consentObtainedAt, consentFormBlobUrl: data.consentFormBlobUrl,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updateBeneficiary(beneficiaryId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = extensionBeneficiarySchema.partial().parse(input);
    const actor = await requireUser();
    const beneficiary = await prisma.extensionBeneficiary.findUniqueOrThrow({ where: { id: beneficiaryId } });
    await assertProgramAccess(actor, beneficiary.programId);
    const row = await withAudit(
      { action: "extension.beneficiary.update", entityType: "ExtensionBeneficiary", roles: ["EXTENSION_DIRECTOR", "ADMIN", "FACULTY", "DEPARTMENT_HEAD"] },
      async (tx) => {
        const updated = await tx.extensionBeneficiary.update({
          where: { id: beneficiaryId },
          data: {
            ...(data.firstName !== undefined ? { firstName: data.firstName } : {}),
            ...(data.lastName !== undefined ? { lastName: data.lastName } : {}),
            ...(data.contactNumber !== undefined ? { contactNumber: data.contactNumber } : {}),
            ...(data.occupation !== undefined ? { occupation: data.occupation } : {}),
          },
          select: { id: true },
        });
        return { entityId: beneficiaryId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/** Full-record read: access-limited + read-logged. Lists use masked reads instead. */
export async function getBeneficiaryFull(beneficiaryId: string) {
  const actor = await requireUser();
  const beneficiary = await prisma.extensionBeneficiary.findUniqueOrThrow({ where: { id: beneficiaryId } });
  await assertProgramAccess(actor, beneficiary.programId);
  await enforceAccessLimit(actor, VIEW_ACTION);
  await logReadAccess({
    actorId: actor.id, actorRole: actor.role, action: VIEW_ACTION,
    entityType: "ExtensionBeneficiary", entityId: beneficiaryId, entityOwnerId: beneficiaryId, outcome: "ALLOWED",
  });
  return beneficiary;
}

export async function listBeneficiariesMasked(programId: string): Promise<Array<Record<string, unknown>>> {
  const actor = await requireUser();
  await assertProgramAccess(actor, programId);
  const rows = await prisma.extensionBeneficiary.findMany({
    where: { programId },
    orderBy: { lastName: "asc" },
    take: 200,
    select: { id: true, firstName: true, lastName: true, city: true, province: true, region: true, isIP: true, isPWD: true, isSeniorCitizen: true, is4Ps: true },
  }).catch(() => []);
  // Masked by default: no contact numbers, birth dates, or assessments in list views.
  return rows.map((r) => ({ ...r, lastName: `${r.lastName.slice(0, 1)}.` })) as unknown as Array<Record<string, unknown>>;
}

export async function anonymizeBeneficiary(beneficiaryId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(5) }).parse({ reason });
    const actor = await requireUser();
    if (!(EXTENSION_DIRECTOR_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("EXTENSION_DIRECTOR or ADMIN required to anonymize beneficiary data.");
    const row = await withAudit(
      { action: "extension.beneficiary.anonymize", entityType: "ExtensionBeneficiary", roles: [...EXTENSION_DIRECTOR_ROLES], contextJson: { reason: parsed.reason } },
      async (tx) => {
        const redacted = `REDACTED-${beneficiaryId}`;
        const updated = await tx.extensionBeneficiary.update({
          where: { id: beneficiaryId },
          data: {
            firstName: redacted, middleName: null, lastName: redacted,
            contactNumber: null, birthDate: null, address: redacted,
            sex: null, occupation: null,
            initialAssessmentJson: undefined, finalAssessmentJson: undefined,
          },
          select: { id: true },
        });
        return { entityId: beneficiaryId, value: updated };
      },
    );
    await logReadAccess({ actorId: actor.id, actorRole: actor.role, action: "extension.beneficiary.anonymize", entityType: "ExtensionBeneficiary", entityId: beneficiaryId, entityOwnerId: beneficiaryId, outcome: "ALLOWED", reason: parsed.reason });
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function bulkImportBeneficiaries(programId: string, csvText: string): Promise<ActionResult<{ imported: number; skipped: number }>> {
  try {
    const actor = await requireUser();
    const program = await assertProgramAccess(actor, programId);
    const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length);
    if (!lines.length) throw coded("EMPTY_CSV", 422, "CSV is empty.");
    const header = lines[0]!.split(",").map((h) => h.trim().toLowerCase());
    const required = ["firstname", "lastname", "address", "region", "consentobtainedat", "consentformbloburl"];
    for (const col of required) {
      if (!header.includes(col)) throw coded("CSV_MISSING_COLUMN", 422, `CSV missing required column: ${col}`);
    }
    const idx = (name: string) => header.indexOf(name);
    let imported = 0;
    let skipped = 0;
    for (const line of lines.slice(1)) {
      const cells = line.split(",").map((c) => c.trim());
      const get = (name: string) => (idx(name) >= 0 ? cells[idx(name)] ?? "" : "");
      const payload = {
        firstName: get("firstname"), lastName: get("lastname"), address: get("address"), region: get("region"),
        consentObtainedAt: get("consentobtainedat") || undefined, consentFormBlobUrl: get("consentformbloburl") || undefined,
        city: get("city") || undefined, province: get("province") || undefined, barangay: get("barangay") || undefined,
        contactNumber: get("contactnumber") || undefined, occupation: get("occupation") || undefined,
      };
      const parsed = extensionBeneficiarySchema.safeParse(payload);
      if (!parsed.success) { skipped++; continue; }
      await prisma.extensionBeneficiary.create({
        data: {
          programId,
          firstName: parsed.data.firstName, lastName: parsed.data.lastName,
          address: parsed.data.address, region: parsed.data.region,
          city: parsed.data.city ?? null, province: parsed.data.province ?? null, barangay: parsed.data.barangay ?? null,
          contactNumber: parsed.data.contactNumber ?? null, occupation: parsed.data.occupation ?? null,
          consentObtainedAt: parsed.data.consentObtainedAt, consentFormBlobUrl: parsed.data.consentFormBlobUrl,
        },
      }).then(() => { imported++; }).catch(() => { skipped++; });
    }
    void program;
    await writeAudit({ actorId: actor.id, action: "extension.beneficiary.bulk.import", entityType: "ExtensionProgram", entityId: programId, actorRole: actor.role, after: { imported, skipped } }).catch(() => undefined);
    revalidateTag("extension-impact", "max");
    return { ok: true, data: { imported, skipped } };
  } catch (err) { return fail(err); }
}

export async function recordActivityAttendance(activityId: string, beneficiaryIds: string[]): Promise<ActionResult<{ recorded: number }>> {
  try {
    const ids = z.array(z.string().min(1)).min(1).parse(beneficiaryIds);
    const actor = await requireUser();
    const activity = await prisma.extensionActivity.findUniqueOrThrow({ where: { id: activityId } });
    await assertProgramAccess(actor, activity.programId);
    const row = await withAudit(
      { action: "extension.activity.attendance", entityType: "ExtensionActivity", roles: ["EXTENSION_DIRECTOR", "ADMIN", "FACULTY", "DEPARTMENT_HEAD"] },
      async (tx) => {
        let recorded = 0;
        for (const bid of ids) {
          await tx.extensionBeneficiaryAttendance.upsert({
            where: { activityId_beneficiaryId: { activityId, beneficiaryId: bid } },
            update: { attended: true, attendedAt: new Date() },
            create: { activityId, beneficiaryId: bid, attended: true, attendedAt: new Date() },
          });
          recorded++;
        }
        return { entityId: activityId, value: { recorded } };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}
