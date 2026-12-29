"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createSubject, setOutcomeMappings, setPrerequisites } from "@/lib/enrollment/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type SubjectRow = {
  id: string; code: string; title: string; units: number; program: string;
  curriculumVersion: string; yearLevel: number; termOffered: string;
  outcomeMappingsJson: { courseOutcome: string; programOutcomes: string[] }[] | null;
  prerequisites: { prereqSubjectId: string; minGrade: string | null; isCorequisite: boolean }[];
};

export function SubjectsClient({ subjects, outcomes }: { subjects: SubjectRow[]; outcomes: { code: string; label: string }[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<{ ok: boolean; error?: { message: string } }>) {
    setBusy(true);
    setMsg(null);
    const res = await fn();
    setBusy(false);
    setMsg(res.ok ? "Done." : res.error?.message ?? "Failed.");
    if (res.ok) router.refresh();
  }

  async function onCreate(formData: FormData) {
    await run(() =>
      createSubject({
        code: String(formData.get("code")),
        title: String(formData.get("title")),
        description: String(formData.get("description") || "") || undefined,
        units: Number(formData.get("units")),
        lectureHours: Number(formData.get("lectureHours") || 0),
        labHours: Number(formData.get("labHours") || 0),
        program: String(formData.get("program")),
        curriculumVersion: String(formData.get("curriculumVersion")),
        yearLevel: Number(formData.get("yearLevel")),
        termOffered: String(formData.get("termOffered")),
      }),
    );
  }

  return (
    <div className="space-y-4">
      <form action={onCreate} className="grid gap-3 rounded-md border p-4 sm:grid-cols-3">
        <p className="font-semibold sm:col-span-3">Create subject</p>
        <label className="block space-y-1 text-sm">Code<Input name="code" required placeholder="CS101" /></label>
        <label className="block space-y-1 text-sm">Title<Input name="title" required /></label>
        <label className="block space-y-1 text-sm">Program<Input name="program" required /></label>
        <label className="block space-y-1 text-sm">Curriculum version<Input name="curriculumVersion" required placeholder="2024" /></label>
        <label className="block space-y-1 text-sm">Units<Input name="units" type="number" min={1} max={12} required /></label>
        <label className="block space-y-1 text-sm">Year level<Input name="yearLevel" type="number" min={1} max={6} required /></label>
        <label className="block space-y-1 text-sm">Lecture hours<Input name="lectureHours" type="number" min={0} defaultValue={0} /></label>
        <label className="block space-y-1 text-sm">Lab hours<Input name="labHours" type="number" min={0} defaultValue={0} /></label>
        <label className="block space-y-1 text-sm">
          Term offered
          <select name="termOffered" className="flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm" defaultValue="BOTH">
            <option>BOTH</option><option>FIRST</option><option>SECOND</option><option>SUMMER</option>
          </select>
        </label>
        <label className="block space-y-1 text-sm sm:col-span-3">Description<Input name="description" /></label>
        <div className="sm:col-span-3"><Button type="submit" disabled={busy}>Create subject</Button></div>
      </form>

      {msg && <p className="text-sm text-muted-foreground">{msg}</p>}

      <div className="space-y-3">
        {subjects.map((s) => (
          <SubjectEditor key={s.id} subject={s} all={subjects} outcomes={outcomes} onRun={run} busy={busy} />
        ))}
        {subjects.length === 0 && <p className="text-sm text-muted-foreground">No subjects yet.</p>}
      </div>
    </div>
  );
}

function SubjectEditor({
  subject,
  all,
  outcomes,
  onRun,
  busy,
}: {
  subject: SubjectRow;
  all: SubjectRow[];
  outcomes: { code: string; label: string }[];
  onRun: (fn: () => Promise<{ ok: boolean; error?: { message: string } }>) => Promise<void>;
  busy: boolean;
}) {
  const [rows, setRows] = useState<{ courseOutcome: string; programOutcomes: string[] }[]>(
    subject.outcomeMappingsJson ?? [{ courseOutcome: "", programOutcomes: [] }],
  );
  const [prereqs, setPrereqs] = useState<string[]>(subject.prerequisites.filter((p) => !p.isCorequisite).map((p) => p.prereqSubjectId));
  const [coreqs, setCoreqs] = useState<string[]>(subject.prerequisites.filter((p) => p.isCorequisite).map((p) => p.prereqSubjectId));

  const togglePo = (rowIdx: number, code: string) =>
    setRows((rs) => rs.map((r, i) => (i === rowIdx ? { ...r, programOutcomes: r.programOutcomes.includes(code) ? r.programOutcomes.filter((c) => c !== code) : [...r.programOutcomes, code] } : r)));

  return (
    <details className="rounded-md border p-3">
      <summary className="cursor-pointer text-sm font-medium">
        {subject.code} — {subject.title} ({subject.units}u, {subject.program}, Y{subject.yearLevel})
      </summary>
      <div className="mt-3 space-y-4">
        <div>
          <p className="mb-2 text-sm font-semibold">Course → Program outcome mapping</p>
          <div className="overflow-auto">
            <table className="text-sm">
              <thead>
                <tr>
                  <th className="p-1 text-left">Course outcome</th>
                  {outcomes.map((o) => (
                    <th key={o.code} className="p-1" title={o.label}>{o.code}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i}>
                    <td className="p-1">
                      <Input
                        value={row.courseOutcome}
                        onChange={(e) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, courseOutcome: e.target.value } : r)))}
                        placeholder="CO1: …"
                      />
                    </td>
                    {outcomes.map((o) => (
                      <td key={o.code} className="p-1 text-center">
                        <input type="checkbox" checked={row.programOutcomes.includes(o.code)} onChange={() => togglePo(i, o.code)} aria-label={`${o.code}`} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-2 flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setRows((rs) => [...rs, { courseOutcome: "", programOutcomes: [] }])}>Add course outcome</Button>
            <Button
              size="sm"
              disabled={busy}
              onClick={() => onRun(() => setOutcomeMappings(subject.id, rows.filter((r) => r.courseOutcome.trim() && r.programOutcomes.length > 0)))}
            >
              Save mappings
            </Button>
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-semibold">Prerequisites / corequisites</p>
          <PrereqPicker label="Prerequisites" all={all} excludeId={subject.id} selected={prereqs} onChange={setPrereqs} />
          <PrereqPicker label="Corequisites" all={all} excludeId={subject.id} selected={coreqs} onChange={setCoreqs} />
          <Button
            size="sm"
            className="mt-2"
            disabled={busy}
            onClick={() =>
              onRun(() =>
                setPrerequisites(subject.id, [
                  ...prereqs.map((id) => ({ prereqSubjectId: id, isCorequisite: false })),
                  ...coreqs.map((id) => ({ prereqSubjectId: id, isCorequisite: true })),
                ]),
              )
            }
          >
            Save prerequisites
          </Button>
        </div>
      </div>
    </details>
  );
}

function PrereqPicker({ label, all, excludeId, selected, onChange }: { label: string; all: SubjectRow[]; excludeId: string; selected: string[]; onChange: (ids: string[]) => void }) {
  return (
    <div className="mb-2">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="flex flex-wrap gap-2">
        {all.filter((s) => s.id !== excludeId).map((s) => (
          <label key={s.id} className="inline-flex items-center gap-1 text-sm">
            <input
              type="checkbox"
              checked={selected.includes(s.id)}
              onChange={() => onChange(selected.includes(s.id) ? selected.filter((x) => x !== s.id) : [...selected, s.id])}
            />
            {s.code}
          </label>
        ))}
      </div>
    </div>
  );
}
