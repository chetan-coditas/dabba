import { describe, it, expect, afterEach, vi } from "vitest";
import { prisma } from "./prisma";
import { makeTestContext } from "./test-helpers";
import {
  requestSkip,
  requestReroute,
  cancelOrderRequest,
  SubscriptionNotFoundError,
  OrderAlreadyInProgressError,
} from "./order-requests";
import { CutoffPassedError } from "./cutoff";

const ctx = makeTestContext();
afterEach(() => ctx.cleanup());

// Fixed "now" inside the cutoff window for FUTURE_DATE (see cutoff.test.ts
// for the exact math): cutoff for a date is 6pm IST the day before.
const FUTURE_DATE = new Date("2027-03-10T00:00:00Z");
const BEFORE_CUTOFF = new Date("2027-03-09T10:00:00Z");
const AFTER_CUTOFF = new Date("2027-03-09T20:00:00Z");

async function makeSubscription() {
  const cookId = await ctx.makeCook(5);
  const customerId = await ctx.makeCustomer();
  const sub = await prisma.subscription.create({
    data: { customerId, cookId, startDate: FUTURE_DATE, status: "ACTIVE" },
  });
  return { customerId, subId: sub.id };
}

describe("requestSkip", () => {
  it("records a SKIP request before the cutoff", async () => {
    vi.useFakeTimers().setSystemTime(BEFORE_CUTOFF);
    const { customerId, subId } = await makeSubscription();

    await requestSkip(customerId, subId, FUTURE_DATE);

    const request = await prisma.orderRequest.findUniqueOrThrow({
      where: { subscriptionId_date: { subscriptionId: subId, date: FUTURE_DATE } },
    });
    expect(request.type).toBe("SKIP");
    vi.useRealTimers();
  });

  it("throws CutoffPassedError after the cutoff", async () => {
    vi.useFakeTimers().setSystemTime(AFTER_CUTOFF);
    const { customerId, subId } = await makeSubscription();

    await expect(requestSkip(customerId, subId, FUTURE_DATE)).rejects.toThrow(CutoffPassedError);
    vi.useRealTimers();
  });

  it("throws SubscriptionNotFoundError for an unknown subscription", async () => {
    vi.useFakeTimers().setSystemTime(BEFORE_CUTOFF);
    const { customerId } = await makeSubscription();
    await expect(requestSkip(customerId, "does-not-exist", FUTURE_DATE)).rejects.toThrow(
      SubscriptionNotFoundError,
    );
    vi.useRealTimers();
  });

  it("throws SubscriptionNotFoundError when the subscription belongs to someone else", async () => {
    vi.useFakeTimers().setSystemTime(BEFORE_CUTOFF);
    const { subId } = await makeSubscription();
    const someoneElse = await ctx.makeCustomer();

    await expect(requestSkip(someoneElse, subId, FUTURE_DATE)).rejects.toThrow(
      SubscriptionNotFoundError,
    );
    vi.useRealTimers();
  });

  it("updates an already-generated SCHEDULED order to SKIPPED immediately", async () => {
    vi.useFakeTimers().setSystemTime(BEFORE_CUTOFF);
    const { customerId, subId } = await makeSubscription();
    const order = await prisma.dailyOrder.create({
      data: { subscriptionId: subId, date: FUTURE_DATE, status: "SCHEDULED" },
    });

    await requestSkip(customerId, subId, FUTURE_DATE);

    const updated = await prisma.dailyOrder.findUniqueOrThrow({ where: { id: order.id } });
    expect(updated.status).toBe("SKIPPED");
    vi.useRealTimers();
  });

  it("throws OrderAlreadyInProgressError if the order is already delivered", async () => {
    vi.useFakeTimers().setSystemTime(BEFORE_CUTOFF);
    const { customerId, subId } = await makeSubscription();
    await prisma.dailyOrder.create({
      data: { subscriptionId: subId, date: FUTURE_DATE, status: "DELIVERED" },
    });

    await expect(requestSkip(customerId, subId, FUTURE_DATE)).rejects.toThrow(
      OrderAlreadyInProgressError,
    );
    vi.useRealTimers();
  });
});

