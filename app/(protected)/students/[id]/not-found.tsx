import Link from "next/link";

export default function StudentNotFound() {
  return (
    <section className="space-y-3 py-10 text-center">
      <p className="text-4xl font-semibold text-muted-foreground">404</p>
      <h1 className="text-lg font-semibold">Student not found</h1>
      <p className="text-sm text-muted-foreground">This student record does not exist.</p>
      <Link className="text-sm underline" href="/students">Back to students</Link>
    </section>
  );
}
