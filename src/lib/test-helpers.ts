import { randomUUID } from "node:crypto";
import { prisma } from "./prisma";

/**
 * Shared test fixture builder: creates users/cooks/riders and tracks their
 * ids so `cleanup()` can remove everything this test created, in FK-safe
 * order, without touching any other test's data running against the same
 * dabba_test database.
 */
export function makeTestContext() {
  const userIds: string[] = [];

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
    userIds.push(user.id);
    return user.id;
  }

  async function makeCustomer() {
    const id = randomUUID();
    const user = await prisma.user.create({
      data: { name: `Customer ${id}`, phone: `+92${id.slice(0, 10)}`, role: "CUSTOMER" },
    });
    userIds.push(user.id);
    return user.id;
  }

  async function makeRider() {
    const id = randomUUID();
    const user = await prisma.user.create({
      data: { name: `Rider ${id}`, phone: `+93${id.slice(0, 10)}`, role: "RIDER" },
    });
    userIds.push(user.id);
    return user.id;
  }

  async function cleanup() {
    // Transactional: if any step fails, nothing is partially deleted,
    // so a bug here can't leave orphaned rows for a later test run to
    // trip over (which is exactly what happened once during development —
    // see ADR-004 test fix notes in CLIENT_NOTES.md).
    await prisma.$transaction([
      prisma.session.deleteMany({ where: { userId: { in: userIds } } }),
      prisma.delivery.deleteMany({
        where: {
          OR: [
            { riderId: { in: userIds } },
            {
              dailyOrder: {
                subscription: {
                  OR: [{ customerId: { in: userIds } }, { cookId: { in: userIds } }],
                },
              },
            },
          ],
        },
      }),
      prisma.dailyOrder.deleteMany({
        where: {
          subscription: {
            OR: [{ customerId: { in: userIds } }, { cookId: { in: userIds } }],
          },
        },
      }),
      prisma.orderRequest.deleteMany({
        where: {
          subscription: {
            OR: [{ customerId: { in: userIds } }, { cookId: { in: userIds } }],
          },
        },
      }),
      prisma.cookPayout.deleteMany({ where: { cookId: { in: userIds } } }),
      prisma.subscription.deleteMany({
        where: { OR: [{ customerId: { in: userIds } }, { cookId: { in: userIds } }] },
      }),
      prisma.cookProfile.deleteMany({ where: { userId: { in: userIds } } }),
      prisma.user.deleteMany({ where: { id: { in: userIds } } }),
    ]);
  }

  return { userIds, makeCook, makeCustomer, makeRider, cleanup };
}
