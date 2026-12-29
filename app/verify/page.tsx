import Link from "next/link";
import { VerifyForm } from "@/components/verify/verify-form";

export default function VerifyPage() {
  return (
    <main className="mx-auto max-w-md space-y-4 p-4 py-10">
      <div>
        <h1 className="text-2xl font-semibold">Verify a University ID</h1>
        <p className="text-sm text-muted-foreground">
          Scan a v2 QR code or paste its payload. Only masked information is shown.
        </p>
      </div>
      <VerifyForm />
      <p className="text-sm">
        Camera scanner: <Link className="underline" href="/verify/scan">/verify/scan</Link>
      </p>
    </main>
  );
}
