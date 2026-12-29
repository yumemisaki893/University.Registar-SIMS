import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { AlumniForm } from "@/components/alumni/alumni-form";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { enrichAlumniProfile, getDonationSummary, registerForAlumniEvent, requestMentorship, respondToMentorship, logMentorshipMeeting, joinChapter } from "@/lib/alumni/actions";

async function MyAlumniPageContent() {
  const actor = await requireUser();
  const me = actor.role === "STUDENT"
    ? await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } })
    : null;
  const studentId = me?.linkedStudentId ?? null;
  if (!studentId) return <p className="text-sm text-muted-foreground">No linked student record.</p>;
  const alumni = await prisma.alumniRecord.findUnique({ where: { studentId }, include: { student: true, curriculum: true } });
  if (!alumni) {
    return (
      <section className="space-y-3">
        <h1 className="text-xl font-semibold">Alumni</h1>
        <p className="text-sm text-muted-foreground">
          You have not graduated yet — your alumni record appears here after conferment.{" "}
          <Link className="underline" href="/my-degree">Track degree progress</Link>
        </p>
      </section>
    );
  }
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">You graduated</h1>
        <Badge>{alumni.degreeTitle}</Badge>
        {alumni.honors && <Badge>{alumni.honors}</Badge>}
      </div>
      <p className="text-sm text-muted-foreground">
        Confered {alumni.graduatedAt.toISOString().slice(0, 10)} · {alumni.curriculum.program} v{alumni.curriculum.version}.{" "}
        <Link className="underline" href="/my-documents">My documents</Link>
      </p>
      <AlumniForm studentId={studentId} initial={alumni} />
      <AlumniEngagementSections alumniId={alumni.id} studentId={studentId} alumni={alumni} />
    </section>
  );
}

