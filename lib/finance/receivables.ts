import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { formatCurrency } from "@/lib/finance/money";

export type AgingBucket = { label: string; count: number; amount: string };

export async function getReceivablesAging(): Promise<{ buckets: AgingBucket[]; totalOutstanding: string }> {
  "use cache";
  cacheTag("finance-receivables", "finance-aging");
  cacheLife("minutes");

  const now = new Date();
  const assessments = await prisma.feeAssessment.findMany({
    where: { balance: { gt: 0 }, status: { notIn: ["CANCELLED", "WRITTEN_OFF"] } },
    include: { term: true },
  });
  const buckets: AgingBucket[] = [
    { label: "0–30 days", count: 0, amount: "0.00" },
    { label: "31–60 days", count: 0, amount: "0.00" },
    { label: "61–90 days", count: 0, amount: "0.00" },
    { label: "90+ days", count: 0, amount: "0.00" },
  ];
  let total = 0;
  const amounts = [0, 0, 0, 0];
  for (const a of assessments) {
    const days = Math.floor((now.getTime() - a.term.endDate.getTime()) / 86400000);
    const idx = days <= 30 ? 0 : days <= 60 ? 1 : days <= 90 ? 2 : 3;
    buckets[idx]!.count += 1;
    const amt = Number(a.balance.toFixed(2));
    amounts[idx] += amt;
    total += amt;
  }
  buckets.forEach((b, i) => { b.amount = amounts[i]!.toFixed(2); });
  return { buckets, totalOutstanding: total.toFixed(2) };
}

export { formatCurrency };
