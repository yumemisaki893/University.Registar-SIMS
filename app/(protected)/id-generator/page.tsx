import { redirect } from "next/navigation";

/** Legacy placeholder route — the real PSD/3D generator lives at /ids/generate. */
export default function IdGeneratorPage() {
  redirect("/ids/generate");
}
