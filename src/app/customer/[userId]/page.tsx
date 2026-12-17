import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { todayUTC } from "@/lib/dates";
import { Banner } from "../../components/Banner";
import { subscribeAction } from "../../actions";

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

  const customer = await prisma.user.findUnique({ where: { id: userId, role: "CUSTOMER" } });
  if (!customer) notFound();

  const [subscriptions, cooks] = await Promise.all([
    prisma.subscription.findMany({
      where: { customerId: userId },
      include: {
        cook: { include: { user: true } },
        dailyOrders: { where: { date: today }, include: { delivery: true } },
      },
    }),
    // NOTE: User.subscriptions is the *customer*-side relation; a cook's
    // subscriber count must come from CookProfile.subscriptions instead
    // (see prisma/schema.prisma) — counting via User here would always be 0.
    prisma.cookProfile.findMany({
      include: {
        user: true,
        _count: { select: { subscriptions: { where: { status: "ACTIVE" } } } },
      },
    }),
  ]);

  const subscribedCookIds = new Set(subscriptions.map((s) => s.cookId));
  const availableCooks = cooks.filter((c) => !subscribedCookIds.has(c.userId));

  return (
    <main className="mx-auto max-w-2xl p-8">
      <Link href="/" className="text-sm underline">
        ← Home
      </Link>
      <h1 className="mt-2 text-2xl font-semibold">{customer.name}</h1>

      <div className="mt-4">
        <Banner error={error} notice={notice} />
      </div>

      <section className="mt-6 rounded-lg border p-4">
        <h2 className="font-medium">My subscriptions</h2>
        <ul className="mt-2 divide-y">
          {subscriptions.map((sub) => {
            const todayOrder = sub.dailyOrders[0];
            return (
              <li key={sub.id} className="py-2 text-sm">
                <span className="font-medium">{sub.cook.user.name}</span> —{" "}
                {sub.status}
                {todayOrder && (
                  <span className="text-gray-600">
                    {" "}
                    · today: {todayOrder.status}
                    {todayOrder.delivery ? ` (${todayOrder.delivery.status})` : ""}
                  </span>
                )}
                {!todayOrder && (
                  <span className="text-gray-500">
                    {" "}
                    · no order generated for today yet
                  </span>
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
