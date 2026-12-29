export default function RootLoading() {
  return (
    <div className="mx-auto max-w-4xl space-y-3 p-6" aria-busy="true" aria-label="Loading">
      <div className="h-8 w-48 animate-pulse rounded bg-muted" />
      <div className="h-40 w-full animate-pulse rounded bg-muted" />
    </div>
  );
}
