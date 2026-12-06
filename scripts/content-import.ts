/**
 * Load the program pages' text and the month themes from reference/event-content.json into the
 * database. Safe on production and safe to run again: it only fills fields that are still empty
 * and that no admin has ever edited (src/lib/content-import.ts). It never overwrites anything,
 * never touches dates, and skips programs the database does not have.
 *
 *   npm run content:import              (write)
 *   npm run content:import -- --dry-run (only show what it would write)
 *
 * Every fill is recorded in the audit log under "ከይዘት ፋይሉ የገባ". The site shows the new text
 * within a minute (its cache is refreshed every 60 seconds).
 */

import "../bot/env";

import { parseArgs } from "node:util";
import { Prisma } from "../src/generated/prisma/client";
import { IMPORT_AUDIT_NAME, auditedFields, planContentImport } from "../src/lib/content-import";
import { getPrisma } from "../src/lib/db";
import { eventContentFromJson } from "../src/lib/event-content";

async function main() {
  const { values } = parseArgs({ options: { "dry-run": { type: "boolean", default: false } } });
  const dryRun = values["dry-run"];
  const file = eventContentFromJson();
  const db = getPrisma();

  try {
    const [events, themes, audits] = await Promise.all([
      db.event.findMany({ select: { id: true, slug: true, intro: true, content: true, goals: true } }),
      db.monthTheme.findMany({ select: { month: true, name: true, purpose: true } }),
      db.adminAudit.findMany({ select: { eventId: true, month: true, changes: true } }),
    ]);
    const plan = planContentImport(file, events, themes, auditedFields(audits));

    for (const w of plan.warnings) console.warn(`Warning: ${w}`);
    for (const e of plan.events) console.log(`${dryRun ? "Would fill" : "Fill"} ${e.slug}: ${e.changes.map((c) => c.field).join(", ")}`);
    for (const m of plan.months) console.log(`${dryRun ? "Would fill" : "Fill"} month ${m.month}: ${m.changes.map((c) => c.field).join(", ")}`);
    if (plan.kept.length > 0) console.log(`Left alone (already set, or edited on the admin page): ${plan.kept.join(", ")}`);

    if (plan.events.length === 0 && plan.months.length === 0) {
      console.log("Nothing to fill: the database already has everything event-content.json has.");
      return;
    }
    if (dryRun) {
      console.log("Dry run: nothing was written.");
      return;
    }

    const audit = (changes: unknown) => ({
      telegramUserId: BigInt(0),
      adminName: IMPORT_AUDIT_NAME,
      changes: changes as Prisma.InputJsonValue,
    });
    await db.$transaction(async (tx) => {
      for (const e of plan.events) {
        // Fill only while still empty, in case an admin saved something since the plan was made.
        const where: Prisma.EventWhereInput = { id: e.id };
        if ("intro" in e.data) where.intro = null;
        if ("content" in e.data) where.content = { isEmpty: true };
        if ("goals" in e.data) where.goals = { isEmpty: true };
        const { count } = await tx.event.updateMany({ where, data: e.data });
        if (count === 1) await tx.adminAudit.create({ data: { eventId: e.id, ...audit(e.changes) } });
        else console.warn(`Warning: ${e.slug} changed meanwhile; left alone.`);
      }
      for (const m of plan.months) {
        if (m.exists) {
          const where: Prisma.MonthThemeWhereInput = { month: m.month };
          if ("name" in m.data) where.name = null;
          if ("purpose" in m.data) where.purpose = null;
          const { count } = await tx.monthTheme.updateMany({ where, data: m.data });
          if (count !== 1) {
            console.warn(`Warning: month ${m.month} changed meanwhile; left alone.`);
            continue;
          }
        } else {
          const { count } = await tx.monthTheme.createMany({ data: [{ month: m.month, ...m.data }], skipDuplicates: true });
          if (count !== 1) {
            console.warn(`Warning: month ${m.month} was saved meanwhile; left alone.`);
            continue;
          }
        }
        await tx.adminAudit.create({ data: { month: m.month, ...audit(m.changes) } });
      }
    });
    console.log(`Done: ${plan.events.length} programs and ${plan.months.length} month themes filled. The site shows them within a minute.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
