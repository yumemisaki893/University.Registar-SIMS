import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { ProfileManager } from "@/components/profile/profile-manager";
import { parseContactNumbers, parseSecondaryEmails, parseSocialAccounts } from "@/lib/profile/schema";

async function ProfilePageContent() {
  const actor = await requireUser();
  const user = await prisma.user.findUnique({
    where: { id: actor.id },
    select: {
      name: true,
      username: true,
      email: true,
      image: true,
      role: true,
      contactNumbersJson: true,
      secondaryEmailsJson: true,
      socialAccountsJson: true,
    },
  });
  if (!user) return <p className="text-sm text-destructive">Account not found.</p>;

  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Profile manager</h1>
        <p className="text-sm text-muted-foreground">
          Signed in as {user.role}
          {user.username ? ` · @${user.username}` : ""}. Manage your username, contact numbers, email addresses, social media accounts, and profile picture.
        </p>
      </div>
      <ProfileManager
        initial={{
          name: user.name,
          username: user.username,
          email: user.email,
          image: user.image,
          contactNumbers: parseContactNumbers(user.contactNumbersJson),
          secondaryEmails: parseSecondaryEmails(user.secondaryEmailsJson),
          socialAccounts: parseSocialAccounts(user.socialAccountsJson),
        }}
      />
    </section>
  );
}

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <p role="status" className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Loading profile…
        </p>
      }
    >
      <ProfilePageContent />
    </Suspense>
  );
}
