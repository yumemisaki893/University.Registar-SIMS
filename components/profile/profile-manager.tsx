"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AtSign, Camera, Check, Loader2, Mail, Phone, Plus, Share2, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { checkUsernameAvailability, removeProfilePicture, updateProfile, uploadProfilePicture, type ProfileDto } from "@/lib/profile/actions";
import { SOCIAL_PLATFORMS, type ContactNumber, type SecondaryEmail, type SocialAccount } from "@/lib/profile/schema";
import { toast } from "sonner";

const selectCls =
  "h-10 w-full rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function Section({ title, icon: Icon, hint, children }: { title: string; icon: typeof Phone; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-3 rounded-lg border bg-card p-4 shadow-sm">
      <legend className="flex items-center gap-2 px-1 text-sm font-semibold">
        <Icon className="size-4" aria-hidden /> {title}
      </legend>
      {hint && <p className="-mt-1 px-1 text-xs text-muted-foreground">{hint}</p>}
      {children}
    </fieldset>
  );
}

function initials(name: string | null, email: string) {
  const source = (name ?? email).trim();
  return (
    source
      .split(/[\s@.]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join("") || "?"
  );
}

export function ProfileManager({ initial }: { initial: ProfileDto }) {
  const router = useRouter();
  const [name, setName] = useState(initial.name ?? "");
  const [username, setUsername] = useState(initial.username ?? "");
  const [usernameState, setUsernameState] = useState<"idle" | "checking" | "available" | "taken" | "invalid">("idle");
  const [contacts, setContacts] = useState<ContactNumber[]>(initial.contactNumbers.length ? initial.contactNumbers : [{ label: "", number: "" }]);
  const [emails, setEmails] = useState<SecondaryEmail[]>(initial.secondaryEmails.length ? initial.secondaryEmails : [{ label: "", email: "" }]);
  const [socials, setSocials] = useState<SocialAccount[]>(initial.socialAccounts.length ? initial.socialAccounts : [{ platform: "Facebook", url: "" }]);
  const [image, setImage] = useState<string | null>(initial.image);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function onUsernameBlur() {
    const trimmed = username.trim().replace(/^@/, "").toLowerCase();
    if (!trimmed) return setUsernameState("idle");
    if (trimmed === (initial.username ?? "")) return setUsernameState("idle");
    setUsernameState("checking");
    const res = await checkUsernameAvailability(trimmed);
    if (!res.ok) return setUsernameState("invalid");
    setUsernameState(res.data.available ? "available" : "taken");
  }

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setMsg(null);
    if (!["image/jpeg", "image/png"].includes(file.type)) return setMsg("Profile picture must be JPEG or PNG.");
    if (file.size > 2 * 1024 * 1024) return setMsg("Profile picture must be at most 2 MB.");
    setPreview(URL.createObjectURL(file));
    setPhotoBusy(true);
    const res = await uploadProfilePicture(file);
    setPhotoBusy(false);
    if (!res.ok) {
      setPreview(null);
      return setMsg(res.error.message);
    }
    setImage(res.data.image);
    setPreview(null);
    toast.success("Profile picture updated");
    router.refresh();
  }

  async function onRemovePhoto() {
    setPhotoBusy(true);
    const res = await removeProfilePicture();
    setPhotoBusy(false);
    if (!res.ok) return setMsg(res.error.message);
    setImage(null);
    toast.success("Profile picture removed");
    router.refresh();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await updateProfile({
      name,
      username: username.trim(),
      contactNumbers: contacts.filter((c) => c.number.trim()),
      secondaryEmails: emails.filter((c) => c.email.trim()),
      socialAccounts: socials.filter((c) => c.url.trim()),
    });
    setBusy(false);
    if (!res.ok) return setMsg(res.error.message);
    toast.success("Profile saved");
    router.refresh();
  }

  const shownImage = preview ?? image;

  return (
    <div className="max-w-2xl space-y-4">
      {/* Profile picture */}
      <Section title="Profile picture" icon={Camera}>
        <div className="flex items-center gap-4">
          {shownImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shownImage} alt="Your profile picture" className="size-20 rounded-full object-cover" />
          ) : (
            <span aria-hidden className="flex size-20 items-center justify-center rounded-full bg-primary/10 text-lg font-semibold text-primary">
              {initials(name || initial.name, initial.email)}
            </span>
          )}
          <div className="space-y-2">
            <input ref={fileRef} type="file" accept="image/jpeg,image/png" className="hidden" onChange={(e) => void onPhoto(e.target.files?.[0])} />
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" disabled={photoBusy} onClick={() => fileRef.current?.click()}>
                {photoBusy ? <Loader2 className="animate-spin" aria-hidden /> : <Camera aria-hidden />}
                {photoBusy ? "Uploading…" : "Upload picture"}
              </Button>
              {(image || preview) && (
                <Button type="button" variant="ghost" size="sm" disabled={photoBusy} onClick={() => void onRemovePhoto()}>
                  <Trash2 aria-hidden /> Remove
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">JPEG or PNG, at most 2 MB. Shown in the header account menu.</p>
          </div>
        </div>
      </Section>

      <form onSubmit={onSubmit} className="space-y-4">
        {/* Name + username */}
        <Section title="Account" icon={AtSign} hint="Your username can be used instead of your email address at sign-in. Leave it blank to sign in with email only.">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-sm font-medium">
              Display name
              <Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoComplete="name" />
            </label>
            <div className="space-y-1">
              <label htmlFor="profile-username" className="block text-sm font-medium">Username</label>
              <div className="relative">
                <Input
                  id="profile-username"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    setUsernameState("idle");
                  }}
                  onBlur={() => void onUsernameBlur()}
                  placeholder="e.g. juan.delacruz"
                  autoComplete="off"
                  aria-describedby="username-hint"
                  className="pr-9"
                />
                <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" aria-hidden>
                  {usernameState === "checking" && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
                  {usernameState === "available" && <Check className="size-4 text-emerald-600" />}
                  {(usernameState === "taken" || usernameState === "invalid") && <X className="size-4 text-destructive" />}
                </span>
              </div>
              <p id="username-hint" className="text-xs text-muted-foreground" aria-live="polite">
                {username.trim() ? `@${username.trim().replace(/^@/, "").toLowerCase()}` : "3–30 characters: lowercase letters, digits, . _ -"}
                {usernameState === "available" && " — available"}
                {usernameState === "taken" && " — already taken"}
                {usernameState === "invalid" && " — invalid username"}
              </p>
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            Sign-in email: <span className="font-medium text-foreground">{initial.email}</span> (managed by ICT; additional addresses below are contact addresses only)
          </p>
        </Section>

        {/* Contact numbers */}
        <Section title="Contact numbers" icon={Phone} hint="Mobile, landline, or office numbers others can reach you on.">
          <div className="space-y-2">
            {contacts.map((c, i) => (
              <div key={i} className="flex gap-2">
                <Input aria-label={`Contact ${i + 1} label`} placeholder="Label (e.g. Mobile)" value={c.label} maxLength={30} onChange={(e) => setContacts(contacts.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} className="max-w-44" />
                <Input aria-label={`Contact ${i + 1} number`} placeholder="+63 912 345 6789" value={c.number} inputMode="tel" onChange={(e) => setContacts(contacts.map((x, j) => (j === i ? { ...x, number: e.target.value } : x)))} />
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove contact ${i + 1}`} onClick={() => setContacts(contacts.filter((_, j) => j !== i))}>
                  <Trash2 aria-hidden />
                </Button>
              </div>
            ))}
          </div>
          <Button type="button" variant="outline" size="sm" disabled={contacts.length >= 5} onClick={() => setContacts([...contacts, { label: "", number: "" }])}>
            <Plus aria-hidden /> Add contact number
          </Button>
        </Section>

        {/* Additional emails */}
        <Section title="Email addresses" icon={Mail} hint="Additional contact addresses. Your sign-in email above stays your login unless ICT changes it.">
          <div className="space-y-2">
            {emails.map((c, i) => (
              <div key={i} className="flex gap-2">
                <Input aria-label={`Email ${i + 1} label`} placeholder="Label (e.g. Personal)" value={c.label} maxLength={30} onChange={(e) => setEmails(emails.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} className="max-w-44" />
                <Input aria-label={`Email ${i + 1} address`} type="email" placeholder="you@example.com" value={c.email} onChange={(e) => setEmails(emails.map((x, j) => (j === i ? { ...x, email: e.target.value } : x)))} />
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove email ${i + 1}`} onClick={() => setEmails(emails.filter((_, j) => j !== i))}>
                  <Trash2 aria-hidden />
                </Button>
              </div>
            ))}
          </div>
          <Button type="button" variant="outline" size="sm" disabled={emails.length >= 5} onClick={() => setEmails([...emails, { label: "", email: "" }])}>
            <Plus aria-hidden /> Add email address
          </Button>
        </Section>

        {/* Social accounts */}
        <Section title="Social media accounts" icon={Share2} hint="Paste a profile URL (https://…) or a handle (e.g. @username).">
          <div className="space-y-2">
            {socials.map((c, i) => (
              <div key={i} className="flex gap-2">
                <select
                  aria-label={`Social account ${i + 1} platform`}
                  className={`${selectCls} max-w-44`}
                  value={c.platform}
                  onChange={(e) => setSocials(socials.map((x, j) => (j === i ? { ...x, platform: e.target.value } : x)))}
                >
                  {SOCIAL_PLATFORMS.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
                <Input aria-label={`Social account ${i + 1} URL or handle`} placeholder="https://facebook.com/you or @you" value={c.url} onChange={(e) => setSocials(socials.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove social account ${i + 1}`} onClick={() => setSocials(socials.filter((_, j) => j !== i))}>
                  <Trash2 aria-hidden />
                </Button>
              </div>
            ))}
          </div>
          <Button type="button" variant="outline" size="sm" disabled={socials.length >= 10} onClick={() => setSocials([...socials, { platform: "Facebook", url: "" }])}>
            <Plus aria-hidden /> Add social account
          </Button>
        </Section>

        {msg && (
          <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {msg}
          </p>
        )}
        <Button type="submit" disabled={busy}>
          {busy && <Loader2 className="animate-spin" aria-hidden />}
          {busy ? "Saving…" : "Save profile"}
        </Button>
      </form>
    </div>
  );
}
