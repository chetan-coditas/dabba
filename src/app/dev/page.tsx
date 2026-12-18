import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { Banner } from "../components/Banner";
import { runNightlyJobAction } from "../actions";

/**
 * Development-only utility page: triggers the (not-yet-scheduled) nightly
 * job and lists every seeded/created user as a direct link into their
 * dashboard, bypassing login. There's no auth check here at all — this is
 * scaffolding for local development and demos, not a real product surface.
 *
 * MUST be removed, or properly gated behind a real ops role, before any
 * real deployment: as written, anyone who finds this URL can see every
 * user and jump straight into their dashboard.
 */
export default async function DevPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const { error, notice } = await searchParams;

  const [cooks, riders, customers] = await Promise.all([
    // Counts ACTIVE and PAUSED together to match subscribeToCook's actual
    // capacity check (src/lib/subscriptions.ts) — a paused subscriber still
    // occupies a roster slot.
    prisma.cookProfile.findMany({
      include: {
        user: true,
        _count: { select: { subscriptions: { where: { status: { in: ["ACTIVE", "PAUSED"] } } } } },
      },
    }),
    prisma.user.findMany({ where: { role: "RIDER" } }),
    prisma.user.findMany({ where: { role: "CUSTOMER" }, orderBy: { createdAt: "desc" } }),
  ]);

  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-2xl font-semibold">⚠ Dev utilities</h1>
      <p className="mt-1 text-sm text-red-700">
        No auth here, no login required — local development only. Must be
        removed or properly gated before any real deployment.
      </p>

      <Banner error={error} notice={notice} />

      <section className="mt-8 rounded-lg border p-4">
        <h2 className="font-medium">Simulate the nightly job</h2>
        <p className="mt-1 text-sm text-gray-600">
          In production this runs on a schedule (ADR-002). For this walking
          skeleton, trigger it manually to generate today&apos;s orders and
          assign riders.
        </p>
        <form action={runNightlyJobAction} className="mt-3 flex items-center gap-2">
          <input
            type="date"
            name="date"
            className="rounded-md border px-2 py-2 text-sm text-gray-600"
            title="Leave blank for today"
          />
          <button className="rounded-md bg-black px-4 py-2 text-sm text-white">
            Generate &amp; assign orders
          </button>
        </form>
      </section>

      <section className="mt-8">
        <h2 className="font-medium">Cooks</h2>
        <ul className="mt-2 divide-y rounded-lg border">
          {cooks.map((cook) => (
            <li key={cook.userId} className="flex items-center justify-between p-3">
              <div>
                <Link href={`/cook/${cook.userId}`} className="font-medium underline">
                  {cook.user.name}
                </Link>
                <p className="text-sm text-gray-600">
                  {cook._count.subscriptions}/{cook.maxDailyCapacity} slots used · ₹
                  {cook.pricePerMeal.toString()}/meal · {cook.user.phone}
                </p>
              </div>
            </li>
          ))}
          {cooks.length === 0 && (
            <li className="p-3 text-sm text-gray-500">
              No cooks yet — run <code>npm run seed</code>.
            </li>
          )}
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="font-medium">Riders</h2>
        <ul className="mt-2 divide-y rounded-lg border">
          {riders.map((rider) => (
            <li key={rider.id} className="p-3">
              <Link href={`/rider/${rider.id}`} className="font-medium underline">
                {rider.name}
              </Link>{" "}
              <span className="text-sm text-gray-600">{rider.phone}</span>
            </li>
          ))}
          {riders.length === 0 && (
            <li className="p-3 text-sm text-gray-500">
              No riders yet — run <code>npm run seed</code>.
            </li>
          )}
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="font-medium">Customers</h2>
        <ul className="mt-2 divide-y rounded-lg border">
          {customers.map((customer) => (
            <li key={customer.id} className="p-3">
              <Link href={`/customer/${customer.id}`} className="font-medium underline">
                {customer.name}
              </Link>{" "}
              <span className="text-sm text-gray-600">{customer.phone}</span>
            </li>
          ))}
          {customers.length === 0 && <li className="p-3 text-sm text-gray-500">No customers yet.</li>}
        </ul>
      </section>
    </main>
  );
}
