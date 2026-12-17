import { describe, it, expect, afterEach } from "vitest";
import { prisma } from "./prisma";
import { makeTestContext } from "./test-helpers";
import { calculateWeeklyPayout, PLACEHOLDER_COMMISSION_RATE } from "./payouts";

const ctx = makeTestContext();
afterEach(() => ctx.cleanup());

const WEEK_START = new Date("2027-01-04T00:00:00.000Z"); // a Monday

async function makeOrder(cookId: string, date: Date, status: "SCHEDULED" | "DELIVERED" | "FAILED") {
  const customerId = await ctx.makeCustomer();
  const sub = await prisma.subscription.create({
    data: { customerId, cookId, startDate: date, status: "ACTIVE" },
  });
  return prisma.dailyOrder.create({ data: { subscriptionId: sub.id, date, status } });
}

describe("calculateWeeklyPayout", () => {
  it("pays only for delivered meals, at price minus the placeholder commission", async () => {
    const cookId = await ctx.makeCook(10); // pricePerMeal = 120.00 (test-helpers default)
    await makeOrder(cookId, new Date("2027-01-04"), "DELIVERED");
    await makeOrder(cookId, new Date("2027-01-05"), "DELIVERED");
    await makeOrder(cookId, new Date("2027-01-06"), "SCHEDULED"); // not yet delivered
    await makeOrder(cookId, new Date("2027-01-06"), "FAILED"); // never delivered

    const payout = await calculateWeeklyPayout(cookId, WEEK_START);

    const expected = 120 * 2 * (1 - Number(PLACEHOLDER_COMMISSION_RATE));
    expect(Number(payout.amount)).toBeCloseTo(expected, 2);
    expect(payout.status).toBe("PENDING");
  });

  it("only counts orders within the 7-day window", async () => {
    const cookId = await ctx.makeCook(10);
    await makeOrder(cookId, new Date("2027-01-04"), "DELIVERED"); // in window
    await makeOrder(cookId, new Date("2027-01-11"), "DELIVERED"); // next week, out of window

    const payout = await calculateWeeklyPayout(cookId, WEEK_START);
    const expected = 120 * 1 * (1 - Number(PLACEHOLDER_COMMISSION_RATE));
    expect(Number(payout.amount)).toBeCloseTo(expected, 2);
  });

  it("is idempotent — recalculating the same week updates rather than duplicates", async () => {
    const cookId = await ctx.makeCook(10);
    await makeOrder(cookId, new Date("2027-01-04"), "DELIVERED");

    await calculateWeeklyPayout(cookId, WEEK_START);
    await makeOrder(cookId, new Date("2027-01-05"), "DELIVERED");
    const second = await calculateWeeklyPayout(cookId, WEEK_START);

    const payouts = await prisma.cookPayout.findMany({ where: { cookId, weekStartDate: WEEK_START } });
    expect(payouts).toHaveLength(1);
    const expected = 120 * 2 * (1 - Number(PLACEHOLDER_COMMISSION_RATE));
    expect(Number(second.amount)).toBeCloseTo(expected, 2);
  });

  it("throws for an unknown cook", async () => {
    await expect(calculateWeeklyPayout("does-not-exist", WEEK_START)).rejects.toThrow();
  });
});
