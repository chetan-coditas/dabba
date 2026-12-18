import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Role, User } from "@prisma/client";
import { verifyOtpAndCreateSession, validateSession, deleteSession, DEMO_OTP_CODE } from "./session";

export { InvalidOtpError, NameRequiredError, DEMO_OTP_CODE } from "./session";

const SESSION_COOKIE = "dabba_session";

/** Returns the login code to show for `phone`. Always the fixed demo code
 * until a real SMS provider is integrated (see DEMO_OTP_CODE in session.ts). */
export function requestOtp(phone: string): { code: string } {
  void phone;
  return { code: DEMO_OTP_CODE };
}

/** Verifies the OTP, creates a database session, and sets the session cookie. */
export async function verifyOtp(params: {
  phone: string;
  code: string;
  name?: string;
}): Promise<User> {
  const { user, session } = await verifyOtpAndCreateSession(params);

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, session.id, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: session.expiresAt,
  });

  return user;
}

export async function logout(): Promise<void> {
  const cookieStore = await cookies();
  const sessionId = cookieStore.get(SESSION_COOKIE)?.value;
  if (sessionId) {
    await deleteSession(sessionId);
  }
  cookieStore.delete(SESSION_COOKIE);
}

/** Reads and validates the current session's user, or null if none/expired. */
export async function getCurrentUser(): Promise<User | null> {
  const cookieStore = await cookies();
  const sessionId = cookieStore.get(SESSION_COOKIE)?.value;
  if (!sessionId) return null;
  return validateSession(sessionId);
}

/**
 * Authorization guard for the role-based dashboard pages: redirects to the
 * login page unless the current session belongs to exactly the expected
 * user and role. Being logged in is not enough — a customer must not be
 * able to view another customer's (or a cook's/rider's) dashboard just by
 * changing the URL.
 */
export async function requireUser(expected: { userId: string; role: Role }): Promise<User> {
  const user = await getCurrentUser();
  if (!user || user.id !== expected.userId || user.role !== expected.role) {
    redirect("/");
  }
  return user;
}
