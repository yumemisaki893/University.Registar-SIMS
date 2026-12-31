"use client";

import { useGovRun } from "@/components/governance/forms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createCampusSenior, deactivateCampus, reactivateCampus,
  createDepartment, createSubDepartment, deactivateDepartment, reactivateDepartment,
  createProgramSenior, deactivateProgram, reactivateProgram,
  createSubjectSenior, deactivateSubject, reactivateSubject,
} from "@/lib/governance/structure";

const selectCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";
const str = (fd: FormData, k: string) => { const v = String(fd.get(k) ?? "").trim(); return v || undefined; };
const num = (fd: FormData, k: string) => { const v = fd.get(k); return v === null || v === "" ? undefined : Number(v); };

function F({ children, label }: { children: React.ReactNode; label: string }) {
  return <label className="block space-y-1 text-sm">{label}{children}</label>;
}

export function CampusForm() {
  const { run, msg } = useGovRun();
  return (
    <form className="space-y-3 rounded-md border p-3" action={async (fd) => {
      await run("Campus added", () => createCampusSenior({
        code: str(fd, "code"), name: str(fd, "name"), region: str(fd, "region"),
        address: str(fd, "address"), city: str(fd, "city"), province: str(fd, "province"),
        contactEmail: str(fd, "contactEmail"), contactPhone: str(fd, "contactPhone"),
        isMain: fd.get("isMain") === "on",
      }));
    }}>
      <p className="text-sm font-medium">Add campus (SENIOR_ADMIN)</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <F label="Code"><Input name="code" required placeholder="MAIN" /></F>
        <F label="Name"><Input name="name" required placeholder="Main Campus" /></F>
        <F label="Region"><Input name="region" required placeholder="Region IV-A" /></F>
        <F label="City"><Input name="city" /></F>
        <F label="Address"><Input name="address" /></F>
        <F label="Contact email"><Input name="contactEmail" type="email" /></F>
        <F label="Contact phone"><Input name="contactPhone" /></F>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isMain" className="h-4 w-4" /> Main campus</label>
      </div>
      <Button type="submit">Add campus</Button>
      {msg && <p className="text-xs text-muted-foreground">{msg}</p>}
    </form>
  );
}

