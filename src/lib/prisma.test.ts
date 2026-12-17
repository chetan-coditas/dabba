import { describe, it, expect, afterAll } from "vitest";
import { prisma } from "./prisma";

describe("prisma client", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("connects to the database and can run a query", async () => {
    const result = await prisma.$queryRaw<{ one: number }[]>`SELECT 1 as one`;
    expect(result[0].one).toBe(1);
  });

  it("can create and read back a user", async () => {
    const user = await prisma.user.create({
      data: { name: "Smoke Test Cook", phone: "+910000000001", role: "COOK" },
    });
    const found = await prisma.user.findUnique({ where: { id: user.id } });
    expect(found?.name).toBe("Smoke Test Cook");
    await prisma.user.delete({ where: { id: user.id } });
  });
});
