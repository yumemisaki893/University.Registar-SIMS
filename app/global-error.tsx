"use client";

/** Global error boundary (root layout failure). Must not rely on app CSS/layout. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: "2rem auto", maxWidth: "28rem", textAlign: "center" }}>
        <h1>Something went wrong</h1>
        <p>The registrar system hit an unexpected error. Please reload; if it persists, contact IT with this ID.</p>
        {error.digest && <p style={{ fontSize: "12px", color: "#666" }}>Error ID: {error.digest}</p>}
        <button type="button" onClick={() => reset()} style={{ padding: "0.5rem 1rem" }}>
          Try again
        </button>
      </body>
    </html>
  );
}