describe("requestReroute", () => {
  it("records a REROUTE request with the new address", async () => {
    vi.useFakeTimers().setSystemTime(BEFORE_CUTOFF);
    const { customerId, subId } = await makeSubscription();

    await requestReroute(customerId, subId, FUTURE_DATE, "Office, 4th floor");

    const request = await prisma.orderRequest.findUniqueOrThrow({
      where: { subscriptionId_date: { subscriptionId: subId, date: FUTURE_DATE } },
    });
    expect(request.type).toBe("REROUTE");
    expect(request.newAddress).toBe("Office, 4th floor");
    vi.useRealTimers();
  });

  it("rejects a blank address", async () => {
    vi.useFakeTimers().setSystemTime(BEFORE_CUTOFF);
    const { customerId, subId } = await makeSubscription();

    await expect(requestReroute(customerId, subId, FUTURE_DATE, "   ")).rejects.toThrow();
    vi.useRealTimers();
  });

  it("updates an already-generated SCHEDULED order's deliveryAddressOverride immediately", async () => {
    vi.useFakeTimers().setSystemTime(BEFORE_CUTOFF);
    const { customerId, subId } = await makeSubscription();
    const order = await prisma.dailyOrder.create({
      data: { subscriptionId: subId, date: FUTURE_DATE, status: "SCHEDULED" },
    });

    await requestReroute(customerId, subId, FUTURE_DATE, "Office, 4th floor");

    const updated = await prisma.dailyOrder.findUniqueOrThrow({ where: { id: order.id } });
    expect(updated.status).toBe("SCHEDULED");
    expect(updated.deliveryAddressOverride).toBe("Office, 4th floor");
    vi.useRealTimers();
  });
});

describe("cancelOrderRequest", () => {
  it("removes a pending request before the cutoff", async () => {
    vi.useFakeTimers().setSystemTime(BEFORE_CUTOFF);
    const { customerId, subId } = await makeSubscription();
    await requestSkip(customerId, subId, FUTURE_DATE);

    await cancelOrderRequest(customerId, subId, FUTURE_DATE);

    const request = await prisma.orderRequest.findUnique({
      where: { subscriptionId_date: { subscriptionId: subId, date: FUTURE_DATE } },
    });
    expect(request).toBeNull();
    vi.useRealTimers();
  });

  it("reverts an already-generated order back to SCHEDULED with no override", async () => {
    vi.useFakeTimers().setSystemTime(BEFORE_CUTOFF);
    const { customerId, subId } = await makeSubscription();
    const order = await prisma.dailyOrder.create({
      data: { subscriptionId: subId, date: FUTURE_DATE, status: "SCHEDULED" },
    });
    await requestReroute(customerId, subId, FUTURE_DATE, "Office, 4th floor");

    await cancelOrderRequest(customerId, subId, FUTURE_DATE);

    const updated = await prisma.dailyOrder.findUniqueOrThrow({ where: { id: order.id } });
    expect(updated.status).toBe("SCHEDULED");
    expect(updated.deliveryAddressOverride).toBeNull();
    vi.useRealTimers();
  });

  // Regression: an already-generated SKIPPED order used to be treated as
  // "already in progress" (same bucket as DELIVERED), so undoing a skip
  // after generation — the normal case once the nightly job has run for
  // tomorrow — always failed with OrderAlreadyInProgressError.
  it("reverts an already-generated SKIPPED order back to SCHEDULED", async () => {
    vi.useFakeTimers().setSystemTime(BEFORE_CUTOFF);
    const { customerId, subId } = await makeSubscription();
    const order = await prisma.dailyOrder.create({
      data: { subscriptionId: subId, date: FUTURE_DATE, status: "SKIPPED" },
    });
    await prisma.orderRequest.create({
      data: { subscriptionId: subId, date: FUTURE_DATE, type: "SKIP" },
    });

    await cancelOrderRequest(customerId, subId, FUTURE_DATE);

    const updated = await prisma.dailyOrder.findUniqueOrThrow({ where: { id: order.id } });
    expect(updated.status).toBe("SCHEDULED");
    vi.useRealTimers();
  });

  it("allows rerouting an order that was already generated as SKIPPED", async () => {
    vi.useFakeTimers().setSystemTime(BEFORE_CUTOFF);
    const { customerId, subId } = await makeSubscription();
    const order = await prisma.dailyOrder.create({
      data: { subscriptionId: subId, date: FUTURE_DATE, status: "SKIPPED" },
    });
    await prisma.orderRequest.create({
      data: { subscriptionId: subId, date: FUTURE_DATE, type: "SKIP" },
    });

    await requestReroute(customerId, subId, FUTURE_DATE, "Office, 4th floor");

    const updated = await prisma.dailyOrder.findUniqueOrThrow({ where: { id: order.id } });
    expect(updated.status).toBe("SCHEDULED");
    expect(updated.deliveryAddressOverride).toBe("Office, 4th floor");
    vi.useRealTimers();
  });

  it("throws CutoffPassedError once the cutoff has passed", async () => {
    vi.useFakeTimers().setSystemTime(BEFORE_CUTOFF);
    const { customerId, subId } = await makeSubscription();
    await requestSkip(customerId, subId, FUTURE_DATE);
    vi.setSystemTime(AFTER_CUTOFF);

    await expect(cancelOrderRequest(customerId, subId, FUTURE_DATE)).rejects.toThrow(
      CutoffPassedError,
    );
    vi.useRealTimers();
  });
});
