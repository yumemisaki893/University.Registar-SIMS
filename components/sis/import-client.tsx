"use client";

import { useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import { useRouter } from "next/navigation";
import { studentCreateSchema, type StudentCreateInput } from "@/lib/sis/schemas";
import { importStudents } from "@/lib/sis/actions";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type PreviewRow = {
  index: number;
  lrn: string;
  ok: boolean;
  error?: string;
  data?: StudentCreateInput;
};

const MAX_ROWS = 5000;

export function ImportClient() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const hasError = useMemo(() => rows.some((r) => !r.ok), [rows]);
  const validCount = rows.filter((r) => r.ok).length;

  function parseFile(file: File) {
    setError(null);
    setResult(null);
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      // Chunked streaming read (does not hold the whole file as one string).
      chunk: ({ data }) => {
        validate(Array.isArray(data) ? data : []);
      },
      complete: () => {},
      error: (err) => setError(err.message),
    });
  }

  // Accumulate across chunks.
  const bufferRef = useRef<Record<string, string>[]>([]);
  function validate(chunk: Record<string, string>[]) {
    bufferRef.current = [...bufferRef.current, ...chunk];
    const all = bufferRef.current;
    if (all.length > MAX_ROWS) {
      setError(`Import is capped at ${MAX_ROWS} rows (file has more).`);
      setRows([]);
      return;
    }
    const seen = new Set<string>();
    const preview: PreviewRow[] = all.map((raw, i) => {
      const candidate = {
        ...raw,
        yearLevel: Number(raw.yearLevel),
        dateOfBirth: raw.dateOfBirth ? new Date(raw.dateOfBirth) : undefined,
        middleName: raw.middleName || undefined,
        suffix: raw.suffix || undefined,
        phone: raw.phone || undefined,
        address: raw.address || undefined,
      };
      const parsed = studentCreateSchema.safeParse(candidate);
      if (!parsed.success) {
        return { index: i + 1, lrn: String(raw.lrn ?? ""), ok: false, error: parsed.error.issues[0]?.message ?? "Invalid row." };
      }
      if (seen.has(parsed.data.lrn)) {
        return { index: i + 1, lrn: parsed.data.lrn, ok: false, error: `Duplicate LRN in file: ${parsed.data.lrn}` };
      }
      seen.add(parsed.data.lrn);
      return { index: i + 1, lrn: parsed.data.lrn, ok: true, data: parsed.data };
    });
    setRows(preview);
  }

  async function onCommit() {
    setBusy(true);
    setError(null);
    try {
      const payload = rows.filter((r) => r.data).map((r) => ({
        ...r.data!,
        dateOfBirth: new Date(r.data!.dateOfBirth).toISOString(),
      }));
      const res = await importStudents(payload);
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      setResult(`Imported ${res.data.created} students: ${res.data.studentIds.join(", ")}`);
      router.push("/students");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        CSV columns: <code>lrn, firstName, middleName, lastName, suffix, email, phone, address, dateOfBirth (YYYY-MM-DD), gender, program, curriculumVersion, yearLevel</code>.
        Max {MAX_ROWS} rows. Any duplicate LRN (in-file or in DB) rejects the whole batch.
      </p>
      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          bufferRef.current = [];
          const f = e.target.files?.[0];
          if (f) parseFile(f);
        }}
      />
      <div className="flex gap-2">
        <Button type="button" variant="outline" onClick={() => inputRef.current?.click()}>Choose CSV</Button>
        <Button type="button" disabled={rows.length === 0 || hasError || busy} onClick={onCommit}>
          {busy ? "Importing…" : `Commit ${rows.length > 0 ? `(${validCount} valid rows)` : ""}`}
        </Button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {result && <p className="text-sm">{result}</p>}
      {rows.length > 0 && (
        <div className="max-h-96 overflow-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>#</TableHead><TableHead>LRN</TableHead><TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.slice(0, 200).map((r) => (
                <TableRow key={r.index}>
                  <TableCell>{r.index}</TableCell>
                  <TableCell>{r.lrn}</TableCell>
                  <TableCell className={r.ok ? "text-green-700 dark:text-green-400" : "text-destructive"}>
                    {r.ok ? "valid" : r.error}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {rows.length > 200 && <p className="p-2 text-xs text-muted-foreground">Showing first 200 of {rows.length} rows.</p>}
        </div>
      )}
    </div>
  );
}
