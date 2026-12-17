import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { randomUUID } from "node:crypto";
import { prisma } from "./prisma";
import {
  subscribeToCook,
  CookAtCapacityError,
  CookNotFoundError,
} from "./subscriptions";

async function makeCook(maxDailyCapacity: number) {
  const id = randomUUID();
  const user = await prisma.user.create({
    data: { name: `Cook ${id}`, phone: `+91${id.slice(0, 10)}`, role: "COOK" },
  });
  await prisma.cookProfile.create({
    data: {
      userId: user.id,
      cuisineTags: ["north-indian"],
      pricePerMeal: "120.00",
      maxDailyCapacity,
    },
  });
  return user.id;
}

async function makeCustomer() {
  const id = randomUUID();
  const user = await prisma.user.create({
    data: { name: `Customer ${id}`, phone: `+92${id.slice(0, 10)}`, role: "CUSTOMER" },
  });
  return user.id;
}

const createdUserIds: string[] = [];

beforeEach(() => {
  createdUserIds.length = 0;
});

afterEach(async () => {
  // Subscriptions cascade-delete via FK? No cascade configured, so delete
  // explicitly in dependency order to keep the test database clean.
  await prisma.subscription.deleteMany({
    where: { OR: [{ customerId: { in: createdUserIds } }, { cookId: { in: createdUserIds } }] },
  });
  await prisma.cookProfile.deleteMany({ where: { userId: { in: createdUserIds } } });
  await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
});

describe("subscribeToCook — capacity enforcement (ADR-004)", () => {
  it("allows a subscription when the cook has spare capacity", async () => {
    const cookId = await makeCook(2);
    const customerId = await makeCustomer();
    createdUserIds.push(cookId, customerId);

    const sub = await subscribeToCook({ customerId, cookId, startDate: new Date() });

    expect(sub.status).toBe("ACTIVE");
  });

  it("rejects a subscription once the cook is at full capacity", async () => {
    const cookId = await makeCook(1);
    const customerA = await makeCustomer();
    const customerB = await makeCustomer();
    createdUserIds.push(cookId, customerA, customerB);

    await subscribeToCook({ customerId: customerA, cookId, startDate: new Date() });

    await expect(
      subscribeToCook({ customerId: customerB, cookId, startDate: new Date() })
    ).rejects.toThrow(CookAtCapacityError);

    const activeCount = await prisma.subscription.count({
      where: { cookId, status: "ACTIVE" },
    });
    expect(activeCount).toBe(1); // the rejected attempt must not have been created
  });

  it("throws CookNotFoundError for an unknown cook", async () => {
    const customerId = await makeCustomer();
    createdUserIds.push(customerId);

    await expect(
      subscribeToCook({ customerId, cookId: "does-not-exist", startDate: new Date() })
    ).rejects.toThrow(CookNotFoundError);
  });

  it("never oversells capacity under concurrent signups (the pilot's actual failure mode)", async () => {
    const cookId = await makeCook(1);
    const customerA = await makeCustomer();
    const customerB = await makeCustomer();
    createdUserIds.push(cookId, customerA, customerB);

    const results = await Promise.allSettled([
      subscribeToCook({ customerId: customerA, cookId, startDate: new Date() }),
      subscribeToCook({ customerId: customerB, cookId, startDate: new Date() }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const activeCount = await prisma.subscription.count({
      where: { cookId, status: "ACTIVE" },
    });
    expect(activeCount).toBe(1); // capacity of 1 must never be exceeded
  });
});
