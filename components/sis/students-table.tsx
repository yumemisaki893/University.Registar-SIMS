"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { archiveStudent, softDeleteStudent } from "@/lib/sis/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type StudentRow = {
  id: string;
  studentId: string;
  lrn: string;
  firstName: string;
  middleName?: string | null;
  lastName: string;
  suffix?: string | null;
  program: string;
  yearLevel: number;
  status: string;
  photoUrl?: string | null;
  archived?: boolean;
};

const STATUS_VARIANT: Record<string, "default" | "secondary" | "outline"> = {
  ACTIVE: "default",
  INACTIVE: "secondary",
  GRADUATED: "outline",
};

export function StudentsTable({ rows, canModerate }: { rows: StudentRow[]; canModerate: boolean }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);

  const columns = useMemo<ColumnDef<StudentRow>[]>(
    () => [
      {
        id: "photo",
        header: "",
        cell: ({ row }) =>
          row.original.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={row.original.photoUrl} alt="" className="size-8 rounded-full object-cover" />
          ) : (
            <span className="flex size-8 items-center justify-center rounded-full bg-muted text-xs font-medium">
              {row.original.firstName[0]}
              {row.original.lastName[0]}
            </span>
          ),
      },
      { accessorKey: "studentId", header: "Student ID" },
      { accessorKey: "lrn", header: "LRN" },
      {
        id: "name",
        header: "Name",
        cell: ({ row }) => (
          <span>
            {row.original.lastName}, {row.original.firstName}
            {row.original.middleName ? ` ${row.original.middleName[0]}.` : ""}
            {row.original.suffix ? ` ${row.original.suffix}` : ""}
          </span>
        ),
      },
      { accessorKey: "program", header: "Program" },
      { accessorKey: "yearLevel", header: "Year" },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => (
          <span className="inline-flex items-center gap-1">
            <Badge variant={STATUS_VARIANT[row.original.status] ?? "outline"}>{row.original.status}</Badge>
            {row.original.archived && <Badge variant="secondary">ARCHIVED</Badge>}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Actions",
        cell: ({ row }) => {
          const s = row.original;
          const act = async (fn: (id: string) => Promise<unknown>, label: string) => {
            if (!window.confirm(`${label} ${s.studentId}?`)) return;
            setBusyId(s.id);
            const res = (await fn(s.id)) as { ok: boolean; error?: { message: string } };
            setBusyId(null);
            if (!res.ok) alert(res.error?.message ?? "Action failed.");
            else router.refresh();
          };
          return (
            <span className="inline-flex items-center gap-1">
              <Button asChild variant="ghost" size="sm">
                <Link href={`/students/${s.id}`}>View</Link>
              </Button>
              <Button asChild variant="ghost" size="sm">
                <Link href={`/students/${s.id}/edit`}>Edit</Link>
              </Button>
              {canModerate && (
                <>
                  <Button variant="ghost" size="sm" disabled={busyId === s.id} onClick={() => act(archiveStudent, "Archive")}>
                    Archive
                  </Button>
                  <Button variant="ghost" size="sm" disabled={busyId === s.id} onClick={() => act(softDeleteStudent, "Delete")}>
                    Delete
                  </Button>
                </>
              )}
            </span>
          );
        },
      },
    ],
    [canModerate, busyId, router],
  );

  const table = useReactTable({ data: rows, columns, getCoreRowModel: getCoreRowModel() });

  if (rows.length === 0) {
    return (
      <div className="rounded-md border border-dashed p-10 text-center text-sm text-muted-foreground">
        No students match. Try clearing filters or create a new student.
      </div>
    );
  }

  return (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((hg) => (
            <TableRow key={hg.id}>
              {hg.headers.map((h) => (
                <TableHead key={h.id}>{flexRender(h.column.columnDef.header, h.getContext())}</TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((r) => (
            <TableRow key={r.id}>
              {r.getVisibleCells().map((c) => (
                <TableCell key={c.id}>{flexRender(c.column.columnDef.cell, c.getContext())}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
