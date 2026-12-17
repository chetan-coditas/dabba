import { describe, it, expect, afterEach } from "vitest";
import { prisma } from "./prisma";
import { makeTestContext } from "./test-helpers";
import {
  markPickedUp,
  markDelivered,
  DeliveryNotFoundError,
  RiderMismatchError,
  InvalidDeliveryTransitionError,
} from "./delivery";

const ctx = makeTestContext();
afterEach(() => ctx.cleanup());

const DAY = new Date("2027-01-10T00:00:00.000Z");

async function makePendingDelivery() {
  const cookId = await ctx.makeCook(5);
  const customerId = await ctx.makeCustomer();
  const riderId = await ctx.makeRider();
  const sub = await prisma.subscription.create({
    data: { customerId, cookId, startDate: DAY, status: "ACTIVE" },
  });
  const order = await prisma.dailyOrder.create({
    data: { subscriptionId: sub.id, date: DAY, status: "SCHEDULED" },
  });
  await prisma.delivery.create({
    data: { dailyOrderId: order.id, riderId, status: "PENDING" },
  });
  return { dailyOrderId: order.id, riderId };
}

describe("markPickedUp", () => {
  it("transitions PENDING -> PICKED_UP", async () => {
    const { dailyOrderId, riderId } = await makePendingDelivery();
    const updated = await markPickedUp(dailyOrderId, riderId);
    expect(updated.status).toBe("PICKED_UP");
    expect(updated.pickedUpAt).not.toBeNull();
  });

  it("rejects a rider who isn't assigned to the delivery", async () => {
    const { dailyOrderId } = await makePendingDelivery();
    const otherRiderId = await ctx.makeRider();
    await expect(markPickedUp(dailyOrderId, otherRiderId)).rejects.toThrow(RiderMismatchError);
  });

  it("throws for an order with no delivery", async () => {
    await expect(markPickedUp("does-not-exist", "whoever")).rejects.toThrow(DeliveryNotFoundError);
  });

  it("rejects picking up a delivery that's already past PENDING", async () => {
    const { dailyOrderId, riderId } = await makePendingDelivery();
    await markPickedUp(dailyOrderId, riderId);
    await expect(markPickedUp(dailyOrderId, riderId)).rejects.toThrow(InvalidDeliveryTransitionError);
  });
});

describe("markDelivered", () => {
  it("transitions PICKED_UP -> DELIVERED and updates the DailyOrder", async () => {
    const { dailyOrderId, riderId } = await makePendingDelivery();
    await markPickedUp(dailyOrderId, riderId);
    await markDelivered(dailyOrderId, riderId);

    const order = await prisma.dailyOrder.findUniqueOrThrow({ where: { id: dailyOrderId } });
    const delivery = await prisma.delivery.findUniqueOrThrow({ where: { dailyOrderId } });
    expect(order.status).toBe("DELIVERED");
    expect(delivery.status).toBe("DELIVERED");
    expect(delivery.deliveredAt).not.toBeNull();
  });

  it("rejects marking delivered before pickup", async () => {
    const { dailyOrderId, riderId } = await makePendingDelivery();
    await expect(markDelivered(dailyOrderId, riderId)).rejects.toThrow(InvalidDeliveryTransitionError);
  });

  it("rejects a rider who isn't assigned to the delivery", async () => {
    const { dailyOrderId, riderId } = await makePendingDelivery();
    await markPickedUp(dailyOrderId, riderId);
    const otherRiderId = await ctx.makeRider();
    await expect(markDelivered(dailyOrderId, otherRiderId)).rejects.toThrow(RiderMismatchError);
  });
});
