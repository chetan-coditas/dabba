import "dotenv/config"; // tsx doesn't load .env on its own
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

// Standalone script — doesn't import src/lib/prisma.ts's dev-mode global
// singleton, since this runs once and exits.
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  const existingCook = await prisma.user.findFirst({ where: { role: "COOK" } });
  if (existingCook) {
    console.log("Demo cook already exists — skipping seed (safe to re-run).");
    return;
  }

  const cook = await prisma.user.create({
    data: {
      name: "Kamla Didi",
      phone: "+919800000001",
      role: "COOK",
      cookProfile: {
        create: {
          cuisineTags: ["north-indian", "jain-available"],
          pricePerMeal: "120.00",
          maxDailyCapacity: 2, // deliberately small so capacity enforcement is easy to see in the demo
        },
      },
    },
  });

  await prisma.user.create({
    data: { name: "Suresh (Rider)", phone: "+919800000002", role: "RIDER" },
  });

  console.log(`Seeded demo cook ${cook.name} (${cook.id}) and one rider.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
