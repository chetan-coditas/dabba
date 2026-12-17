import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

/**
 * NOT FINAL — placeholder per plan.md / ADR-002 (open question #7: the
 * real commission rate was never stated on the discovery call). Flagged
 * here, in one place, so the real rate can be dropped in without touching
 * the payout logic itself.
 */
export const PLACEHOLDER_COMMISSION_RATE = new Prisma.Decimal("0.15");

function addDays(date: Date, days: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

/**
 * Computes and upserts a cook's payout for the 7-day window starting at
 * `weekStartDate`. Pays only for meals actually delivered (per the
 * requirements brief: "customer should only pay for what they actually
 * get" — the same principle applies to what the cook is owed), not for
 * every order that was merely scheduled.
 */
export async function calculateWeeklyPayout(cookId: string, weekStartDate: Date) {
  const cook = await prisma.cookProfile.findUnique({ where: { userId: cookId } });
  if (!cook) {
    throw new Error(`Cook ${cookId} not found`);
  }

  const weekEnd = addDays(weekStartDate, 7);

  const deliveredCount = await prisma.dailyOrder.count({
    where: {
      status: "DELIVERED",
      date: { gte: weekStartDate, lt: weekEnd },
      subscription: { cookId },
    },
  });

  const gross = cook.pricePerMeal.mul(deliveredCount);
  const netPayout = gross.mul(new Prisma.Decimal(1).sub(PLACEHOLDER_COMMISSION_RATE));

  return prisma.cookPayout.upsert({
    where: { cookId_weekStartDate: { cookId, weekStartDate } },
    create: { cookId, weekStartDate, amount: netPayout, status: "PENDING" },
    update: { amount: netPayout },
  });
}
