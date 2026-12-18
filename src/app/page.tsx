import { prisma } from "@/lib/prisma";
import { Banner } from "./components/Banner";
import { requestOtpAction, verifyOtpAction } from "./actions";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ phone?: string; error?: string; notice?: string }>;
}) {
  const { phone, error, notice } = await searchParams;

  // A phone with no existing account needs a name to self-register — shown
  // only once we know the phone, so the first screen stays a single field.
  const isNewPhone = phone
    ? !(await prisma.user.findUnique({ where: { phone }, select: { id: true } }))
    : false;

  return (
    <main className="mx-auto max-w-md p-8">
      <h1 className="text-2xl font-semibold">Dabba</h1>
      <p className="mt-1 text-sm text-gray-600">Home-cook subscription marketplace.</p>

      <Banner error={error} notice={notice} />

      {!phone ? (
        <form action={requestOtpAction} className="mt-8 space-y-3">
          <label className="block text-sm font-medium">Phone number</label>
          <input
            name="phone"
            placeholder="+91..."
            required
            className="w-full rounded-md border px-3 py-2 text-sm"
          />
          <button className="w-full rounded-md bg-black px-4 py-2 text-sm text-white">
            Send login code
          </button>
        </form>
      ) : (
        <form action={verifyOtpAction} className="mt-8 space-y-3">
          <input type="hidden" name="phone" value={phone} />
          <p className="text-sm text-gray-600">
            Code for <span className="font-medium">{phone}</span>
          </p>
          {isNewPhone && (
            <>
              <label className="block text-sm font-medium">Your name</label>
              <input
                name="name"
                placeholder="Name"
                required
                className="w-full rounded-md border px-3 py-2 text-sm"
              />
            </>
          )}
          <label className="block text-sm font-medium">Login code</label>
          <input
            name="code"
            placeholder="6-digit code"
            required
            className="w-full rounded-md border px-3 py-2 text-sm"
          />
          <button className="w-full rounded-md bg-black px-4 py-2 text-sm text-white">
            {isNewPhone ? "Create account & log in" : "Log in"}
          </button>
        </form>
      )}

      <p className="mt-6 text-xs text-gray-400">
        Phone + OTP login (ADR-002). No SMS provider is wired up yet — the login
        code is shown to you directly above instead of being texted.
      </p>
    </main>
  );
}
