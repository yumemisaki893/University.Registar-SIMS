"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { archiveCurriculum, cloneCurriculum, createCurriculum } from "@/lib/curriculum/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

export type CurriculumRow = {
  id: string; program: string; version: string; totalUnits: number; isActive: boolean;
  effectiveFrom: string; requirementCount: number;
  requirements: { id: string; subjectId: string | null; category: string; isRequired: boolean; minUnits: number | null; minGrade: string | null; minSubjects: number | null; notes: string | null }[];
};

export function CurriculaManager({ curricula, subjects }: { curricula: CurriculumRow[]; subjects: { id: string; code: string; title: string; program: string; units: number }[] }) {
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

  const selectCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";

  return (
    <div className="space-y-4">
      <form
        className="grid gap-3 rounded-md border p-4 sm:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          void run(() =>
            createCurriculum({
              program: String(fd.get("program")),
              version: String(fd.get("version")),
              effectiveFrom: new Date(String(fd.get("effectiveFrom"))).toISOString(),
              totalUnits: Number(fd.get("totalUnits")),
              residencyUnits: Number(fd.get("residencyUnits") || 30),
              gwaMinimum: Number(fd.get("gwaMinimum") || 3.0),
              requirements: [],
            }),
          );
        }}
      >
        <p className="font-semibold sm:col-span-3">Create curriculum</p>
        <label className="block space-y-1 text-sm">Program<Input name="program" required /></label>
        <label className="block space-y-1 text-sm">Version<Input name="version" required placeholder="2024-2025" /></label>
        <label className="block space-y-1 text-sm">Effective from<Input name="effectiveFrom" type="date" required /></label>
        <label className="block space-y-1 text-sm">Total units<Input name="totalUnits" type="number" min={1} required /></label>
        <label className="block space-y-1 text-sm">Residency units<Input name="residencyUnits" type="number" min={0} defaultValue={30} /></label>
        <label className="block space-y-1 text-sm">GWA minimum<Input name="gwaMinimum" type="number" step="0.01" defaultValue={3.0} /></label>
        <div className="sm:col-span-3"><Button type="submit" disabled={busy}>Create curriculum</Button></div>
      </form>

      {msg && <p className="text-sm text-muted-foreground">{msg}</p>}

      <div className="space-y-3">
        {curricula.map((c) => (
          <CurriculumEditor key={c.id} curriculum={c} subjects={subjects} onRun={run} busy={busy} onArchive={() => run(() => archiveCurriculum(c.id))} onClone={(v) => run(() => cloneCurriculum(c.id, v))} />
        ))}
        {curricula.length === 0 && <p className="text-sm text-muted-foreground">No curricula yet — the seed creates placeholders per program.</p>}
      </div>
      <p className="sr-only">{selectCls}</p>
    </div>
  );
}

function CurriculumEditor({
  curriculum,
  subjects,
  onRun,
  busy,
  onArchive,
  onClone,
}: {
  curriculum: CurriculumRow;
  subjects: { id: string; code: string; title: string; program: string; units: number }[];
  onRun: (fn: () => Promise<{ ok: boolean; error?: { message: string } }>) => Promise<void>;
  busy: boolean;
  onArchive: () => void;
  onClone: (version: string) => void;
}) {
  const router = useRouter();
  const [version, setVersion] = useState("");
  const [reqs, setReqs] = useState(curriculum.requirements);
  const [newSubjectId, setNewSubjectId] = useState("");
  const [newCategory, setNewCategory] = useState("MAJOR");

  const byCategory = new Map<string, typeof reqs>();
  for (const r of reqs) byCategory.set(r.category, [...(byCategory.get(r.category) ?? []), r]);

  return (
    <details className="rounded-md border p-3">
      <summary className="cursor-pointer text-sm font-medium">
        {curriculum.program} · v{curriculum.version} · {curriculum.totalUnits}u · {curriculum.requirementCount} requirements · {curriculum.isActive ? "active" : "archived"}
      </summary>
      <div className="mt-3 space-y-3">
        {[...byCategory.entries()].map(([cat, rows]) => (
          <div key={cat}>
            <p className="text-sm font-semibold">{cat.replace(/_/g, " ")}</p>
            <ul className="mt-1 space-y-1 text-sm">
              {rows.map((r) => {
                const subject = r.subjectId ? subjects.find((s) => s.id === r.subjectId) : null;
                return (
                  <li key={r.id} className="flex flex-wrap items-center gap-2">
                    <span>{subject ? `${subject.code} — ${subject.title}` : "Elective slot"}</span>
                    <span className="text-muted-foreground">
                      {r.isRequired ? "required" : "optional"}
                      {r.minUnits ? ` · min ${r.minUnits}u` : ""}
                      {r.minSubjects ? ` · min ${r.minSubjects} subjects` : ""}
                      {r.minGrade ? ` · min grade ${r.minGrade}` : ""}
                    </span>
                    <Button size="sm" variant="ghost" onClick={() => setReqs((rs) => rs.filter((x) => x.id !== r.id))}>Remove</Button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        <div className="flex flex-wrap items-end gap-2">
          <label className="block space-y-1 text-sm">Subject
            <select className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" value={newSubjectId} onChange={(e) => setNewSubjectId(e.target.value)}>
              <option value="">(elective slot)</option>
              {subjects.filter((s) => s.program === curriculum.program).map((s) => <option key={s.id} value={s.id}>{s.code} — {s.title}</option>)}
            </select>
          </label>
          <label className="block space-y-1 text-sm">Category
            <select className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" value={newCategory} onChange={(e) => setNewCategory(e.target.value)}>
              {["GENERAL_EDUCATION", "MAJOR", "ELECTIVE", "PE", "NSTP", "INTERNSHIP", "THESIS"].map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setReqs((rs) => [
                ...rs,
                { id: `new-${Date.now()}`, subjectId: newSubjectId || null, category: newCategory, isRequired: true, minUnits: newSubjectId ? null : 9, minGrade: newSubjectId ? "3.0" : null, minSubjects: newSubjectId ? null : 3, notes: null },
              ])
            }
          >
            Add requirement
          </Button>
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              onRun(() =>
                import("@/lib/curriculum/actions").then((m) =>
                  m.updateCurriculum(curriculum.id, {
                    requirements: reqs.map((r) => ({
                      subjectId: r.subjectId ?? undefined,
                      category: r.category,
                      isRequired: r.isRequired,
                      minUnits: r.minUnits ?? undefined,
                      minGrade: r.minGrade ?? undefined,
                      minSubjects: r.minSubjects ?? undefined,
                      notes: r.notes ?? undefined,
                    })),
                  }),
                ),
              )
            }
          >
            Save requirements
          </Button>
        </div>
        <div className="flex flex-wrap items-end gap-2 border-t pt-3">
          <label className="block space-y-1 text-sm">Clone as version<Input value={version} onChange={(e) => setVersion(e.target.value)} placeholder="2026" /></label>
          <Button size="sm" variant="outline" disabled={busy || !version.trim()} onClick={() => onClone(version.trim())}>Clone curriculum</Button>
          <Button size="sm" variant="ghost" disabled={busy || !curriculum.isActive} onClick={() => onArchive()}>Archive</Button>
          <span className="text-xs text-muted-foreground">Full curriculum field edits: use clone for new versions (curricula are effectively immutable once enrolled students reference them).</span>
        </div>
      </div>
    </details>
  );
}
