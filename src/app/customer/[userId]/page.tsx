import { prisma } from "@/lib/prisma";
import { todayUTC, addDaysUTC } from "@/lib/dates";
import { canModifyOrderForDate } from "@/lib/cutoff";
import { requireUser } from "@/lib/auth";
import { Banner } from "../../components/Banner";
import {
  subscribeAction,
  logoutAction,
  skipTomorrowAction,
  rerouteTomorrowAction,
  cancelTomorrowRequestAction,
  pauseSubscriptionAction,
  resumeSubscriptionAction,
} from "../../actions";

export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const { userId } = await params;
  const { error, notice } = await searchParams;
  const today = todayUTC();
  const tomorrow = addDaysUTC(today, 1);
  const canModifyTomorrow = canModifyOrderForDate(tomorrow);

  const customer = await requireUser({ userId, role: "CUSTOMER" });

  const [subscriptions, cooks] = await Promise.all([
    prisma.subscription.findMany({
      where: { customerId: userId },
      include: {
        cook: { include: { user: true } },
        dailyOrders: { where: { date: today }, include: { delivery: true } },
        orderRequests: { where: { date: tomorrow } },
      },
    }),
    // NOTE: User.subscriptions is the *customer*-side relation; a cook's
    // subscriber count must come from CookProfile.subscriptions instead
    // (see prisma/schema.prisma) — counting via User here would always be 0.
    // Counts ACTIVE and PAUSED together to match subscribeToCook's actual
    // capacity check (src/lib/subscriptions.ts) — a paused subscriber still
    // occupies a roster slot.
    prisma.cookProfile.findMany({
      include: {
        user: true,
        _count: { select: { subscriptions: { where: { status: { in: ["ACTIVE", "PAUSED"] } } } } },
      },
    }),
  ]);

  const subscribedCookIds = new Set(subscriptions.map((s) => s.cookId));
  const availableCooks = cooks.filter((c) => !subscribedCookIds.has(c.userId));

  return (
    <main className="mx-auto max-w-2xl p-8">
      <form action={logoutAction}>
        <button className="text-sm underline">Log out</button>
      </form>
      <h1 className="mt-2 text-2xl font-semibold">{customer.name}</h1>

      <div className="mt-4">
        <Banner error={error} notice={notice} />
      </div>

      <section className="mt-6 rounded-lg border p-4">
        <h2 className="font-medium">My subscriptions</h2>
        <ul className="mt-2 divide-y">
          {subscriptions.map((sub) => {
            const todayOrder = sub.dailyOrders[0];
            const tomorrowRequest = sub.orderRequests[0];
            return (
              <li key={sub.id} className="py-3 text-sm">
                <div>
                  <span className="font-medium">{sub.cook.user.name}</span> — {sub.status}
                  {sub.status === "PAUSED" && sub.pausedUntil && (
                    <span className="text-gray-600">
                      {" "}
                      until {sub.pausedUntil.toISOString().slice(0, 10)}
                    </span>
                  )}
                  {todayOrder && (
                    <span className="text-gray-600">
                      {" "}
                      · today: {todayOrder.status}
                      {todayOrder.delivery ? ` (${todayOrder.delivery.status})` : ""}
                    </span>
                  )}
                  {!todayOrder && (
                    <span className="text-gray-500"> · no order generated for today yet</span>
                  )}
                </div>

                {sub.status === "ACTIVE" && (
                  <div className="mt-2 space-y-2 border-t pt-2">
                    <p className="text-xs text-gray-600">
                      Tomorrow ({tomorrow.toISOString().slice(0, 10)}):{" "}
                      {tomorrowRequest?.type === "SKIP" && "skip requested"}
                      {tomorrowRequest?.type === "REROUTE" &&
                        `reroute to "${tomorrowRequest.newAddress}" requested`}
                      {!tomorrowRequest && "scheduled as normal"}
                      {!canModifyTomorrow && " — cutoff has passed, locked in"}
                    </p>
                    {canModifyTomorrow && (
                      <div className="flex flex-wrap items-center gap-2">
                        {!tomorrowRequest && (
                          <>
                            <form action={skipTomorrowAction}>
                              <input type="hidden" name="customerId" value={userId} />
                              <input type="hidden" name="subscriptionId" value={sub.id} />
                              <button className="rounded-md border px-2 py-1 text-xs">
                                Skip tomorrow
                              </button>
                            </form>
                            <form action={rerouteTomorrowAction} className="flex gap-1">
                              <input type="hidden" name="customerId" value={userId} />
                              <input type="hidden" name="subscriptionId" value={sub.id} />
                              <input
                                name="newAddress"
                                placeholder="New address"
                                required
                                className="rounded-md border px-2 py-1 text-xs"
                              />
                              <button className="rounded-md border px-2 py-1 text-xs">
                                Reroute
                              </button>
                            </form>
                          </>
                        )}
                        {tomorrowRequest && (
                          <form action={cancelTomorrowRequestAction}>
                            <input type="hidden" name="customerId" value={userId} />
                            <input type="hidden" name="subscriptionId" value={sub.id} />
                            <button className="rounded-md border px-2 py-1 text-xs">
                              Undo
                            </button>
                          </form>
                        )}
                        <form action={pauseSubscriptionAction} className="flex items-center gap-1">
                          <input type="hidden" name="customerId" value={userId} />
                          <input type="hidden" name="subscriptionId" value={sub.id} />
                          <input
                            type="date"
                            name="until"
                            className="rounded-md border px-2 py-1 text-xs text-gray-600"
                          />
                          <button className="rounded-md border px-2 py-1 text-xs">
                            Pause
                          </button>
                        </form>
                      </div>
                    )}
                  </div>
                )}

                {sub.status === "PAUSED" && (
                  <form action={resumeSubscriptionAction} className="mt-2 border-t pt-2">
                    <input type="hidden" name="customerId" value={userId} />
                    <input type="hidden" name="subscriptionId" value={sub.id} />
                    <button className="rounded-md border px-2 py-1 text-xs">Resume</button>
                  </form>
                )}
              </li>
            );
          })}
          {subscriptions.length === 0 && (
            <li className="py-2 text-sm text-gray-500">No subscriptions yet.</li>
          )}
        </ul>
      </section>

      <section className="mt-6 rounded-lg border p-4">
        <h2 className="font-medium">Available cooks</h2>
        <ul className="mt-2 divide-y">
          {availableCooks.map((cook) => {
            const full = cook._count.subscriptions >= cook.maxDailyCapacity;
            return (
              <li key={cook.userId} className="flex items-center justify-between py-2 text-sm">
                <div>
                  <span className="font-medium">{cook.user.name}</span>{" "}
                  <span className="text-gray-600">
                    ₹{cook.pricePerMeal.toString()}/meal · {cook._count.subscriptions}/
                    {cook.maxDailyCapacity} slots used
                  </span>
                </div>
                <form action={subscribeAction}>
                  <input type="hidden" name="customerId" value={userId} />
                  <input type="hidden" name="cookId" value={cook.userId} />
                  <button
                    className="rounded-md bg-black px-3 py-1.5 text-xs text-white disabled:opacity-40"
                    disabled={full}
                  >
                    {full ? "Full — waitlist not built yet" : "Subscribe"}
                  </button>
                </form>
              </li>
            );
          })}
          {availableCooks.length === 0 && (
            <li className="py-2 text-sm text-gray-500">
              No more cooks to subscribe to.
            </li>
          )}
        </ul>
      </section>
    </main>
  );
}
