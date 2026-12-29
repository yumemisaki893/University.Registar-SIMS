"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createAssessment, deleteAssessment, saveAssessmentScores, submitGrades } from "@/lib/faculty/actions";
import { transmute, weightedPercent } from "@/lib/faculty/transmutation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

export type RosterStudent = {
  enrollmentId: string;
  studentId: string;
  studentNumber: string;
  name: string;
  program: string;
  yearLevel: number;
  photoUrl: string | null;
  status: string;
  grade: string | null;
};

export type AssessmentRow = {
  id: string;
  title: string;
  category: string;
  maxScore: number;
  weightPercent: number;
  outcomeCodes: string[];
  dueAt: string | null;
};

type ScoresMap = Record<string, Record<string, string>>; // assessmentId -> studentId -> raw

export function SectionWorkspace({
  sectionId,
  subjectCode,
  subjectTitle,
  program,
  courseOutcomes,
  roster,
  assessments: initialAssessments,
  scores: initialScores,
  gradeLocked,
  termEnded,
  computed,
}: {
  sectionId: string;
  subjectCode: string;
  subjectTitle: string;
  program: string;
  courseOutcomes: string[];
  roster: RosterStudent[];
  assessments: AssessmentRow[];
  scores: ScoresMap;
  gradeLocked: boolean;
  termEnded: boolean;
  computed: { enrollmentId: string; grade: string | null; percent: number | null }[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"roster" | "assessments" | "gradebook" | "attainment" | "submit">("roster");
  const [assessments, setAssessments] = useState(initialAssessments);
  const [scores, setScores] = useState<ScoresMap>(initialScores);
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const storageKey = `gradebook-drafts-${sectionId}`;

  // Restore autosaved drafts from sessionStorage.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (raw) {
        const drafts = JSON.parse(raw) as ScoresMap;
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setScores((prev) => {
          const merged = { ...prev };
          for (const [aid, perStudent] of Object.entries(drafts)) {
            merged[aid] = { ...(merged[aid] ?? {}), ...perStudent };
          }
          return merged;
        });
        setDirty(new Set(Object.values(drafts).flatMap((m) => Object.keys(m).map((s) => s))));
      }
    } catch {
      /* storage unavailable */
    }
  }, [storageKey]);

  useEffect(() => {
    try {
      const drafts: ScoresMap = {};
      for (const key of dirty) {
        const [aid, sid] = key.split(":");
        if (!aid || !sid) continue;
        (drafts[aid] ??= {})[sid] = scores[aid]?.[sid] ?? "";
      }
      sessionStorage.setItem(storageKey, JSON.stringify(drafts));
    } catch {
      /* ignore */
    }
  }, [scores, dirty, storageKey]);

  const computedByEnrollment = useMemo(() => new Map(computed.map((c) => [c.enrollmentId, c])), [computed]);

  function liveGrade(studentId: string): { percent: number | null; grade: string | null } {
    const map = new Map<string, number | null>();
    for (const a of assessments) {
      const raw = scores[a.id]?.[studentId];
      map.set(a.id, raw === undefined || raw === "" ? null : Number(raw));
    }
    const percent = weightedPercent(
      assessments.map((a) => ({ assessmentId: a.id, maxScore: a.maxScore, weightPercent: a.weightPercent })),
      map,
    );
    return { percent, grade: percent === null ? null : transmute(percent, program) };
  }

  const attainmentPreview = useMemo(() => {
    // Per course-outcome weighted ratio across assessments mapped to it (class average of student ratios).
    const perCo = new Map<string, { sum: number; n: number }>();
    for (const co of courseOutcomes) {
      const relevant = assessments.filter((a) => a.outcomeCodes.includes(co));
      if (relevant.length === 0) continue;
      let sum = 0;
      let counted = 0;
      for (const student of roster) {
        let weighted = 0;
        let wTotal = 0;
        let complete = true;
        for (const a of relevant) {
          const raw = scores[a.id]?.[student.studentId];
          if (raw === undefined || raw === "" || Number.isNaN(Number(raw))) { complete = false; break; }
          weighted += (Number(raw) / a.maxScore) * a.weightPercent;
          wTotal += a.weightPercent;
        }
        if (complete && wTotal > 0) { sum += weighted / wTotal; counted += 1; }
      }
      perCo.set(co, { sum, n: counted });
    }
    return [...perCo.entries()].map(([co, v]) => ({ co, ratio: v.n === 0 ? null : v.sum / v.n, n: v.n }));
  }, [assessments, scores, roster, courseOutcomes]);

  async function onSaveScores() {
    setBusy(true);
    setMsg(null);
    const entries: { assessmentId: string; studentId: string; rawScore: number }[] = [];
    for (const key of dirty) {
      const [aid, sid] = key.split(":");
      const raw = scores[aid!]?.[sid!];
      if (raw === undefined || raw === "") continue;
      entries.push({ assessmentId: aid!, studentId: sid!, rawScore: Number(raw) });
    }
    if (entries.length === 0) { setBusy(false); return; }
    const res = await saveAssessmentScores(sectionId, entries);
    setBusy(false);
    if (!res.ok) return setMsg(res.error.message);
    setDirty(new Set());
    try { sessionStorage.removeItem(storageKey); } catch { /* ignore */ }
    toast.success(`Saved ${entries.length} score(s)`);
    router.refresh();
  }

  async function onCreateAssessment(formData: FormData) {
    const codes = String(formData.get("outcomes") || "").split(",").map((s) => s.trim()).filter(Boolean);
    const res = await createAssessment({
      sectionId,
      title: String(formData.get("title")),
      category: String(formData.get("category")),
      maxScore: Number(formData.get("maxScore")),
      weightPercent: Number(formData.get("weightPercent")),
      outcomeMappingsJson: codes,
      dueAt: formData.get("dueAt") ? new Date(String(formData.get("dueAt"))).toISOString() : undefined,
    });
    if (!res.ok) return setMsg(res.error.message);
    toast.success("Assessment created");
    router.refresh();
  }

  async function onSubmitGrades() {
    if (!window.confirm("Submit final grades for approval? The section will lock until the Registrar acts.")) return;
    setBusy(true);
    const res = await submitGrades(sectionId);
    setBusy(false);
    if (!res.ok) return setMsg(res.error.message);
    toast.success("Grades submitted for approval");
    router.refresh();
  }

  const allGraded = roster.length > 0 && roster.every((s) => liveGrade(s.studentId).grade !== null || computedByEnrollment.get(s.enrollmentId)?.grade);
  const tabs = [
    { key: "roster", label: "Roster" },
    { key: "assessments", label: "Assessments" },
    { key: "gradebook", label: "Gradebook" },
    { key: "attainment", label: "Outcome Attainment Preview" },
    { key: "submit", label: "Submit Grades" },
  ] as const;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{subjectCode} — {subjectTitle}</h1>
        {gradeLocked && <Badge variant="destructive">GRADES LOCKED / SUBMITTED</Badge>}
        {!termEnded && <Badge variant="outline">Term in session</Badge>}
      </div>
      {msg && <p role="alert" className="text-sm text-destructive">{msg}</p>}
      <nav className="flex flex-wrap gap-1 border-b" aria-label="Section workspace">
        {tabs.map((t) => (
          <button key={t.key} type="button" onClick={() => setTab(t.key)} className={`px-3 py-2 text-sm ${tab === t.key ? "border-b-2 border-primary font-medium" : "text-muted-foreground"}`}>
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "roster" && (
        <div className="overflow-auto rounded-md border">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Student</th><th className="p-2">ID</th><th className="p-2">Program</th><th className="p-2">Year</th><th className="p-2">Status</th><th className="p-2">Grade</th></tr></thead>
            <tbody>
              {roster.map((s) => (
                <tr key={s.enrollmentId} className="border-b last:border-0">
                  <td className="p-2">
                    <Link className="underline" href={`/students/${s.studentId}`}>{s.name}</Link>
                  </td>
                  <td className="p-2">{s.studentNumber}</td><td className="p-2">{s.program}</td><td className="p-2">{s.yearLevel}</td>
                  <td className="p-2"><Badge variant="outline">{s.status}</Badge></td><td className="p-2">{s.grade ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {roster.length === 0 && <p className="p-3 text-sm text-muted-foreground">No enrolled students.</p>}
        </div>
      )}

      {tab === "assessments" && (
        <div className="space-y-3">
          {!gradeLocked && (
            <form action={onCreateAssessment} className="grid gap-2 rounded-md border p-3 sm:grid-cols-4">
              <Input name="title" required placeholder="Title" aria-label="Title" />
              <Input name="category" required placeholder="Quiz / Exam / Project" aria-label="Category" />
              <Input name="maxScore" type="number" step="any" required placeholder="Max score" aria-label="Max score" />
              <Input name="weightPercent" type="number" step="any" required placeholder="Weight %" aria-label="Weight percent" />
              <Input name="dueAt" type="date" aria-label="Due date" />
              <Input name="outcomes" placeholder="Outcome codes (comma-sep): CO1,CO2" className="sm:col-span-2" aria-label="Course outcome codes" />
              <Button type="submit">Add assessment</Button>
            </form>
          )}
          <div className="space-y-1">
            {assessments.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
                <span className="font-medium">{a.title}</span>
                <Badge variant="outline">{a.category}</Badge>
                <span className="text-muted-foreground">max {a.maxScore} · {a.weightPercent}% · outcomes: {a.outcomeCodes.join(", ") || "—"}{a.dueAt ? ` · due ${a.dueAt.slice(0, 10)}` : ""}</span>
                {!gradeLocked && (
                  <Button size="sm" variant="ghost" className="ml-auto" onClick={async () => { const r = await deleteAssessment(a.id); if (!r.ok) setMsg(r.error.message); else { setAssessments((as) => as.filter((x) => x.id !== a.id)); router.refresh(); } }}>
                    Delete
                  </Button>
                )}
              </div>
            ))}
            {assessments.length === 0 && <p className="text-sm text-muted-foreground">No assessments yet.</p>}
          </div>
        </div>
      )}

      {tab === "gradebook" && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <p className="text-sm text-muted-foreground">{dirty.size} unsaved cell(s) — drafts persist in this browser tab (sessionStorage).</p>
            <Button size="sm" className="ml-auto" disabled={busy || dirty.size === 0 || gradeLocked} onClick={onSaveScores}>Save scores</Button>
          </div>
          <div className="overflow-auto rounded-md border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="p-2">Student</th>
                  {assessments.map((a) => <th key={a.id} className="p-2">{a.title} ({a.maxScore})</th>)}
                  <th className="p-2">Final %</th><th className="p-2">Grade</th>
                </tr>
              </thead>
              <tbody>
                {roster.map((s) => {
                  const live = liveGrade(s.studentId);
                  return (
                    <tr key={s.enrollmentId} className="border-b last:border-0">
                      <td className="p-2">{s.name}</td>
                      {assessments.map((a) => {
                        const key = `${a.id}:${s.studentId}`;
                        const value = scores[a.id]?.[s.studentId] ?? "";
                        return (
                          <td key={a.id} className="p-1">
                            <Input
                              value={value}
                              disabled={gradeLocked}
                              inputMode="decimal"
                              aria-label={`${s.name} ${a.title}`}
                              className={dirty.has(key) ? "border-amber-500 bg-amber-50 dark:bg-amber-950" : ""}
                              onChange={(e) => {
                                setScores((prev) => ({ ...prev, [a.id]: { ...(prev[a.id] ?? {}), [s.studentId]: e.target.value } }));
                                setDirty((d) => new Set(d).add(key));
                              }}
                            />
                          </td>
                        );
                      })}
                      <td className="p-2">{live.percent === null ? "—" : live.percent.toFixed(1)}</td>
                      <td className="p-2 font-medium">{live.grade ?? computedByEnrollment.get(s.enrollmentId)?.grade ?? "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {assessments.length === 0 && <p className="p-3 text-sm text-muted-foreground">Create an assessment first.</p>}
          </div>
        </div>
      )}

      {tab === "attainment" && (
        <div className="space-y-2 rounded-md border p-3 text-sm">
          <p className="font-medium">Section outcome attainment preview (class average, live from scores)</p>
          {attainmentPreview.length === 0 && <p className="text-muted-foreground">No mapped assessments with scores yet.</p>}
          <ul className="space-y-1">
            {attainmentPreview.map((a) => (
              <li key={a.co}>{a.co}: {a.ratio === null ? "—" : `${Math.round(a.ratio * 100)}%`} <span className="text-muted-foreground">({a.n} student(s) with complete mapped scores)</span></li>
            ))}
          </ul>
        </div>
      )}

      {tab === "submit" && (
        <div className="space-y-3 rounded-md border p-4">
          <p className="font-medium">Final grade composition</p>
          <p className="text-sm text-muted-foreground">
            Weighted scores → percentage → transmuted grade. Submission locks the section until a Registrar approves or rejects.
            Grades stay invisible to students until approval.
          </p>
          <div className="overflow-auto rounded-md border">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Student</th><th className="p-2">Percent</th><th className="p-2">Grade</th></tr></thead>
              <tbody>
                {computed.map((c) => {
                  const live = liveGrade(roster.find((r) => r.enrollmentId === c.enrollmentId)?.studentId ?? "");
                  const name = roster.find((r) => r.enrollmentId === c.enrollmentId)?.name ?? c.enrollmentId;
                  return (
                    <tr key={c.enrollmentId} className="border-b last:border-0">
                      <td className="p-2">{name}</td>
                      <td className="p-2">{live.percent === null ? (c.percent === null ? "—" : c.percent.toFixed(1)) : live.percent.toFixed(1)}</td>
                      <td className="p-2 font-medium">{live.grade ?? c.grade ?? "incomplete"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!allGraded && <p className="text-sm text-muted-foreground">All enrolled students need a computed grade before submission. Save completing scores first.</p>}
          <Button disabled={busy || gradeLocked || !allGraded} onClick={onSubmitGrades}>
            {gradeLocked ? "Submitted (awaiting review)" : "Submit Grades"}
          </Button>
        </div>
      )}
    </div>
  );
}
