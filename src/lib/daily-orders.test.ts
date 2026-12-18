import { describe, it, expect, afterEach } from "vitest";
import { prisma } from "./prisma";
import { makeTestContext } from "./test-helpers";
import { generateDailyOrdersForDate, assignRidersForDate, NoRidersAvailableError } from "./daily-orders";

const ctx = makeTestContext();
afterEach(() => ctx.cleanup());

const DAY = new Date("2027-01-10T00:00:00.000Z");

describe("generateDailyOrdersForDate", () => {
  it("creates one DailyOrder per active subscription", async () => {
    const cookId = await ctx.makeCook(5);
    const customerId = await ctx.makeCustomer();
    await prisma.subscription.create({
      data: { customerId, cookId, startDate: DAY, status: "ACTIVE" },
    });

    const result = await generateDailyOrdersForDate(DAY);
    expect(result.created).toBe(1);

    const orders = await prisma.dailyOrder.findMany({ where: { date: DAY } });
    expect(orders).toHaveLength(1);
    expect(orders[0].status).toBe("SCHEDULED");
  });

  it("is idempotent — running twice for the same date never duplicates", async () => {
    const cookId = await ctx.makeCook(5);
    const customerId = await ctx.makeCustomer();
    await prisma.subscription.create({
      data: { customerId, cookId, startDate: DAY, status: "ACTIVE" },
    });

    await generateDailyOrdersForDate(DAY);
    const second = await generateDailyOrdersForDate(DAY);

    expect(second.created).toBe(0);
    expect(second.skipped).toBe(1);

    const orders = await prisma.dailyOrder.findMany({ where: { date: DAY } });
    expect(orders).toHaveLength(1);
  });

  it("ignores cancelled subscriptions entirely", async () => {
    const cookId = await ctx.makeCook(5);
    const customerId = await ctx.makeCustomer();
    await prisma.subscription.create({
      data: { customerId, cookId, startDate: DAY, status: "CANCELLED" },
    });

    const result = await generateDailyOrdersForDate(DAY);
    expect(result.created).toBe(0);
  });

  it("creates a PAUSED-status order (not SCHEDULED) for a paused subscription", async () => {
    const cookId = await ctx.makeCook(5);
    const customerId = await ctx.makeCustomer();
    await prisma.subscription.create({
      data: { customerId, cookId, startDate: DAY, status: "PAUSED" },
    });

    const result = await generateDailyOrdersForDate(DAY);
    expect(result.created).toBe(1);

    const [order] = await prisma.dailyOrder.findMany({ where: { date: DAY } });
    expect(order.status).toBe("PAUSED");
  });

  it("auto-resumes a subscription once the generated date reaches pausedUntil", async () => {
    const cookId = await ctx.makeCook(5);
    const customerId = await ctx.makeCustomer();
    const sub = await prisma.subscription.create({
      data: { customerId, cookId, startDate: DAY, status: "PAUSED", pausedUntil: DAY },
    });

    await generateDailyOrdersForDate(DAY);

    const resumed = await prisma.subscription.findUniqueOrThrow({ where: { id: sub.id } });
    expect(resumed.status).toBe("ACTIVE");
    expect(resumed.pausedUntil).toBeNull();

    const [order] = await prisma.dailyOrder.findMany({ where: { date: DAY } });
    expect(order.status).toBe("SCHEDULED"); // resumed before generation, not PAUSED
  });

  it("creates a SKIPPED order when an OrderRequest(SKIP) exists for the date", async () => {
    const cookId = await ctx.makeCook(5);
    const customerId = await ctx.makeCustomer();
    const sub = await prisma.subscription.create({
      data: { customerId, cookId, startDate: DAY, status: "ACTIVE" },
    });
    await prisma.orderRequest.create({
      data: { subscriptionId: sub.id, date: DAY, type: "SKIP" },
    });

    await generateDailyOrdersForDate(DAY);

    const [order] = await prisma.dailyOrder.findMany({ where: { date: DAY } });
    expect(order.status).toBe("SKIPPED");
  });

  it("creates a SCHEDULED order with deliveryAddressOverride for an OrderRequest(REROUTE)", async () => {
    const cookId = await ctx.makeCook(5);
    const customerId = await ctx.makeCustomer();
    const sub = await prisma.subscription.create({
      data: { customerId, cookId, startDate: DAY, status: "ACTIVE" },
    });
    await prisma.orderRequest.create({
      data: { subscriptionId: sub.id, date: DAY, type: "REROUTE", newAddress: "Office, 4th floor" },
    });

    await generateDailyOrdersForDate(DAY);

    const [order] = await prisma.dailyOrder.findMany({ where: { date: DAY } });
    expect(order.status).toBe("SCHEDULED");
    expect(order.deliveryAddressOverride).toBe("Office, 4th floor");
  });
});

describe("assignRidersForDate", () => {
  it("throws NoRidersAvailableError when no riders are registered", async () => {
    await expect(assignRidersForDate(DAY)).rejects.toThrow(NoRidersAvailableError);
  });

  it("assigns every unassigned order and balances load across riders", async () => {
    const cookId = await ctx.makeCook(10);
    const riderA = await ctx.makeRider();
    const riderB = await ctx.makeRider();

    for (let i = 0; i < 4; i++) {
      const customerId = await ctx.makeCustomer();
      const sub = await prisma.subscription.create({
        data: { customerId, cookId, startDate: DAY, status: "ACTIVE" },
      });
      await prisma.dailyOrder.create({
        data: { subscriptionId: sub.id, date: DAY, status: "SCHEDULED" },
      });
    }

    const result = await assignRidersForDate(DAY);
    expect(result.assigned).toBe(4);

    const deliveries = await prisma.delivery.findMany({
      where: { dailyOrder: { date: DAY } },
    });
    expect(deliveries).toHaveLength(4);

    const countByRider = new Map<string, number>();
    for (const d of deliveries) {
      countByRider.set(d.riderId!, (countByRider.get(d.riderId!) ?? 0) + 1);
    }
    expect(countByRider.get(riderA)).toBe(2);
    expect(countByRider.get(riderB)).toBe(2);
  });

  it("does not reassign orders that already have a delivery", async () => {
    const cookId = await ctx.makeCook(10);
    await ctx.makeRider();
    const customerId = await ctx.makeCustomer();
    const sub = await prisma.subscription.create({
      data: { customerId, cookId, startDate: DAY, status: "ACTIVE" },
    });
    await prisma.dailyOrder.create({
      data: { subscriptionId: sub.id, date: DAY, status: "SCHEDULED" },
    });

    await assignRidersForDate(DAY);
    const second = await assignRidersForDate(DAY);

    expect(second.assigned).toBe(0);
  });
});
