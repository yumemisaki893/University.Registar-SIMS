import { VerifyScanner } from "@/components/verify/scanner";

export default function VerifyScanPage() {
  return (
    <main className="mx-auto max-w-md space-y-4 p-4 py-10">
      <div>
        <h1 className="text-2xl font-semibold">Scan ID QR</h1>
        <p className="text-sm text-muted-foreground">Point the camera at a v2 university ID QR code.</p>
      </div>
      <VerifyScanner />
    </main>
  );
}
