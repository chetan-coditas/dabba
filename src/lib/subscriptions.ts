import { prisma } from "./prisma";

/**
 * Thrown when a cook has no remaining daily capacity. See ADR-004: this is
 * the client's #1 pilot failure (oversold cooks) and must never happen,
 * including under concurrent signup attempts.
 */
export class CookAtCapacityError extends Error {
  constructor(public readonly cookId: string) {
    super(`Cook ${cookId} is at full daily capacity`);
    this.name = "CookAtCapacityError";
  }
}

export class CookNotFoundError extends Error {
  constructor(public readonly cookId: string) {
    super(`Cook ${cookId} not found`);
    this.name = "CookNotFoundError";
  }
}

export class SubscriptionNotFoundError extends Error {
  constructor(public readonly subscriptionId: string) {
    super(`Subscription ${subscriptionId} not found`);
    this.name = "SubscriptionNotFoundError";
  }
}

export class SubscriptionNotActiveError extends Error {
  constructor() {
    super("Only an active subscription can be paused");
    this.name = "SubscriptionNotActiveError";
  }
}

export class SubscriptionNotPausedError extends Error {
  constructor() {
    super("This subscription is not currently paused");
    this.name = "SubscriptionNotPausedError";
  }
}

/**
 * Subscribes a customer to a cook, enforcing the cook's declared daily
 * capacity transactionally (ADR-004). `FOR UPDATE` locks the cook's row for
 * the duration of the transaction, so two concurrent signups for the same
 * near-full cook are serialized rather than racing past the limit.
 */
export async function subscribeToCook(params: {
  customerId: string;
  cookId: string;
  startDate: Date;
}) {
  const { customerId, cookId, startDate } = params;

  return prisma.$transaction(async (tx) => {
    const [cook] = await tx.$queryRaw<
      { userId: string; maxDailyCapacity: number }[]
    >`SELECT "userId", "maxDailyCapacity" FROM "CookProfile" WHERE "userId" = ${cookId} FOR UPDATE`;

    if (!cook) {
      throw new CookNotFoundError(cookId);
    }

    // Counts ACTIVE and PAUSED together: a paused subscriber is still on
    // the cook's roster (Phase 2 assumption — see CLIENT_NOTES.md — pausing
    // doesn't free their slot for someone else, it just skips their daily
    // order while paused). Only CANCELLED frees capacity.
    const occupiedCount = await tx.subscription.count({
      where: { cookId, status: { in: ["ACTIVE", "PAUSED"] } },
    });

    if (occupiedCount >= cook.maxDailyCapacity) {
      throw new CookAtCapacityError(cookId);
    }

    return tx.subscription.create({
      data: { customerId, cookId, startDate, status: "ACTIVE" },
    });
  });
}

/**
 * Pauses a subscription from (not including) the date this is called —
 * today's/already-generated orders are unaffected; order generation will
 * stop creating SCHEDULED orders for it from the next date onward (see
 * generateDailyOrdersForDate). `until`, if given, is the first date the
 * subscription should resume on; omitted means an indefinite pause that
 * only an explicit resumeSubscription() call ends.
 */
// Scoping lookups to `customerId` and collapsing "doesn't exist" and
// "exists but isn't yours" into the same SubscriptionNotFoundError matches
// the same reasoning as delivery.ts's RiderMismatchError (don't confirm to
// a caller whether someone else's subscription id is valid).
export async function pauseSubscription(customerId: string, subscriptionId: string, until?: Date) {
  const subscription = await prisma.subscription.findFirst({
    where: { id: subscriptionId, customerId },
  });
  if (!subscription) {
    throw new SubscriptionNotFoundError(subscriptionId);
  }
  if (subscription.status !== "ACTIVE") {
    throw new SubscriptionNotActiveError();
  }

  return prisma.subscription.update({
    where: { id: subscriptionId },
    data: { status: "PAUSED", pausedUntil: until ?? null },
  });
}

export async function resumeSubscription(customerId: string, subscriptionId: string) {
  const subscription = await prisma.subscription.findFirst({
    where: { id: subscriptionId, customerId },
  });
  if (!subscription) {
    throw new SubscriptionNotFoundError(subscriptionId);
  }
  if (subscription.status !== "PAUSED") {
    throw new SubscriptionNotPausedError();
  }

  return prisma.subscription.update({
    where: { id: subscriptionId },
    data: { status: "ACTIVE", pausedUntil: null },
  });
}
