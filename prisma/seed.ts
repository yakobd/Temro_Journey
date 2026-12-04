/**
 * Seed the Event table from reference/events.json. Run with `npm run db:seed`
 * (`prisma db seed`).
 *
 * Idempotent: events are upserted by slug. On an existing event only the
 * fields events.json owns are rewritten (see seedUpdateData); `published`,
 * timestamps, and optional details that events.json leaves empty keep
 * whatever was set in the database.
 */

import { createPrismaClient } from "../src/lib/db";
import { EVENT_SEEDS, seedUpdateData } from "../src/lib/events-json";

async function main() {
  const prisma = createPrismaClient();
  try {
    const existing = new Set(
      (await prisma.event.findMany({ select: { slug: true } })).map((e) => e.slug),
    );

    await prisma.$transaction(
      EVENT_SEEDS.map((seed) =>
        prisma.event.upsert({
          where: { slug: seed.slug },
          create: seed,
          update: seedUpdateData(seed),
        }),
      ),
    );

    const created = EVENT_SEEDS.filter((s) => !existing.has(s.slug)).length;
    console.log(`Seeded ${EVENT_SEEDS.length} events: ${created} created, ${EVENT_SEEDS.length - created} updated.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
