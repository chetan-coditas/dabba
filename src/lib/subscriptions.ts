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

    const activeCount = await tx.subscription.count({
      where: { cookId, status: "ACTIVE" },
    });

    if (activeCount >= cook.maxDailyCapacity) {
      throw new CookAtCapacityError(cookId);
    }

    return tx.subscription.create({
      data: { customerId, cookId, startDate, status: "ACTIVE" },
    });
  });
}
