import { Prisma } from "@/generated/prisma/client";

export type Money = Prisma.Decimal;

export const dec = (v: string | number | Prisma.Decimal) => new Prisma.Decimal(v);
export const ZERO = new Prisma.Decimal(0).toFixed(2);

/** Only display-layer money formatter. PHP by default. */
export function formatCurrency(amount: string | number | Prisma.Decimal, currency = "PHP"): string {
  const n = new Prisma.Decimal(amount);
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n.toNumber());
}

export function moneyJson(v: Prisma.Decimal): string {
  return v.toFixed(2);
}
