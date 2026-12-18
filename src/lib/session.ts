import type { Session, User } from "@prisma/client";
import { prisma } from "./prisma";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

// No SMS provider is wired up yet (ADR-002 follow-up — see CLIENT_NOTES.md).
// Standing in for one with a fixed demo code, so phone+OTP login can be
// built, used and tested end to end today; swapping in a real provider only
// touches this constant and whatever shows it to the user, nothing else.
// NEVER do this in a real deployment — anyone could log in as anyone.
export const DEMO_OTP_CODE = "123456";

export class InvalidOtpError extends Error {
  constructor() {
    super(`That code is incorrect — use the demo code ${DEMO_OTP_CODE}`);
    this.name = "InvalidOtpError";
  }
}

export class NameRequiredError extends Error {
  constructor() {
    super("Name is required for a new account");
    this.name = "NameRequiredError";
  }
}

/**
 * Verifies `code` for `phone` and returns the logged-in user, creating a
 * database session for them. Logs in an existing user by phone, or
 * self-registers a new CUSTOMER — cooks/riders are onboarded operationally,
 * not via self-serve signup, so `name` is only required (and used) when the
 * phone has no existing account.
 *
 * Deliberately has no dependency on `next/headers`: this is the part of
 * login that's pure database logic and unit-testable on its own. Setting
 * the actual session cookie is the caller's job (see src/lib/auth.ts),
 * since `cookies()` only works inside a real Next.js request.
 */
export async function verifyOtpAndCreateSession(params: {
  phone: string;
  code: string;
  name?: string;
}): Promise<{ user: User; session: Session }> {
  const { phone, code, name } = params;

  if (code !== DEMO_OTP_CODE) {
    throw new InvalidOtpError();
  }

  let user = await prisma.user.findUnique({ where: { phone } });

  if (!user) {
    if (!name || name.trim().length === 0) {
      throw new NameRequiredError();
    }
    user = await prisma.user.create({
      data: { name: name.trim(), phone, role: "CUSTOMER" },
    });
  }

  const session = await prisma.session.create({
    data: { userId: user.id, expiresAt: new Date(Date.now() + SESSION_TTL_MS) },
  });

  return { user, session };
}

/** Looks up a session by id and returns its user, or null if missing/expired. */
export async function validateSession(sessionId: string): Promise<User | null> {
  const session = await prisma.session.findUnique({
    where: { id: sessionId },
    include: { user: true },
  });

  if (!session || session.expiresAt < new Date()) {
    return null;
  }

  return session.user;
}

export async function deleteSession(sessionId: string): Promise<void> {
  await prisma.session.deleteMany({ where: { id: sessionId } });
}
