export default function OfflinePage() {
  return (
    <main className="mx-auto max-w-md space-y-3 p-6 py-16 text-center">
      <h1 className="text-xl font-semibold">You are offline</h1>
      <p className="text-sm text-muted-foreground">
        Cached pages (up to 24h for API data) remain available. Actions like enrollment and payments need a connection and will fail safely — retry when you are back online.
      </p>
    </main>
  );
}
