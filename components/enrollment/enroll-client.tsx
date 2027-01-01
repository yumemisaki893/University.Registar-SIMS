"use client";

import { useEffect, useMemo, useOptimistic, useState, useTransition } from "react";
import { enrollStudent, applyScheduleOption } from "@/lib/enrollment/actions";
import { generateScheduleOptions, type ScheduleOption } from "@/lib/enrollment/schedule-options";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  detectDuplicateSubject,
  detectPrerequisiteGaps,
  detectScheduleConflict,
  detectUnitOverload,
  gradePassed,
  type ScheduleSlotLike,
} from "@/lib/enrollment/conflicts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ArrowRight, BadgeCheck, BookOpen, CalendarCheck, Check, ClipboardList, Send, X, type LucideIcon } from "lucide-react";

export type EnrollableSection = {
  sectionId: string;
  subjectId: string;
  code: string;
  title: string;
  units: number;
  program: string;
  yearLevel: number;
  termOffered: string;
  sectionCode: string;
  instructor: string | null;
  room: string | null;
  schedule: ScheduleSlotLike[];
  seatsLeft: number;
  capacity: number;
  prerequisites: { prereqSubjectId: string; prereqSubjectCode: string; minGrade: string | null; isCorequisite: boolean }[];
};

type FlowStep = {
  icon: LucideIcon;
  title: string;
  detail: string;
  state: "done" | "current" | "upcoming" | "blocked";
};

/**
 * Enrollment process flowchart — mirrors the live state of this page:
 * window → pick subjects → review units → confirm → enrolled.
 */
