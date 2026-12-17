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

function errorMessage(err: unknown): string {
  if (
    err instanceof CookAtCapacityError ||
    err instanceof CookNotFoundError ||
    err instanceof NoRidersAvailableError ||
    err instanceof DeliveryNotFoundError ||
    err instanceof RiderMismatchError ||
    err instanceof InvalidDeliveryTransitionError
  ) {
    return err.message;
  }
  // Unknown errors are a bug, not a user-facing condition — don't mask them
  // behind a generic message, but don't leak internals either.
  console.error(err);
  return "Something went wrong. Check server logs.";
}

export async function createCustomerAction(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();

  if (!name || !phone) {
    redirect(`/?error=${encodeURIComponent("Name and phone are required")}`);
  }

  // redirect() throws internally to signal Next.js — it must happen
  // outside this try block, or our own catch would intercept it and
  // report a successful signup as an error.
  let userId: string;
  try {
    const user = await prisma.user.create({ data: { name, phone, role: "CUSTOMER" } });
    userId = user.id;
  } catch (err) {
    redirect(`/?error=${encodeURIComponent(errorMessage(err))}`);
  }
  redirect(`/customer/${userId}`);
}

export async function subscribeAction(formData: FormData) {
  const customerId = String(formData.get("customerId"));
  const cookId = String(formData.get("cookId"));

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
  await calculateWeeklyPayout(cookId, startOfWeekUTC(todayUTC()));
  revalidatePath(`/cook/${cookId}`);
  redirect(`/cook/${cookId}`);
}

/** Demo-only trigger for what will be a real nightly scheduled job
 * (see docs/adr/ADR-002 — AWS EventBridge/cron is not wired up yet). Lives
 * on the home page since it's platform-wide, not scoped to one cook. */
export async function runNightlyJobAction() {
  const today = todayUTC();
  let notice: string;
  try {
    const generated = await generateDailyOrdersForDate(today);
    const assigned = await assignRidersForDate(today);
    notice = `Generated ${generated.created} order(s), assigned ${assigned.assigned} delivery(ies) for today.`;
  } catch (err) {
    redirect(`/?error=${encodeURIComponent(errorMessage(err))}`);
  }
  redirect(`/?notice=${encodeURIComponent(notice)}`);
}

export async function markPickedUpAction(formData: FormData) {
  const dailyOrderId = String(formData.get("dailyOrderId"));
  const riderId = String(formData.get("riderId"));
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
  try {
    await markDelivered(dailyOrderId, riderId);
  } catch (err) {
    redirect(`/rider/${riderId}?error=${encodeURIComponent(errorMessage(err))}`);
  }
  revalidatePath(`/rider/${riderId}`);
  redirect(`/rider/${riderId}`);
}
