"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createAttendanceSession, recordAttendance } from "@/lib/attendance/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

export type SessionRow = { id: string; date: string; type: string; topic: string | null; start: string; end: string };
export type RosterRow = { studentId: string; enrollmentId: string; name: string; studentNumber: string };
export type SummaryRow = { studentId: string; name: string; present: number; absent: number; late: number; excused: number; percent: number | null; minimumPercent: number | null; compliant: boolean | null };

const STATUSES = ["PRESENT", "ABSENT", "LATE", "EXCUSED", "INCOMPLETE"] as const;

export function AttendanceWorkspace({ sectionId, roster, initialSessions, summary, locked }: { sectionId: string; roster: RosterRow[]; initialSessions: SessionRow[]; summary: SummaryRow[]; locked: boolean }) {
  const router = useRouter();
  const [sessions, setSessions] = useState(initialSessions);
  const [activeSession, setActiveSession] = useState<string | null>(null);
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const selectCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";

  async function onCreate(formData: FormData) {
    setBusy(true);
    setMsg(null);
    const date = String(formData.get("sessionDate"));
    const start = String(formData.get("startTime"));
    const end = String(formData.get("endTime"));
    const res = await createAttendanceSession({
      sectionId,
      sessionDate: new Date(`${date}T00:00:00`).toISOString(),
      sessionType: String(formData.get("sessionType")),
      startTime: new Date(`${date}T${start}:00`).toISOString(),
      endTime: new Date(`${date}T${end}:00`).toISOString(),
      topic: String(formData.get("topic") || "") || undefined,
    });
    setBusy(false);
    if (!res.ok) return setMsg(res.error.message);
    setSessions((ss) => [...ss, { id: res.data.id, date, type: String(formData.get("sessionType")), topic: String(formData.get("topic") || "") || null, start, end }]);
    setActiveSession(res.data.id);
    // Default: all PRESENT (flip exceptions after).
    setMarks(Object.fromEntries(roster.map((r) => [r.studentId, "PRESENT"])));
    router.refresh();
  }

  async function onSave() {
    if (!activeSession) return;
    setBusy(true);
    setMsg(null);
    const records = roster.map((r) => ({ studentId: r.studentId, status: marks[r.studentId] ?? "ABSENT" }));
    const res = await recordAttendance(activeSession, records);
    setBusy(false);
    setMsg(res.ok ? `Saved ${res.data.saved} attendance record(s).` : res.error.message);
    if (res.ok) router.refresh();
  }

  return (
    <div className="space-y-4">
      {msg && <p role="alert" className="text-sm text-muted-foreground">{msg}</p>}
      {!locked && (
        <form action={onCreate} className="grid gap-2 rounded-md border p-3 sm:grid-cols-6">
          <p className="font-semibold sm:col-span-6">New session</p>
          <label className="block space-y-1 text-sm">Date<Input name="sessionDate" type="date" required /></label>
          <label className="block space-y-1 text-sm">Type<select name="sessionType" className={selectCls} defaultValue="REGULAR"><option>REGULAR</option><option>MAKEUP</option><option>EXAM</option><option>LAB</option><option>FIELD_TRIP</option><option>ONLINE</option></select></label>
          <label className="block space-y-1 text-sm">Start<Input name="startTime" type="time" required /></label>
          <label className="block space-y-1 text-sm">End<Input name="endTime" type="time" required /></label>
          <label className="block space-y-1 text-sm sm:col-span-2">Topic<Input name="topic" /></label>
          <div className="sm:col-span-6"><Button type="submit" size="sm" disabled={busy}>Create session & take attendance</Button></div>
        </form>
      )}

      <div className="flex flex-wrap gap-1">
        {sessions.map((s) => (
          <button key={s.id} type="button" onClick={() => { setActiveSession(s.id); setMarks((m) => ({ ...Object.fromEntries(roster.map((r) => [r.studentId, "PRESENT"])), ...m })); }}
            className={`rounded-md border px-2 py-1 text-sm ${activeSession === s.id ? "bg-primary text-primary-foreground" : ""}`}>
            {s.date} · {s.type}
          </button>
        ))}
        {sessions.length === 0 && <p className="text-sm text-muted-foreground">No sessions yet.</p>}
      </div>

      {activeSession && (
        <div className="space-y-2 rounded-md border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-medium">Roster — flip exceptions from PRESENT, then save.</p>
            <Button size="sm" variant="outline" onClick={() => setMarks(Object.fromEntries(roster.map((r) => [r.studentId, "PRESENT"])))}>All present</Button>
            <Button size="sm" className="ml-auto" disabled={busy || locked} onClick={onSave}>{busy ? "Saving…" : "Save attendance"}</Button>
          </div>
          <div className="overflow-auto rounded-md border">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Student</th><th className="p-2">Status</th></tr></thead>
              <tbody>
                {roster.map((r) => (
                  <tr key={r.enrollmentId} className="border-b last:border-0">
                    <td className="p-2">{r.name} <span className="text-muted-foreground">({r.studentNumber})</span></td>
                    <td className="p-2">
                      <select
                        aria-label={`Attendance for ${r.name}`}
                        className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
                        value={marks[r.studentId] ?? "PRESENT"}
                        disabled={locked}
                        onChange={(e) => setMarks((m) => ({ ...m, [r.studentId]: e.target.value }))}
                      >
                        {STATUSES.map((s) => <option key={s}>{s}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Student</th><th className="p-2">Present</th><th className="p-2">Late</th><th className="p-2">Absent</th><th className="p-2">Excused</th><th className="p-2">%</th><th className="p-2">Compliance</th></tr></thead>
          <tbody>
            {summary.map((s) => (
              <tr key={s.studentId} className="border-b last:border-0">
                <td className="p-2">{s.name}</td><td className="p-2">{s.present}</td><td className="p-2">{s.late}</td><td className="p-2">{s.absent}</td><td className="p-2">{s.excused}</td>
                <td className="p-2">{s.percent === null ? "—" : `${s.percent}%`}</td>
                <td className="p-2">{s.compliant === null ? "—" : s.compliant ? <Badge>compliant</Badge> : <Badge variant="destructive">below {s.minimumPercent}%</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
