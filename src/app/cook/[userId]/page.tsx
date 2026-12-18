import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { startOfWeekUTC, todayUTC } from "@/lib/dates";
import { requireUser } from "@/lib/auth";
import { Banner } from "../../components/Banner";
import { setWeeklyMenuAction, calculatePayoutAction, logoutAction } from "../../actions";

export default async function CookPage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const { userId } = await params;
  const { error, notice } = await searchParams;
  const weekStart = startOfWeekUTC(todayUTC());

  const cook = await requireUser({ userId, role: "COOK" });
  const cookProfile = await prisma.cookProfile.findUnique({ where: { userId } });
  if (!cookProfile) notFound();

  const [rosterSubscriptions, thisWeekMenu, thisWeekPayout] = await Promise.all([
    // ACTIVE and PAUSED together: both occupy a roster slot (see
    // subscribeToCook's capacity check in src/lib/subscriptions.ts) — a
    // paused subscriber is still the cook's subscriber, just not ordering
    // right now.
    prisma.subscription.findMany({
      where: { cookId: userId, status: { in: ["ACTIVE", "PAUSED"] } },
      include: { customer: true },
    }),
    prisma.weeklyMenu.findUnique({
      where: { cookId_weekStartDate: { cookId: userId, weekStartDate: weekStart } },
    }),
    prisma.cookPayout.findUnique({
      where: { cookId_weekStartDate: { cookId: userId, weekStartDate: weekStart } },
    }),
  ]);

  return (
    <main className="mx-auto max-w-2xl p-8">
      <form action={logoutAction}>
        <button className="text-sm underline">Log out</button>
      </form>
      <h1 className="mt-2 text-2xl font-semibold">{cook.name}</h1>
      <p className="text-sm text-gray-600">
        {rosterSubscriptions.length}/{cookProfile.maxDailyCapacity} daily
        slots used · ₹{cookProfile.pricePerMeal.toString()}/meal
      </p>

      <div className="mt-4">
        <Banner error={error} notice={notice} />
      </div>

      <section className="mt-6 rounded-lg border p-4">
        <h2 className="font-medium">This week&apos;s menu</h2>
        <p className="mt-1 text-sm text-gray-600">
          {thisWeekMenu ? thisWeekMenu.items.join(", ") : "Not set yet."}
        </p>
        <form action={setWeeklyMenuAction} className="mt-3 flex gap-2">
          <input type="hidden" name="cookId" value={userId} />
          <input
            name="items"
            placeholder="dal, rice, sabzi, roti"
            defaultValue={thisWeekMenu?.items.join(", ")}
            className="flex-1 rounded-md border px-3 py-2 text-sm"
          />
          <button className="rounded-md bg-black px-4 py-2 text-sm text-white">
            Save menu
          </button>
        </form>
      </section>

      <section className="mt-6 rounded-lg border p-4">
        <h2 className="font-medium">Subscribers ({rosterSubscriptions.length})</h2>
        <ul className="mt-2 divide-y">
          {rosterSubscriptions.map((sub) => (
            <li key={sub.id} className="py-2 text-sm">
              {sub.customer.name}
              {sub.status === "PAUSED" && (
                <span className="text-gray-500">
                  {" "}
                  — paused{sub.pausedUntil ? ` until ${sub.pausedUntil.toISOString().slice(0, 10)}` : ""}
                </span>
              )}
            </li>
          ))}
          {rosterSubscriptions.length === 0 && (
            <li className="py-2 text-sm text-gray-500">No subscribers yet.</li>
          )}
        </ul>
      </section>

      <section className="mt-6 rounded-lg border p-4">
        <h2 className="font-medium">This week&apos;s payout</h2>
        <p className="mt-1 text-sm text-gray-600">
          {thisWeekPayout
            ? `₹${thisWeekPayout.amount.toString()} (${thisWeekPayout.status}) — pays only for delivered meals, commission rate is a placeholder (see ADR-002 / open question #7).`
            : "Not calculated yet for this week."}
        </p>
        <form action={calculatePayoutAction} className="mt-3">
          <input type="hidden" name="cookId" value={userId} />
          <button className="rounded-md bg-black px-4 py-2 text-sm text-white">
            Calculate this week&apos;s payout
          </button>
        </form>
      </section>
    </main>
  );
}
