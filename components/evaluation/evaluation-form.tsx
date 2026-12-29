"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { submitEvaluation } from "@/lib/evaluation/actions";
import { Button } from "@/components/ui/button";

export type EvalItem = { id: string; category: string; text: string; required: boolean; allowComment?: boolean };

export function EvaluationForm({ periodId, sectionId, items }: { periodId: string; sectionId: string; items: EvalItem[] }) {
  const router = useRouter();
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [comments, setComments] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit() {
    const responses: Record<string, unknown> = {};
    for (const item of items) {
      responses[item.id] = { rating: ratings[item.id] ?? 0, comment: comments[item.id] ?? "" };
    }
    setBusy(true);
    setMsg(null);
    const res = await submitEvaluation(periodId, sectionId, responses);
    setBusy(false);
    if (!res.ok) return setMsg(res.error.message);
    setDone(true);
    toastSuccess();
    router.refresh();
  }

  function toastSuccess() {
    setMsg("Thank you — your anonymous evaluation was submitted.");
  }

  if (done) return <p className="rounded-md border p-3 text-sm" role="status">Evaluation submitted. Thank you.</p>;

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); void onSubmit(); }}
      className="space-y-3 rounded-md border p-3"
    >
      {items.map((item, idx) => {
        const header = idx === 0 || items[idx - 1]!.category !== item.category ? item.category : null;
        return (
          <div key={item.id}>
            {header && <h3 className="mt-2 font-semibold">{header}</h3>}
            <fieldset className="space-y-1">
              <legend className="text-sm">{item.text}{item.required ? " *" : ""}</legend>
              <div className="flex gap-2" role="radiogroup" aria-label={item.text}>
                {[5, 4, 3, 2, 1].map((n) => (
                  <label key={n} className="inline-flex items-center gap-1 text-sm">
                    <input
                      type="radio"
                      name={item.id}
                      required={item.required}
                      checked={ratings[item.id] === n}
                      onChange={() => setRatings((r) => ({ ...r, [item.id]: n }))}
                    />
                    {n}
                  </label>
                ))}
              </div>
              {item.allowComment && (
                <input
                  value={comments[item.id] ?? ""}
                  onChange={(e) => setComments((c) => ({ ...c, [item.id]: e.target.value }))}
                  placeholder="Optional comment (anonymous)"
                  className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm"
                  aria-label={`Comment for ${item.id}`}
                />
              )}
            </fieldset>
          </div>
        );
      })}
      {msg && <p role="alert" className="text-sm text-destructive">{msg}</p>}
      <Button type="submit" disabled={busy}>{busy ? "Submitting…" : "Submit evaluation"}</Button>
    </form>
  );
}
