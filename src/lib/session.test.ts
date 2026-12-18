import { describe, it, expect, afterEach } from "vitest";
import { prisma } from "./prisma";
import { makeTestContext } from "./test-helpers";
import {
  verifyOtpAndCreateSession,
  validateSession,
  deleteSession,
  InvalidOtpError,
  NameRequiredError,
  DEMO_OTP_CODE,
} from "./session";

describe("verifyOtpAndCreateSession", () => {
  const ctx = makeTestContext();
  afterEach(ctx.cleanup);

  it("rejects the wrong code", async () => {
    await expect(
      verifyOtpAndCreateSession({ phone: "+911234500001", code: "000000" }),
    ).rejects.toThrow(InvalidOtpError);
  });

  it("logs in an existing user by phone, ignoring any name passed", async () => {
    const customerId = await ctx.makeCustomer();
    const customer = await prisma.user.findUniqueOrThrow({ where: { id: customerId } });

    const { user, session } = await verifyOtpAndCreateSession({
      phone: customer.phone,
      code: DEMO_OTP_CODE,
      name: "Someone Else",
    });

    expect(user.id).toBe(customerId);
    expect(user.name).toBe(customer.name); // not overwritten
    expect(session.userId).toBe(customerId);
    expect(session.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("requires a name to self-register a brand-new phone number", async () => {
    await expect(
      verifyOtpAndCreateSession({ phone: "+911234500002", code: DEMO_OTP_CODE }),
    ).rejects.toThrow(NameRequiredError);
  });

  it("self-registers a new phone number as a CUSTOMER when a name is given", async () => {
    const { user } = await verifyOtpAndCreateSession({
      phone: "+911234500003",
      code: DEMO_OTP_CODE,
      name: "  New Customer  ",
    });

    expect(user.role).toBe("CUSTOMER");
    expect(user.name).toBe("New Customer"); // trimmed
    ctx.userIds.push(user.id);
  });
});

describe("validateSession / deleteSession", () => {
  const ctx = makeTestContext();
  afterEach(ctx.cleanup);

  it("returns the user for a live session", async () => {
    const customerId = await ctx.makeCustomer();
    const session = await prisma.session.create({
      data: { userId: customerId, expiresAt: new Date(Date.now() + 60_000) },
    });

    const user = await validateSession(session.id);
    expect(user?.id).toBe(customerId);
  });

  it("returns null for an expired session", async () => {
    const customerId = await ctx.makeCustomer();
    const session = await prisma.session.create({
      data: { userId: customerId, expiresAt: new Date(Date.now() - 1000) },
    });

    expect(await validateSession(session.id)).toBeNull();
  });

  it("returns null for an unknown session id", async () => {
    expect(await validateSession("does-not-exist")).toBeNull();
  });

  it("deleteSession removes the session so it no longer validates", async () => {
    const customerId = await ctx.makeCustomer();
    const session = await prisma.session.create({
      data: { userId: customerId, expiresAt: new Date(Date.now() + 60_000) },
    });

    await deleteSession(session.id);
    expect(await validateSession(session.id)).toBeNull();
  });
});
