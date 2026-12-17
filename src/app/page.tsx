import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { Banner } from "./components/Banner";
import { createCustomerAction, runNightlyJobAction } from "./actions";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const { error, notice } = await searchParams;

  const [cooks, riders, customers] = await Promise.all([
    // NOTE: User.subscriptions is the *customer*-side relation; a cook's
    // subscriber count must come from CookProfile.subscriptions instead
    // (see prisma/schema.prisma) — counting via User here would always be 0.
    prisma.cookProfile.findMany({
      include: {
        user: true,
        _count: { select: { subscriptions: { where: { status: "ACTIVE" } } } },
      },
    }),
    prisma.user.findMany({ where: { role: "RIDER" } }),
    prisma.user.findMany({ where: { role: "CUSTOMER" }, orderBy: { createdAt: "desc" } }),
  ]);

  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-2xl font-semibold">Dabba — Phase 1 walking skeleton</h1>
      <p className="mt-1 text-sm text-gray-600">
        No login yet (auth is next) — pick a role below to act as that person.
      </p>

      <Banner error={error} notice={notice} />

      <section className="mt-8 rounded-lg border p-4">
        <h2 className="font-medium">Simulate the nightly job</h2>
        <p className="mt-1 text-sm text-gray-600">
          In production this runs on a schedule (ADR-002). For this walking
          skeleton, trigger it manually to generate today&apos;s orders and
          assign riders.
        </p>
        <form action={runNightlyJobAction} className="mt-3">
          <button className="rounded-md bg-black px-4 py-2 text-sm text-white">
            Generate &amp; assign today&apos;s orders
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
                  {cook.pricePerMeal.toString()}/meal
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
              </Link>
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
              </Link>
            </li>
          ))}
          {customers.length === 0 && (
            <li className="p-3 text-sm text-gray-500">No customers yet.</li>
          )}
        </ul>

        <form action={createCustomerAction} className="mt-3 flex gap-2">
          <input
            name="name"
            placeholder="Name"
            required
            className="flex-1 rounded-md border px-3 py-2 text-sm"
          />
          <input
            name="phone"
            placeholder="Phone (e.g. +91...)"
            required
            className="flex-1 rounded-md border px-3 py-2 text-sm"
          />
          <button className="rounded-md bg-black px-4 py-2 text-sm text-white">
            Add customer
          </button>
        </form>
      </section>
    </main>
  );
}