async function AlumniEngagementSections({ alumniId, studentId, alumni }: {
  alumniId: string;
  studentId: string;
  alumni: { alumniNumber: string | null; engagementScore: number; lastEngagementAt: Date | null; currentCountry: string | null; linkedinUrl: string | null };
}) {
  const [events, donations, mentorships, chapters] = await Promise.all([
    prisma.alumniEvent.findMany({ where: { status: "PLANNED", eventDate: { gte: new Date() } }, orderBy: { eventDate: "asc" }, take: 10 }).catch(() => []),
    getDonationSummary(alumniId).catch(() => null),
    prisma.alumniMentorship.findMany({
      where: { OR: [{ mentorAlumniId: alumniId }, { menteeStudentId: studentId }] },
      include: { mentee: { select: { firstName: true, lastName: true } } },
    }).catch(() => []),
    prisma.alumniChapter.findMany({ where: { isActive: true }, take: 20 }).catch(() => []),
  ]);
  const mentors = await prisma.alumniRecord.findMany({
    where: { consentToContact: true },
    select: { id: true, student: { select: { firstName: true, lastName: true } } },
    take: 20,
  }).catch(() => []);

  async function enrichAction(formData: FormData) {
    "use server";
    await enrichAlumniProfile(alumniId, {
      currentCountry: String(formData.get("country") || "") || undefined,
      linkedinUrl: String(formData.get("linkedin") || "") || undefined,
    });
  }
  async function registerAction(formData: FormData) {
    "use server";
    await registerForAlumniEvent(String(formData.get("eventId")));
  }
  async function mentorAction(formData: FormData) {
    "use server";
    await requestMentorship(studentId, {
      mentorAlumniId: String(formData.get("mentorAlumniId")),
      focusArea: String(formData.get("focusArea")),
    });
  }
  async function respondAction(formData: FormData) {
    "use server";
    await respondToMentorship(String(formData.get("mentorshipId")), String(formData.get("decision")) as "ACCEPTED" | "DECLINED");
  }
  async function meetingAction(formData: FormData) {
    "use server";
    await logMentorshipMeeting(String(formData.get("mentorshipId")), String(formData.get("notes") || "Meeting logged"));
  }
  async function joinChapterAction(formData: FormData) {
    "use server";
    await joinChapter(String(formData.get("chapterId")));
  }

  return (
    <div className="space-y-4">
      <div className="rounded-md border p-3 text-sm">
        <p className="font-medium">Alumni engagement</p>
        <p className="text-muted-foreground">
          Number: <span className="font-mono">{alumni.alumniNumber ?? "— (assigned on enrichment)"}</span> · Score: {alumni.engagementScore}/100
          {alumni.lastEngagementAt ? ` · Last engagement ${alumni.lastEngagementAt.toISOString().slice(0, 10)}` : ""}
        </p>
        <form action={enrichAction} className="mt-2 flex flex-wrap items-end gap-2">
          <label className="block space-y-1 text-sm">Current country<Input name="country" defaultValue={alumni.currentCountry ?? ""} /></label>
          <label className="block space-y-1 text-sm">LinkedIn<Input name="linkedin" defaultValue={alumni.linkedinUrl ?? ""} /></label>
          <button type="submit" className="inline-flex h-9 items-center rounded-md border px-3 text-sm">Save & get alumni number</button>
        </form>
      </div>

      <div className="rounded-md border p-3 text-sm">
        <p className="font-medium">Upcoming alumni events</p>
        {events.map((e) => (
          <form key={e.id} action={registerAction} className="flex items-center gap-2 border-b py-1 last:border-0">
            <input type="hidden" name="eventId" value={e.id} />
            <span>{e.title} ({e.eventDate.toISOString().slice(0, 10)}) — {e.registeredCount}{e.capacity ? `/${e.capacity}` : ""}</span>
            <button type="submit" className="ml-auto inline-flex h-8 items-center rounded-md border px-3 text-xs">Register</button>
          </form>
        ))}
        {events.length === 0 && <p className="text-muted-foreground">No upcoming events.</p>}
      </div>

      {donations && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">My giving — total ₱{donations.totalGiving.toFixed(2)} ({donations.count} donation(s))</p>
          {donations.donations.slice(0, 10).map((d: { id: string; amount: unknown; paymentDate: unknown; taxReceiptNumber?: string | null }) => (
            <p key={String(d.id)} className="text-muted-foreground">₱{Number(d.amount).toFixed(2)} · {String(d.paymentDate).slice(0, 10)}{d.taxReceiptNumber ? ` · ${String(d.taxReceiptNumber)}` : ""}</p>
          ))}
        </div>
      )}

      <div className="rounded-md border p-3 text-sm">
        <p className="font-medium">Mentorship</p>
        {mentorships.map((m) => (
          <div key={m.id} className="flex flex-wrap items-center gap-2 border-b py-1 last:border-0">
            <span>{m.focusArea} — {m.status} · {m.meetingCount} meeting(s)</span>
            <span className="ml-auto inline-flex gap-1">
              <form action={respondAction} className="inline-flex gap-1">
                <input type="hidden" name="mentorshipId" value={m.id} />
                <input type="hidden" name="decision" value="ACCEPTED" />
                <button type="submit" className="rounded-md border px-2 py-1 text-xs">Accept</button>
              </form>
              <form action={meetingAction} className="inline-flex gap-1">
                <input type="hidden" name="mentorshipId" value={m.id} />
                <button type="submit" className="rounded-md border px-2 py-1 text-xs">Log meeting</button>
              </form>
            </span>
          </div>
        ))}
        <form action={mentorAction} className="mt-2 flex flex-wrap items-end gap-2">
          <label className="block space-y-1 text-sm">Mentor
            <select name="mentorAlumniId" required className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">
              {mentors.map((mn) => <option key={mn.id} value={mn.id}>{mn.student.lastName}, {mn.student.firstName}</option>)}
            </select>
          </label>
          <label className="block space-y-1 text-sm">Focus area<Input name="focusArea" required placeholder="CAREER" /></label>
          <button type="submit" className="inline-flex h-9 items-center rounded-md border px-3 text-sm">Request mentorship</button>
        </form>
      </div>

      {chapters.length > 0 && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Chapters</p>
          {chapters.map((c) => (
            <form key={c.id} action={joinChapterAction} className="flex items-center gap-2 border-b py-1 last:border-0">
              <input type="hidden" name="chapterId" value={c.id} />
              <span>{c.name} ({c.memberCount} members)</span>
              <button type="submit" className="ml-auto rounded-md border px-2 py-1 text-xs">Join</button>
            </form>
          ))}
        </div>
      )}
    </div>
  );
}

export default function MyAlumniPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyAlumniPageContent />
    </Suspense>
  );
}
