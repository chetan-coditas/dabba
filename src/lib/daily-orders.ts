import type { DailyOrderStatus } from "@prisma/client";
import { prisma } from "./prisma";

/**
 * Generates tomorrow's (or any given date's) DailyOrder rows from every
 * ACTIVE or PAUSED subscription (CANCELLED gets none). Idempotent: relies
 * on the DB-level @@unique([subscriptionId, date]) constraint (see
 * prisma/schema.prisma), so running this twice for the same date never
 * creates duplicates — safe to re-run if the nightly job retries after a
 * partial failure.
 *
 * Phase 2: first auto-resumes any subscription whose pause has reached its
 * pausedUntil date, then builds each row's status from the subscription's
 * (possibly just-updated) state and any OrderRequest recorded for this date
 * (src/lib/order-requests.ts) — SKIPPED, PAUSED, or SCHEDULED (rerouted
 * orders stay SCHEDULED with deliveryAddressOverride set; see
 * DailyOrderStatus.REROUTED's comment in prisma/schema.prisma).
 */
export async function generateDailyOrdersForDate(date: Date) {
  await prisma.subscription.updateMany({
    where: { status: "PAUSED", pausedUntil: { lte: date } },
    data: { status: "ACTIVE", pausedUntil: null },
  });

  const [subscriptions, requests] = await Promise.all([
    prisma.subscription.findMany({
      where: { status: { in: ["ACTIVE", "PAUSED"] } },
      select: { id: true, status: true },
    }),
    prisma.orderRequest.findMany({ where: { date } }),
  ]);

  if (subscriptions.length === 0) {
    return { created: 0, skipped: 0 };
  }

  const requestBySubscriptionId = new Map(requests.map((r) => [r.subscriptionId, r]));

  const result = await prisma.dailyOrder.createMany({
    data: subscriptions.map((s) => {
      if (s.status === "PAUSED") {
        return { subscriptionId: s.id, date, status: "PAUSED" as DailyOrderStatus };
      }
      const request = requestBySubscriptionId.get(s.id);
      if (request?.type === "SKIP") {
        return { subscriptionId: s.id, date, status: "SKIPPED" as DailyOrderStatus };
      }
      return {
        subscriptionId: s.id,
        date,
        status: "SCHEDULED" as DailyOrderStatus,
        deliveryAddressOverride: request?.type === "REROUTE" ? request.newAddress : null,
      };
    }),
    skipDuplicates: true,
  });

  return {
    created: result.count,
    skipped: subscriptions.length - result.count,
  };
}

export class NoRidersAvailableError extends Error {
  constructor() {
    super("No riders are registered — cannot assign deliveries");
    this.name = "NoRidersAvailableError";
  }
}

/**
 * Assigns a rider to every SCHEDULED order for `date` that doesn't already
 * have a Delivery row. Distributes load by picking, for each order, the
 * rider with the fewest deliveries already assigned today — a simple
 * fairness rule, not the final reassignment-on-unavailability logic (that's
 * Phase 2, pending Q3 in requirements-brief.md).
 */
export async function assignRidersForDate(date: Date) {
  const riders = await prisma.user.findMany({
    where: { role: "RIDER" },
    select: { id: true },
  });

  if (riders.length === 0) {
    throw new NoRidersAvailableError();
  }

  const unassignedOrders = await prisma.dailyOrder.findMany({
    where: { date, status: "SCHEDULED", delivery: null },
    select: { id: true },
  });

  if (unassignedOrders.length === 0) {
    return { assigned: 0 };
  }

  const existingLoad = await prisma.delivery.groupBy({
    by: ["riderId"],
    where: { dailyOrder: { date } },
    _count: { _all: true },
  });

  const loadByRider = new Map<string, number>(riders.map((r) => [r.id, 0]));
  for (const row of existingLoad) {
    if (row.riderId) loadByRider.set(row.riderId, row._count._all);
  }

  for (const order of unassignedOrders) {
    const [leastLoadedRiderId] = [...loadByRider.entries()].sort(
      (a, b) => a[1] - b[1]
    )[0];

    await prisma.delivery.create({
      data: { dailyOrderId: order.id, riderId: leastLoadedRiderId, status: "PENDING" },
    });

    loadByRider.set(leastLoadedRiderId, (loadByRider.get(leastLoadedRiderId) ?? 0) + 1);
  }

  return { assigned: unassignedOrders.length };
}