export function EnrollFlowchart({
  windowInfo,
  cartCount,
  totalUnits,
  existingCount,
  justEnrolled,
  blockedReason,
  title,
  note,
}: {
  windowInfo: { open: boolean; closesAt: string | null; maxUnits: number; minUnits: number; allowOverload: boolean; overloadMaxUnits: number | null };
  cartCount: number;
  totalUnits: number;
  existingCount: number;
  justEnrolled: boolean;
  /** Overrides step 1's detail when enrollment cannot start yet (no term / not linked). */
  blockedReason?: string;
  /** Registrar/ICT-managed heading (falls back to "Enrollment process"). */
  title?: string | null;
  /** Registrar/ICT-managed guidance note shown under the heading. */
  note?: string | null;
}) {
  const effectiveMax = windowInfo.allowOverload && windowInfo.overloadMaxUnits ? windowInfo.overloadMaxUnits : windowInfo.maxUnits;
  const unitsOk = totalUnits > 0 && totalUnits <= effectiveMax && (windowInfo.minUnits <= 0 || totalUnits >= windowInfo.minUnits);
  const enrolled = justEnrolled || existingCount > 0;

  const steps: FlowStep[] = [
    {
      icon: CalendarCheck,
      title: "Check window",
      detail: windowInfo.open
        ? windowInfo.closesAt
          ? `Open · closes ${windowInfo.closesAt.slice(0, 10)}`
          : "Enrollment is open"
        : (blockedReason ?? "Window is not open"),
      state: windowInfo.open ? "done" : "blocked",
    },
    {
      icon: BookOpen,
      title: "Pick subjects",
      detail: cartCount > 0 ? `${cartCount} in cart` : "Browse & add sections",
      state: justEnrolled || cartCount > 0 ? "done" : windowInfo.open ? "current" : "upcoming",
    },
    {
      icon: ClipboardList,
      title: "Review cart",
      detail:
        cartCount === 0
          ? `Aim for ${windowInfo.minUnits}–${effectiveMax} units`
          : totalUnits > effectiveMax
            ? `${totalUnits} units — over the ${effectiveMax}-unit limit`
            : windowInfo.minUnits > 0 && totalUnits < windowInfo.minUnits
              ? `${totalUnits} units — below ${windowInfo.minUnits}-unit minimum`
              : `${totalUnits} units — within limits`,
      state: justEnrolled ? "done" : cartCount > 0 ? (unitsOk ? "done" : "current") : "upcoming",
    },
    {
      icon: Send,
      title: "Confirm enrollment",
      detail: justEnrolled ? "Confirmed below" : cartCount > 0 && unitsOk && windowInfo.open ? "Ready when you are" : "Confirm in the cart panel",
      state: justEnrolled ? "done" : cartCount > 0 && unitsOk && windowInfo.open ? "current" : "upcoming",
    },
    {
      icon: BadgeCheck,
      title: "Enrolled",
      detail: justEnrolled ? "Enrollment complete" : existingCount > 0 ? `${existingCount} subject(s) enrolled` : "Receipt appears here",
      state: enrolled ? "done" : "upcoming",
    },
  ];

  const doneCount = steps.filter((s) => s.state === "done").length;
  const pct = Math.round((doneCount / steps.length) * 100);

  return (
    <section aria-label="Enrollment progress" className="rounded-md border p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">{title?.trim() ? title : "Enrollment process"}</h2>
        <span className="text-xs text-muted-foreground" aria-live="polite">
          {pct}% complete
        </span>
      </div>
      {note?.trim() && <p className="-mt-2 mb-3 text-xs text-muted-foreground">{note}</p>}
      <div
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Enrollment progress"
        className="mb-4 h-2 overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${pct}%` }} />
      </div>
      <ol className="flex flex-col gap-3 md:flex-row md:items-start md:gap-0">
        {steps.map((step, i) => {
          const Icon = step.icon;
          const circle =
            step.state === "done"
              ? "bg-emerald-600 text-white"
              : step.state === "current"
                ? "bg-primary text-primary-foreground ring-4 ring-primary/20"
                : step.state === "blocked"
                  ? "bg-destructive text-white"
                  : "bg-muted text-muted-foreground";
          return (
            <li key={step.title} className="relative flex items-start gap-3 md:min-w-0 md:flex-1 md:flex-col md:items-center md:text-center">
              {i > 0 && (
                <ArrowRight
                  aria-hidden
                  className="absolute -left-2 top-3.5 hidden size-4 text-muted-foreground md:block"
                />
              )}
              <span className={`relative flex size-11 shrink-0 items-center justify-center rounded-full ${circle}`}>
                {step.state === "done" ? <Check aria-hidden className="size-5" /> : step.state === "blocked" ? <X aria-hidden className="size-5" /> : <Icon aria-hidden className="size-5" />}
              </span>
              <span className="min-w-0 md:mt-2 md:px-1">
                <span
                  className={`block text-sm ${step.state === "current" ? "font-semibold" : "font-medium"}`}
                  aria-current={step.state === "current" ? "step" : undefined}
                >
                  {i + 1}. {step.title}
                </span>
                <span className={`block text-xs ${step.state === "blocked" ? "text-destructive" : "text-muted-foreground"}`}>{step.detail}</span>
              </span>
              {i < steps.length - 1 && <ArrowRight aria-hidden className="mt-3 size-4 shrink-0 rotate-90 text-muted-foreground md:hidden" />}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export type CompletedSubject = { subjectId: string; subjectCode: string; grade: string | null };
export type ExistingEnrollment = { sectionId: string; subjectId: string; subjectCode: string; units: number; schedule: ScheduleSlotLike[] };

type CartState = string[];

export function EnrollClient({
  studentId,
  termId,
  termLabel,
  windowInfo,
  sections,
  completed,
  existing,
  canManageFlowchart,
  flowchartSettings,
}: {
  studentId: string;
  termId: string;
  termLabel: string;
  windowInfo: { open: boolean; closesAt: string | null; maxUnits: number; minUnits: number; allowOverload: boolean; overloadMaxUnits: number | null };
  sections: EnrollableSection[];
  completed: CompletedSubject[];
  existing: ExistingEnrollment[];
  canManageFlowchart: boolean;
  flowchartSettings: { enabled: boolean; title: string | null; note: string | null } | null;
}) {
  const storageKey = `enroll-cart-${termId}`;
  const [cart, setCart] = useState<CartState>([]);
  const [optimisticCart, addOptimistic] = useOptimistic(cart, (state: CartState, action: { type: "add" | "remove"; id: string }) =>
    action.type === "add" ? [...state, action.id] : state.filter((id) => id !== action.id),
  );
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<string[] | null>(null);
  const [justEnrolledIds, setJustEnrolledIds] = useState<string[]>([]);
  const [applyingOptionId, setApplyingOptionId] = useState<string | null>(null);
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const [query, setQuery] = useState("");
  const [program, setProgram] = useState("");
  const [yearLevel, setYearLevel] = useState("");
  const [termOffered, setTermOffered] = useState("");
  // Restore cart from sessionStorage (chosen over DB EnrollmentCart — see PHASE3_ENROLLMENT.md).
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(storageKey);
      // Hydration-safe one-time restore from client storage.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw) setCart(JSON.parse(raw) as string[]);
    } catch {
      /* storage unavailable */
    }
  }, [storageKey]);

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(cart));
    } catch {
      /* ignore */
    }
  }, [cart, storageKey]);

  const byId = useMemo(() => new Map(sections.map((s) => [s.sectionId, s])), [sections]);
  const programs = useMemo(() => [...new Set(sections.map((s) => s.program))].sort(), [sections]);
  const existingUnits = existing.reduce((n, e) => n + e.units, 0);
  const cartSections = optimisticCart.map((id) => byId.get(id)).filter(Boolean) as EnrollableSection[];
  const cartUnits = cartSections.reduce((n, s) => n + s.units, 0);

  function prereqGapFor(section: EnrollableSection) {
    const gaps = detectPrerequisiteGaps(
      completed,
      section.prerequisites.map((p) => ({ ...p, subjectCode: section.code })),
    );
    return gaps.issues.filter((i) => i.kind === "PREREQUISITE_UNMET");
  }

  function conflictFor(section: EnrollableSection) {
    const cand = { subjectId: section.subjectId, subjectCode: section.code, schedule: section.schedule };
    const others = [
      ...cartSections.map((s) => ({ subjectId: s.subjectId, subjectCode: s.code, schedule: s.schedule })),
      ...existing.map((e) => ({ subjectId: e.subjectId, subjectCode: e.subjectCode, schedule: e.schedule })),
    ];
    const sched = detectScheduleConflict([cand], others);
    const dup = detectDuplicateSubject(
      [{ subjectId: section.subjectId, subjectCode: section.code }],
      [...cartSections.map((s) => s.subjectId), ...existing.map((e) => e.subjectId)],
    );
    return { sched: sched.issues, dup: dup.issues };
  }

  function addReason(section: EnrollableSection): string | null {
    if (!windowInfo.open) return "Window closed";
    if (section.seatsLeft <= 0) return "Full";
    if (cart.includes(section.sectionId)) return "In cart";
    if (existing.some((e) => e.sectionId === section.sectionId)) return "Enrolled";
    const gaps = prereqGapFor(section);
    const blocking = gaps.filter((g) => !(g.kind === "PREREQUISITE_UNMET" && g.isCorequisite));
    if (blocking.length > 0) return `Needs ${blocking[0]!.kind === "PREREQUISITE_UNMET" ? blocking[0]!.missingPrereqCode : "prerequisite"}`;
    const { sched, dup } = conflictFor(section);
    if (dup.length > 0) return "Duplicate subject";
    if (sched.length > 0) return "Schedule conflict";
    const cap = windowInfo.maxUnits;
    if (!detectUnitOverload(section.units, existingUnits + cartUnits, cap).ok) {
      const retryCap = windowInfo.allowOverload && windowInfo.overloadMaxUnits ? windowInfo.overloadMaxUnits : cap;
      if (!detectUnitOverload(section.units, existingUnits + cartUnits, retryCap).ok) return "Unit overload";
    }
    return null;
  }

  function toggle(section: EnrollableSection) {
    startTransition(async () => {
      if (cart.includes(section.sectionId)) {
        addOptimistic({ type: "remove", id: section.sectionId });
        setCart((c) => c.filter((id) => id !== section.sectionId));
      } else {
        addOptimistic({ type: "add", id: section.sectionId });
        setCart((c) => [...c, section.sectionId]);
      }
    });
  }

  async function confirm() {
    setError(null);
    startTransition(async () => {
      const res = await enrollStudent({ studentId, sectionIds: cart, termId });
      if (!res.ok) {
        setReceipt(null);
        setError(`${res.error.code}: ${res.error.message}`);
        return;
      }
      const enrolled = res.data.enrollments as { subjectCode: string; sectionId: string }[];
      setReceipt(enrolled.map((e) => `${e.subjectCode} (${byId.get(e.sectionId)?.sectionCode ?? ""})`));
      setJustEnrolledIds(enrolled.map((e) => e.sectionId));
      setCart([]);
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        /* ignore */
      }
    });
  }

  const intendedSubjectIds = [
    ...new Set<string>([
      ...existing.map((e) => e.subjectId),
      ...justEnrolledIds.map((id) => byId.get(id)?.subjectId).filter((v): v is string => Boolean(v)),
      ...cartSections.map((s) => s.subjectId),
    ]),
  ];

  const scheduleOptions: ScheduleOption[] = (() => {
    if (intendedSubjectIds.length === 0) return [];
    const subjects = intendedSubjectIds
      .map((subjectId) => ({
        subjectId,
        subjectCode:
          sections.find((s) => s.subjectId === subjectId)?.code ??
          existing.find((e) => e.subjectId === subjectId)?.subjectCode ??
          subjectId,
        sections: sections
          .filter((s) => s.subjectId === subjectId)
          .map((s) => ({
            sectionId: s.sectionId,
            subjectId: s.subjectId,
            subjectCode: s.code,
            sectionCode: s.sectionCode,
            instructor: s.instructor,
            room: s.room,
            units: s.units,
            // A seat held by this student's own confirmed enrollment still counts as available to them.
            seatsLeft: s.seatsLeft + (justEnrolledIds.includes(s.sectionId) ? 1 : 0),
            schedule: s.schedule,
          })),
      }))
      .filter((s) => s.sections.length > 0);
    return generateScheduleOptions(subjects, {
      minUnits: windowInfo.minUnits,
      maxUnits: windowInfo.maxUnits,
      allowOverload: windowInfo.allowOverload,
      overloadMaxUnits: windowInfo.overloadMaxUnits,
    });
  })();

  const enrollmentDone = justEnrolledIds.length > 0 || existing.length > 0;

  async function chooseSchedule(option: ScheduleOption) {
    setApplyingOptionId(option.id);
    const res = await applyScheduleOption({ studentId, termId, sectionIds: option.sections.map((s) => s.sectionId) });
    setApplyingOptionId(null);
    if (!res.ok) {
      toast.error(res.error.message);
      return;
    }
    setJustEnrolledIds(option.sections.map((s) => s.sectionId));
    toast.success("Schedule finalized by Registrar choice");
    router.refresh();
  }

  const filtered = sections.filter(
    (s) =>
      (!query || `${s.code} ${s.title}`.toLowerCase().includes(query.toLowerCase())) &&
      (!program || s.program === program) &&
      (!yearLevel || s.yearLevel === Number(yearLevel)) &&
      (!termOffered || s.termOffered === termOffered || s.termOffered === "BOTH"),
  );

  const selectCls =
    "h-9 rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

  return (
    <div className="space-y-4">
      {(!flowchartSettings || flowchartSettings.enabled || canManageFlowchart) && (
        <EnrollFlowchart
          windowInfo={windowInfo}
          cartCount={cart.length}
          totalUnits={existingUnits + cartUnits}
          existingCount={existing.length}
          justEnrolled={receipt !== null}
          title={flowchartSettings?.title}
          note={flowchartSettings?.note}
        />
      )}
      {enrollmentDone && (
        <section aria-label="Schedule options" className="space-y-3 rounded-md border p-4">
          <div>
            <h2 className="text-sm font-semibold">Schedule options</h2>
            <p className="text-xs text-muted-foreground">
              {canManageFlowchart
                ? "Conflict-free schedules generated for this enrollment. Choose the final schedule — it replaces the current selections."
                : "Possible schedules for your enrollment. Registrar staff will choose the final schedule."}
            </p>
          </div>
          {scheduleOptions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No conflict-free schedule options available for the enrolled subjects.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {scheduleOptions.map((option) => (
                <article key={option.id} className="space-y-2 rounded-md border bg-background p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={option.kind === "REGULAR" ? "default" : "warning"}>{option.kind}</Badge>
                    <span className="text-sm font-medium">{option.totalUnits} units</span>
                    <span className="text-xs text-muted-foreground">Option {option.id.replace("opt-", "")}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">{option.note}</p>
                  <ul className="space-y-1 text-sm">
                    {option.sections.map((s) => (
                      <li key={s.sectionId} className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-medium">
                          {s.subjectCode} {s.sectionCode}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {s.schedule.map((slot, i) => (
                            <span key={i} className="mr-1">
                              {slot.day} {slot.start}–{slot.end}
                            </span>
                          ))}
                          · {s.room ?? "TBA"} · {s.units}u
                        </span>
                      </li>
                    ))}
                  </ul>
                  {option.droppedSubjectCode && (
                    <p className="text-xs text-destructive">Deferred: {option.droppedSubjectCode}</p>
                  )}
                  {canManageFlowchart && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={applyingOptionId !== null}
                      onClick={() => void chooseSchedule(option)}
                    >
                      {applyingOptionId === option.id ? "Applying…" : "Choose this schedule"}
                    </Button>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search code or title…" className="w-56" aria-label="Search subjects" />
          <select aria-label="Program" className={selectCls} value={program} onChange={(e) => setProgram(e.target.value)}>
            <option value="">All programs</option>
            {programs.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select aria-label="Year level" className={selectCls} value={yearLevel} onChange={(e) => setYearLevel(e.target.value)}>
            <option value="">All years</option>
            {[1, 2, 3, 4, 5, 6].map((y) => <option key={y} value={y}>Year {y}</option>)}
          </select>
          <select aria-label="Term offered" className={selectCls} value={termOffered} onChange={(e) => setTermOffered(e.target.value)}>
            <option value="">Any term</option>
            <option value="FIRST">First</option>
            <option value="SECOND">Second</option>
            <option value="SUMMER">Summer</option>
          </select>
        </div>

        <div className="space-y-2">
          {filtered.map((s) => {
            const reason = addReason(s);
            const inCart = cart.includes(s.sectionId);
            return (
              <div key={s.sectionId} className="flex flex-wrap items-start gap-3 rounded-md border p-3">
                <div className="min-w-48 flex-1">
                  <p className="text-sm font-medium">
                    {s.code} — {s.title} <Badge variant="secondary">{s.units} units</Badge>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Section {s.sectionCode} · {s.instructor ?? "TBA"} · {s.room ?? "TBA"} · {s.seatsLeft} seat(s) left
                  </p>
                  <span className="mt-1 flex flex-wrap gap-1">
                    {s.schedule.map((slot, i) => (
                      <Badge key={i} variant="outline">{slot.day} {slot.start}–{slot.end}</Badge>
                    ))}
                    {s.prerequisites.map((p, i) => {
                      const met = completed.some((c) => c.subjectId === p.prereqSubjectId && gradePassed(c.grade, p.minGrade));
                      return (
                        <Badge key={i} variant={met ? "secondary" : "destructive"}>
                          {p.isCorequisite ? "Coreq: " : "Prereq: "}{p.prereqSubjectCode}{p.minGrade ? ` (${p.minGrade})` : ""}
                        </Badge>
                      );
                    })}
                  </span>
                </div>
                <Button size="sm" variant={inCart ? "outline" : "default"} disabled={!inCart && !!reason} onClick={() => toggle(s)}>
                  {inCart ? "Remove" : reason ?? "Add to cart"}
                </Button>
              </div>
            );
          })}
          {filtered.length === 0 && <p className="text-sm text-muted-foreground">No sections match your filters.</p>}
        </div>
      </div>

      <aside className="space-y-3 self-start rounded-md border p-4 lg:sticky lg:top-4">
        <p className="font-semibold">Cart — {termLabel}</p>
        <p className="text-sm text-muted-foreground">
          Units: {existingUnits + cartUnits} / {windowInfo.maxUnits}
          {windowInfo.minUnits > 0 && <> (min {windowInfo.minUnits} recommended)</>}
        </p>
        {cartSections.length === 0 ? (
          <p className="text-sm text-muted-foreground">No sections selected.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {cartSections.map((s) => (
              <li key={s.sectionId} className="flex items-center justify-between gap-2">
                <span>{s.code} {s.sectionCode} <Badge variant="outline">{s.units}u</Badge></span>
                <Button size="sm" variant="ghost" onClick={() => toggle(s)}>Remove</Button>
              </li>
            ))}
          </ul>
        )}
        {error && (
          <p role="alert" className="rounded-md bg-destructive/10 px-2 py-1 text-sm text-destructive">{error}</p>
        )}
        {receipt && (
          <div role="status" className="rounded-md bg-green-50 px-2 py-1 text-sm text-green-800 dark:bg-green-950 dark:text-green-300">
            Enrolled: {receipt.join(", ")}
          </div>
        )}
        <Button className="w-full" disabled={!windowInfo.open || cart.length === 0 || pending} onClick={confirm}>
          {pending ? "Confirming…" : "Confirm enrollment"}
        </Button>
        {!windowInfo.open && <p className="text-xs text-muted-foreground">Enrollment window is closed for this term.</p>}
      </aside>
      </div>
    </div>
  );
}
