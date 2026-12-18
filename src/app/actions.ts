"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { subscribeToCook, CookAtCapacityError, CookNotFoundError } from "@/lib/subscriptions";
import {
  generateDailyOrdersForDate,
  assignRidersForDate,
  NoRidersAvailableError,
} from "@/lib/daily-orders";
import {
  markPickedUp,
  markDelivered,
  DeliveryNotFoundError,
  RiderMismatchError,
  InvalidDeliveryTransitionError,
} from "@/lib/delivery";
import { calculateWeeklyPayout } from "@/lib/payouts";
import { todayUTC, startOfWeekUTC } from "@/lib/dates";
import {
  requestOtp,
  verifyOtp,
  logout,
  requireUser,
  InvalidOtpError,
  NameRequiredError,
} from "@/lib/auth";

function errorMessage(err: unknown): string {
  if (
    err instanceof CookAtCapacityError ||
    err instanceof CookNotFoundError ||
    err instanceof NoRidersAvailableError ||
    err instanceof DeliveryNotFoundError ||
    err instanceof RiderMismatchError ||
    err instanceof InvalidDeliveryTransitionError ||
    err instanceof InvalidOtpError ||
    err instanceof NameRequiredError
  ) {
    return err.message;
  }
  // Unknown errors are a bug, not a user-facing condition — don't mask them
  // behind a generic message, but don't leak internals either.
  console.error(err);
  return "Something went wrong. Check server logs.";
}

/** Step 1 of login: show the (demo, pre-SMS) code for this phone and move
 * to the code-entry screen. See src/lib/auth.ts for why the code is fixed. */
export async function requestOtpAction(formData: FormData) {
  const phone = String(formData.get("phone") ?? "").trim();
  if (!phone) {
    redirect(`/?error=${encodeURIComponent("Phone number is required")}`);
  }
  const { code } = requestOtp(phone);
  redirect(
    `/?phone=${encodeURIComponent(phone)}&notice=${encodeURIComponent(
      `No SMS provider yet — your demo code is ${code}`,
    )}`,
  );
}

/** Step 2 of login: verify the code, log in (or self-register) the user,
 * and send them to the dashboard for their role. */
export async function verifyOtpAction(formData: FormData) {
  const phone = String(formData.get("phone") ?? "").trim();
  const code = String(formData.get("code") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim() || undefined;

  // redirect() throws internally to signal Next.js — it must happen
  // outside this try block, or our own catch would intercept it and
  // report a successful login as an error.
  let destination: string;
  try {
    const user = await verifyOtp({ phone, code, name });
    destination = `/${user.role.toLowerCase()}/${user.id}`;
  } catch (err) {
    redirect(`/?phone=${encodeURIComponent(phone)}&error=${encodeURIComponent(errorMessage(err))}`);
  }
  redirect(destination);
}

export async function logoutAction() {
  await logout();
  redirect("/");
}

export async function subscribeAction(formData: FormData) {
  const customerId = String(formData.get("customerId"));
  const cookId = String(formData.get("cookId"));
  await requireUser({ userId: customerId, role: "CUSTOMER" });

  try {
    await subscribeToCook({ customerId, cookId, startDate: todayUTC() });
  } catch (err) {
    redirect(`/customer/${customerId}?error=${encodeURIComponent(errorMessage(err))}`);
  }
  revalidatePath(`/customer/${customerId}`);
  redirect(`/customer/${customerId}`);
}

export async function setWeeklyMenuAction(formData: FormData) {
  const cookId = String(formData.get("cookId"));
  await requireUser({ userId: cookId, role: "COOK" });

  const itemsRaw = String(formData.get("items") ?? "");
  const items = itemsRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const weekStartDate = startOfWeekUTC(todayUTC());

  await prisma.weeklyMenu.upsert({
    where: { cookId_weekStartDate: { cookId, weekStartDate } },
    create: { cookId, weekStartDate, items },
    update: { items },
  });

  revalidatePath(`/cook/${cookId}`);
  redirect(`/cook/${cookId}`);
}

export async function calculatePayoutAction(formData: FormData) {
  const cookId = String(formData.get("cookId"));
  await requireUser({ userId: cookId, role: "COOK" });

  await calculateWeeklyPayout(cookId, startOfWeekUTC(todayUTC()));
  revalidatePath(`/cook/${cookId}`);
  redirect(`/cook/${cookId}`);
}

/** Demo-only trigger for what will be a real nightly scheduled job
 * (see docs/adr/ADR-002 — AWS EventBridge/cron is not wired up yet). Lives
 * on the unauthenticated /dev utility page, not the real product surface —
 * there's no ops login yet (Phase 2+) to gate it behind. */
export async function runNightlyJobAction() {
  const today = todayUTC();
  let notice: string;
  try {
    const generated = await generateDailyOrdersForDate(today);
    const assigned = await assignRidersForDate(today);
    notice = `Generated ${generated.created} order(s), assigned ${assigned.assigned} delivery(ies) for today.`;
  } catch (err) {
    redirect(`/dev?error=${encodeURIComponent(errorMessage(err))}`);
  }
  redirect(`/dev?notice=${encodeURIComponent(notice)}`);
}

export async function markPickedUpAction(formData: FormData) {
  const dailyOrderId = String(formData.get("dailyOrderId"));
  const riderId = String(formData.get("riderId"));
  await requireUser({ userId: riderId, role: "RIDER" });

  try {
    await markPickedUp(dailyOrderId, riderId);
  } catch (err) {
    redirect(`/rider/${riderId}?error=${encodeURIComponent(errorMessage(err))}`);
  }
  revalidatePath(`/rider/${riderId}`);
  redirect(`/rider/${riderId}`);
}

export async function markDeliveredAction(formData: FormData) {
  const dailyOrderId = String(formData.get("dailyOrderId"));
  const riderId = String(formData.get("riderId"));
  await requireUser({ userId: riderId, role: "RIDER" });

  try {
    await markDelivered(dailyOrderId, riderId);
  } catch (err) {
    redirect(`/rider/${riderId}?error=${encodeURIComponent(errorMessage(err))}`);
  }
  revalidatePath(`/rider/${riderId}`);
  redirect(`/rider/${riderId}`);
}
