"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";

export async function subscribePush(input: { endpoint: string; keys: { p256dh: string; auth: string } }) {
  try {
    const actor = await requireUser();
    const parsed = z.object({ endpoint: z.string().url(), keys: z.object({ p256dh: z.string(), auth: z.string() }) }).parse(input);
    await prisma.pushSubscription.upsert({
      where: { userId: actor.id },
      update: { endpoint: parsed.endpoint, keysJson: parsed.keys as never },
      create: { userId: actor.id, endpoint: parsed.endpoint, keysJson: parsed.keys as never },
    });
    return { ok: true as const };
  } catch (err) {
    return { ok: false as const, error: toActionError(err).error };
  }
}