export function DepartmentForm({ campuses, parents }: {
  campuses: Array<{ id: string; code: string }>;
  parents: Array<{ id: string; code: string; name: string }>;
}) {
  const { run, msg } = useGovRun();
  return (
    <form className="space-y-3 rounded-md border p-3" action={async (fd) => {
      const kind = String(fd.get("kind") ?? "COLLEGE");
      const payload = {
        code: str(fd, "code"), name: str(fd, "name"), shortName: str(fd, "shortName"),
        campusId: str(fd, "campusId"), contactEmail: str(fd, "contactEmail"),
        contactPhone: str(fd, "contactPhone"), officeLocation: str(fd, "officeLocation"),
        headId: str(fd, "headId"), reason: str(fd, "reason"),
      };
      if (kind === "DEPARTMENT") {
        await run("Department added", () => createSubDepartment({ ...payload, parentCollegeId: str(fd, "parentCollegeId") }));
      } else {
        await run("College added", () => createDepartment(payload));
      }
    }}>
      <p className="text-sm font-medium">Add college / department (SENIOR_ADMIN)</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <F label="Type">
          <select name="kind" className={selectCls} defaultValue="COLLEGE">
            <option value="COLLEGE">College (top-level)</option>
            <option value="DEPARTMENT">Department (under a college)</option>
          </select>
        </F>
        <F label="Parent college (for departments)">
          <select name="parentCollegeId" className={selectCls}>
            <option value="">— none —</option>
            {parents.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
          </select>
        </F>
        <F label="Code"><Input name="code" required placeholder="CEA" /></F>
        <F label="Name"><Input name="name" required placeholder="College of Engineering" /></F>
        <F label="Campus">
          <select name="campusId" className={selectCls} required>
            {campuses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
          </select>
        </F>
        <F label="Reason (min 5 chars)"><Input name="reason" required minLength={5} /></F>
      </div>
      <Button type="submit">Add</Button>
      {msg && <p className="text-xs text-muted-foreground">{msg}</p>}
    </form>
  );
}

export function ProgramForm2({ departments }: { departments: Array<{ id: string; code: string }> }) {
  const { run, msg } = useGovRun();
  return (
    <form className="space-y-3 rounded-md border p-3" action={async (fd) => {
      await run("Program added", () => createProgramSenior({
        code: str(fd, "code"), name: str(fd, "name"),
        departmentId: str(fd, "departmentId"), degreeType: str(fd, "degreeType"),
      }));
    }}>
      <p className="text-sm font-medium">Add program / course of study (SENIOR_ADMIN)</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <F label="Code"><Input name="code" required placeholder="BSCE" /></F>
        <F label="Name"><Input name="name" required placeholder="BS in Civil Engineering" /></F>
        <F label="Department">
          <select name="departmentId" className={selectCls} required>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}
          </select>
        </F>
        <F label="Degree type"><Input name="degreeType" placeholder="Bachelor of Science" /></F>
      </div>
      <Button type="submit">Add program</Button>
      {msg && <p className="text-xs text-muted-foreground">{msg}</p>}
    </form>
  );
}

export function SubjectForm() {
  const { run, msg } = useGovRun();
  return (
    <form className="space-y-3 rounded-md border p-3" action={async (fd) => {
      await run("Subject added", () => createSubjectSenior({
        code: str(fd, "code"), title: str(fd, "title"), description: str(fd, "description"),
        units: num(fd, "units"), lectureHours: num(fd, "lectureHours"), labHours: num(fd, "labHours"),
        program: str(fd, "program"), curriculumVersion: str(fd, "curriculumVersion"),
        yearLevel: num(fd, "yearLevel"), termOffered: str(fd, "termOffered"),
      }));
    }}>
      <p className="text-sm font-medium">Add subject / course (SENIOR_ADMIN)</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <F label="Code"><Input name="code" required placeholder="CE 101" /></F>
        <F label="Title"><Input name="title" required placeholder="Statics" /></F>
        <F label="Units"><Input name="units" type="number" required min={1} max={12} /></F>
        <F label="Lecture hours"><Input name="lectureHours" type="number" min={0} defaultValue={0} /></F>
        <F label="Lab hours"><Input name="labHours" type="number" min={0} defaultValue={0} /></F>
        <F label="Program"><Input name="program" required placeholder="BSCE" /></F>
        <F label="Curriculum version"><Input name="curriculumVersion" required placeholder="2024" /></F>
        <F label="Year level"><Input name="yearLevel" type="number" required min={1} max={6} /></F>
        <F label="Term offered">
          <select name="termOffered" className={selectCls} defaultValue="BOTH">
            <option value="FIRST">First</option><option value="SECOND">Second</option>
            <option value="SUMMER">Summer</option><option value="BOTH">Both</option>
          </select>
        </F>
      </div>
      <Button type="submit">Add subject</Button>
      {msg && <p className="text-xs text-muted-foreground">{msg}</p>}
    </form>
  );
}

export function ToggleButton({ kind, id, isActive, label }: { kind: "campus" | "department" | "program" | "subject"; id: string; isActive: boolean; label: string }) {
  const { run, msg } = useGovRun();
  const act = () => {
    if (kind === "campus") return isActive ? deactivateCampus(id) : reactivateCampus(id);
    if (kind === "department") return isActive ? deactivateDepartment(id, "Removed by SENIOR_ADMIN") : reactivateDepartment(id);
    if (kind === "program") return isActive ? deactivateProgram(id) : reactivateProgram(id);
    return isActive ? deactivateSubject(id) : reactivateSubject(id);
  };
  return (
    <span className="inline-flex items-center gap-2">
      <Button size="sm" variant="outline" onClick={() => void run(isActive ? `${label} removed` : `${label} restored`, act)}>
        {isActive ? "Remove" : "Restore"}
      </Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}
