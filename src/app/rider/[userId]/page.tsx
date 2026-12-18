import { prisma } from "@/lib/prisma";
import { todayUTC } from "@/lib/dates";
import { requireUser } from "@/lib/auth";
import { Banner } from "../../components/Banner";
import { markPickedUpAction, markDeliveredAction, logoutAction } from "../../actions";

export default async function RiderPage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const { userId } = await params;
  const { error, notice } = await searchParams;
  const today = todayUTC();

  const rider = await requireUser({ userId, role: "RIDER" });

  const deliveries = await prisma.delivery.findMany({
    where: { riderId: userId, dailyOrder: { date: today } },
    include: { dailyOrder: { include: { subscription: { include: { cook: { include: { user: true } }, customer: true } } } } },
    orderBy: { id: "asc" },
  });

  return (
    <main className="mx-auto max-w-2xl p-8">
      <form action={logoutAction}>
        <button className="text-sm underline">Log out</button>
      </form>
      <h1 className="mt-2 text-2xl font-semibold">{rider.name}</h1>
      <p className="text-sm text-gray-600">Today&apos;s deliveries</p>

      <div className="mt-4">
        <Banner error={error} notice={notice} />
      </div>

      <ul className="mt-4 divide-y rounded-lg border">
        {deliveries.map((delivery) => {
          const { subscription } = delivery.dailyOrder;
          return (
            <li key={delivery.id} className="flex items-center justify-between p-4">
              <div>
                <p className="text-sm">
                  <span className="font-medium">{subscription.cook.user.name}</span>
                  {" → "}
                  <span className="font-medium">{subscription.customer.name}</span>
                </p>
                <p className="text-xs text-gray-600">{delivery.status}</p>
                {delivery.dailyOrder.deliveryAddressOverride && (
                  <p className="text-xs font-medium text-amber-700">
                    ⚠ Rerouted to: {delivery.dailyOrder.deliveryAddressOverride}
                  </p>
                )}
              </div>
              {delivery.status === "PENDING" && (
                <form action={markPickedUpAction}>
                  <input type="hidden" name="dailyOrderId" value={delivery.dailyOrderId} />
                  <input type="hidden" name="riderId" value={userId} />
                  <button className="rounded-md bg-black px-3 py-1.5 text-xs text-white">
                    Mark picked up
                  </button>
                </form>
              )}
              {delivery.status === "PICKED_UP" && (
                <form action={markDeliveredAction}>
                  <input type="hidden" name="dailyOrderId" value={delivery.dailyOrderId} />
                  <input type="hidden" name="riderId" value={userId} />
                  <button className="rounded-md bg-black px-3 py-1.5 text-xs text-white">
                    Mark delivered
                  </button>
                </form>
              )}
              {delivery.status === "DELIVERED" && (
                <span className="text-xs text-green-700">✓ Delivered</span>
              )}
            </li>
          );
        })}
        {deliveries.length === 0 && (
          <li className="p-4 text-sm text-gray-500">
            No deliveries assigned for today yet — run the nightly job from
            the /dev page.
          </li>
        )}
      </ul>
    </main>
  );
}
