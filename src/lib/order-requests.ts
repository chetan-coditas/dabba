import { prisma } from "./prisma";
import { assertBeforeCutoff } from "./cutoff";

export class SubscriptionNotFoundError extends Error {
  constructor(subscriptionId: string) {
    super(`Subscription ${subscriptionId} not found`);
    this.name = "SubscriptionNotFoundError";
  }
}

/** The order for this date is already delivered (or failed) — too late to
 * skip/reroute it regardless of the calendar cutoff. In practice the cutoff
 * should always catch this first; this is a defensive backstop against
 * unusual timing (e.g. the nightly job running early). Note this does NOT
 * cover SKIPPED/PAUSED: those are exactly the states a skip/reroute/cancel
 * call is meant to move the order into or out of, not states that lock it. */
export class OrderAlreadyInProgressError extends Error {
  constructor() {
    super("This order is already delivered and can no longer be changed");
    this.name = "OrderAlreadyInProgressError";
  }
}

const LOCKED_STATUSES = new Set(["DELIVERED", "FAILED"]);

/**
 * Scoping the lookup to `customerId` and collapsing "doesn't exist" and
 * "exists but isn't yours" into the same SubscriptionNotFoundError avoids
 * confirming to a caller whether someone else's subscription id is valid —
 * the same 404-over-403 reasoning as delivery.ts's RiderMismatchError.
 */
async function loadModifiableOrder(customerId: string, subscriptionId: string, date: Date) {
  const subscription = await prisma.subscription.findFirst({
    where: { id: subscriptionId, customerId },
  });
  if (!subscription) {
    throw new SubscriptionNotFoundError(subscriptionId);
  }

  assertBeforeCutoff(date);

  const existingOrder = await prisma.dailyOrder.findUnique({
    where: { subscriptionId_date: { subscriptionId, date } },
  });
  if (existingOrder && LOCKED_STATUSES.has(existingOrder.status)) {
    throw new OrderAlreadyInProgressError();
  }

  return existingOrder;
}

/** Records a skip request for a future date, gated by the cutoff. If that
 * date's order already exists (unusual timing — see
 * OrderAlreadyInProgressError), forces it to SKIPPED immediately too, so
 * the two stay consistent regardless of request-vs-generation ordering (and
 * regardless of what it was before — SCHEDULED, or already REROUTE-flavored
 * SCHEDULED). */
export async function requestSkip(customerId: string, subscriptionId: string, date: Date) {
  const existingOrder = await loadModifiableOrder(customerId, subscriptionId, date);

  await prisma.orderRequest.upsert({
    where: { subscriptionId_date: { subscriptionId, date } },
    create: { subscriptionId, date, type: "SKIP", newAddress: null },
    update: { type: "SKIP", newAddress: null },
  });

  if (existingOrder) {
    await prisma.dailyOrder.update({
      where: { id: existingOrder.id },
      data: { status: "SKIPPED", deliveryAddressOverride: null },
    });
  }
}

/** Records a reroute request for a future date, gated by the cutoff. The
 * order still gets cooked and delivered — only the drop-off address
 * changes — so an already-existing order is forced back to SCHEDULED (even
 * if it had been SKIPPED) with its deliveryAddressOverride set (see
 * DailyOrderStatus.REROUTED's comment in prisma/schema.prisma for why it
 * isn't used as a status here). */
export async function requestReroute(
  customerId: string,
  subscriptionId: string,
  date: Date,
  newAddress: string,
) {
  const trimmed = newAddress.trim();
  if (!trimmed) {
    throw new Error("A new address is required to reroute an order");
  }

  const existingOrder = await loadModifiableOrder(customerId, subscriptionId, date);

  await prisma.orderRequest.upsert({
    where: { subscriptionId_date: { subscriptionId, date } },
    create: { subscriptionId, date, type: "REROUTE", newAddress: trimmed },
    update: { type: "REROUTE", newAddress: trimmed },
  });

  if (existingOrder) {
    await prisma.dailyOrder.update({
      where: { id: existingOrder.id },
      data: { status: "SCHEDULED", deliveryAddressOverride: trimmed },
    });
  }
}

/** Undoes a pending skip/reroute request for a future date, gated by the
 * same cutoff — once the cutoff passes, the decision is locked either way. */
export async function cancelOrderRequest(customerId: string, subscriptionId: string, date: Date) {
  const existingOrder = await loadModifiableOrder(customerId, subscriptionId, date);

  await prisma.orderRequest.deleteMany({ where: { subscriptionId, date } });

  if (existingOrder) {
    await prisma.dailyOrder.update({
      where: { id: existingOrder.id },
      data: { status: "SCHEDULED", deliveryAddressOverride: null },
    });
  }
}
