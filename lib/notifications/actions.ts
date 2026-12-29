"use server";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { logger } from "@/lib/log";

export async function listNotifications(unreadOnly = false, page = 1) {
  const actor = await requireUser();
  const pageSize = 20;
  const [total, unread, rows] = await Promise.all([
    prisma.notification.count({ where: { recipientId: actor.id, ...(unreadOnly ? { readAt: null } : {}) } }),
    prisma.notification.count({ where: { recipientId: actor.id, readAt: null } }),
    prisma.notification.findMany({
      where: { recipientId: actor.id, ...(unreadOnly ? { readAt: null } : {}) },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  return {
    rows: JSON.parse(JSON.stringify(rows)) as Record<string, unknown>[],
    total,
    unread,
    page,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function markAllNotificationsRead(): Promise<{ ok: true; unread: number }> {
  const actor = await requireUser();
  await prisma.notification.updateMany({
    where: { recipientId: actor.id, readAt: null },
    data: { readAt: new Date() },
  });
  logger.info("notifications marked read", { userId: actor.id, action: "notifications.readAll" });
  return { ok: true, unread: 0 };
}

export async function markNotificationRead(id: string): Promise<{ ok: true }> {
  const actor = await requireUser();
  await prisma.notification.updateMany({
    where: { id, recipientId: actor.id, readAt: null },
    data: { readAt: new Date() },
  });
  return { ok: true };
}
