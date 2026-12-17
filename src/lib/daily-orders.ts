import { prisma } from "./prisma";

/**
 * Generates tomorrow's (or any given date's) DailyOrder rows from every
 * ACTIVE subscription. Idempotent: relies on the DB-level
 * @@unique([subscriptionId, date]) constraint (see prisma/schema.prisma),
 * so running this twice for the same date never creates duplicates — safe
 * to re-run if the nightly job retries after a partial failure.
 *
 * Skip/pause/reroute (Phase 2) will change which subscriptions are
 * eligible on a given date; for Phase 1 every active subscription gets an
 * order every day.
 */
export async function generateDailyOrdersForDate(date: Date) {
  const activeSubscriptions = await prisma.subscription.findMany({
    where: { status: "ACTIVE" },
    select: { id: true },
  });

  if (activeSubscriptions.length === 0) {
    return { created: 0, skipped: 0 };
  }

  const result = await prisma.dailyOrder.createMany({
    data: activeSubscriptions.map((s) => ({
      subscriptionId: s.id,
      date,
      status: "SCHEDULED" as const,
    })),
    skipDuplicates: true,
  });

  return {
    created: result.count,
    skipped: activeSubscriptions.length - result.count,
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
