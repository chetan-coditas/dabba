import { prisma } from "./prisma";

export class DeliveryNotFoundError extends Error {
  constructor(dailyOrderId: string) {
    super(`No delivery found for daily order ${dailyOrderId}`);
    this.name = "DeliveryNotFoundError";
  }
}

export class RiderMismatchError extends Error {
  constructor() {
    super("This delivery is not assigned to the given rider");
    this.name = "RiderMismatchError";
  }
}

export class InvalidDeliveryTransitionError extends Error {
  constructor(from: string, to: string) {
    super(`Cannot move delivery from ${from} to ${to}`);
    this.name = "InvalidDeliveryTransitionError";
  }
}

async function loadDeliveryForRider(dailyOrderId: string, riderId: string) {
  const delivery = await prisma.delivery.findUnique({
    where: { dailyOrderId },
  });

  if (!delivery) {
    throw new DeliveryNotFoundError(dailyOrderId);
  }
  if (delivery.riderId !== riderId) {
    throw new RiderMismatchError();
  }
  return delivery;
}

/** Rider marks a delivery as picked up from the cook's kitchen. */
export async function markPickedUp(dailyOrderId: string, riderId: string) {
  const delivery = await loadDeliveryForRider(dailyOrderId, riderId);

  if (delivery.status !== "PENDING") {
    throw new InvalidDeliveryTransitionError(delivery.status, "PICKED_UP");
  }

  return prisma.delivery.update({
    where: { dailyOrderId },
    data: { status: "PICKED_UP", pickedUpAt: new Date() },
  });
}

/**
 * Rider marks a delivery complete. Also flips the DailyOrder to DELIVERED
 * so billing/payout logic (which reads DailyOrder.status) stays correct —
 * see ADR-003.
 */
export async function markDelivered(dailyOrderId: string, riderId: string) {
  const delivery = await loadDeliveryForRider(dailyOrderId, riderId);

  if (delivery.status !== "PICKED_UP") {
    throw new InvalidDeliveryTransitionError(delivery.status, "DELIVERED");
  }

  return prisma.$transaction([
    prisma.delivery.update({
      where: { dailyOrderId },
      data: { status: "DELIVERED", deliveredAt: new Date() },
    }),
    prisma.dailyOrder.update({
      where: { id: dailyOrderId },
      data: { status: "DELIVERED" },
    }),
  ]);
}
