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
import { todayUTC, addDaysUTC, startOfWeekUTC } from "@/lib/dates";
import {
  requestOtp,
  verifyOtp,
  logout,
  requireUser,
  InvalidOtpError,
  NameRequiredError,
} from "@/lib/auth";
import {
  pauseSubscription,
  resumeSubscription,
  SubscriptionNotFoundError as PauseSubscriptionNotFoundError,
  SubscriptionNotActiveError,
  SubscriptionNotPausedError,
} from "@/lib/subscriptions";
import {
  requestSkip,
  requestReroute,
  cancelOrderRequest,
  SubscriptionNotFoundError as OrderRequestSubscriptionNotFoundError,
  OrderAlreadyInProgressError,
} from "@/lib/order-requests";
import { CutoffPassedError } from "@/lib/cutoff";

function errorMessage(err: unknown): string {
  if (
    err instanceof CookAtCapacityError ||
    err instanceof CookNotFoundError ||
    err instanceof NoRidersAvailableError ||
    err instanceof DeliveryNotFoundError ||
    err instanceof RiderMismatchError ||
    err instanceof InvalidDeliveryTransitionError ||
    err instanceof InvalidOtpError ||
    err instanceof NameRequiredError ||
    err instanceof PauseSubscriptionNotFoundError ||
    err instanceof SubscriptionNotActiveError ||
    err instanceof SubscriptionNotPausedError ||
    err instanceof OrderRequestSubscriptionNotFoundError ||
    err instanceof OrderAlreadyInProgressError ||
    err instanceof CutoffPassedError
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

/** Phase 2: skip/reroute/undo act on "tomorrow" — the next date that
 * hasn't been generated yet and is (usually) still inside the cutoff
 * window. See src/lib/cutoff.ts. */
export async function skipTomorrowAction(formData: FormData) {
  const customerId = String(formData.get("customerId"));
  const subscriptionId = String(formData.get("subscriptionId"));
  await requireUser({ userId: customerId, role: "CUSTOMER" });

  try {
    await requestSkip(customerId, subscriptionId, addDaysUTC(todayUTC(), 1));
  } catch (err) {
    redirect(`/customer/${customerId}?error=${encodeURIComponent(errorMessage(err))}`);
  }
  revalidatePath(`/customer/${customerId}`);
  redirect(`/customer/${customerId}`);
}

export async function rerouteTomorrowAction(formData: FormData) {
  const customerId = String(formData.get("customerId"));
  const subscriptionId = String(formData.get("subscriptionId"));
  const newAddress = String(formData.get("newAddress") ?? "");
  await requireUser({ userId: customerId, role: "CUSTOMER" });

  try {
    await requestReroute(customerId, subscriptionId, addDaysUTC(todayUTC(), 1), newAddress);
  } catch (err) {
    redirect(`/customer/${customerId}?error=${encodeURIComponent(errorMessage(err))}`);
  }
  revalidatePath(`/customer/${customerId}`);
  redirect(`/customer/${customerId}`);
}

export async function cancelTomorrowRequestAction(formData: FormData) {
  const customerId = String(formData.get("customerId"));
  const subscriptionId = String(formData.get("subscriptionId"));
  await requireUser({ userId: customerId, role: "CUSTOMER" });

  try {
    await cancelOrderRequest(customerId, subscriptionId, addDaysUTC(todayUTC(), 1));
  } catch (err) {
    redirect(`/customer/${customerId}?error=${encodeURIComponent(errorMessage(err))}`);
  }
  revalidatePath(`/customer/${customerId}`);
  redirect(`/customer/${customerId}`);
}

export async function pauseSubscriptionAction(formData: FormData) {
  const customerId = String(formData.get("customerId"));
  const subscriptionId = String(formData.get("subscriptionId"));
  const untilRaw = String(formData.get("until") ?? "").trim();
  const until = untilRaw ? new Date(`${untilRaw}T00:00:00Z`) : undefined;
  await requireUser({ userId: customerId, role: "CUSTOMER" });

  try {
    await pauseSubscription(customerId, subscriptionId, until);
  } catch (err) {
    redirect(`/customer/${customerId}?error=${encodeURIComponent(errorMessage(err))}`);
  }
  revalidatePath(`/customer/${customerId}`);
  redirect(`/customer/${customerId}`);
}

export async function resumeSubscriptionAction(formData: FormData) {
  const customerId = String(formData.get("customerId"));
  const subscriptionId = String(formData.get("subscriptionId"));
  await requireUser({ userId: customerId, role: "CUSTOMER" });

  try {
    await resumeSubscription(customerId, subscriptionId);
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
/** Dev-only utility: defaults to today, but accepts an override so Phase 2's
 * skip/pause/reroute requests (which target tomorrow) can be exercised
 * without waiting a real day — see /dev page's date input. */
export async function runNightlyJobAction(formData: FormData) {
  const dateRaw = String(formData.get("date") ?? "").trim();
  const date = dateRaw ? new Date(`${dateRaw}T00:00:00Z`) : todayUTC();
  let notice: string;
  try {
    const generated = await generateDailyOrdersForDate(date);
    const assigned = await assignRidersForDate(date);
    notice = `Generated ${generated.created} order(s), assigned ${assigned.assigned} delivery(ies) for ${date.toISOString().slice(0, 10)}.`;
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
