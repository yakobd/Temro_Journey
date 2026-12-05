/**
 * Who would get which reminder at a given moment. Reads the database, sends
 * nothing, writes nothing.
 *
 *   npm run reminders:preview -- --at "2026-12-13T09:00:00+03:00"
 *   npm run reminders:preview 2026-12-13T09:00:00+03:00   (same, works in PowerShell too)
 *   npm run reminders:preview            (now)
 */

import "../env";

import { parseArgs } from "node:util";
import { formatEthiopianLong, toAddis } from "../../src/lib/ethiopian-date";
import { getPrisma } from "../../src/lib/db";
import { reminderDeadline, reminderSchedule } from "../../src/lib/reminders";
import { groupBySendTime } from "../due";
import { describeReminder, findDueReminders } from "../reminder-run";

const pad = (n: number) => String(n).padStart(2, "0");
function addisText(ms: number): string {
  const a = toAddis(ms);
  return `${a.year}-${pad(a.month)}-${pad(a.day)} ${pad(a.hour)}:${pad(a.minute)} Addis`;
}

async function main() {
  const { values, positionals } = parseArgs({ options: { at: { type: "string" } }, allowPositionals: true });
  // PowerShell drops the "--", so npm keeps "--at" for itself and passes only the date: accept a bare date too.
  const at = values.at ?? positionals[0];
  const now = at === undefined ? Date.now() : Date.parse(at);
  if (Number.isNaN(now)) {
    console.error(`--at must be a date and time, e.g. "2026-12-13T09:00:00+03:00" (got "${at}")`);
    process.exit(1);
  }

  const db = getPrisma();
  try {
    const data = await findDueReminders(db, now);
    const today = toAddis(now);
    const isToday = (ms: number) => {
      const a = toAddis(ms);
      return a.year === today.year && a.month === today.month && a.day === today.day;
    };

    console.log(`Reminder preview at ${addisText(now)} (${formatEthiopianLong(now)}). Nothing is sent or written.\n`);

    // Send times on this day, whether or not anyone is subscribed.
    const published = [...data.events.values()].filter((e) => e.row.published);
    const slots = published.flatMap((e) =>
      reminderSchedule(e.jubilee).filter((r) => isToday(r.at)).map((r) => ({ event: e, ...r })),
    );

    if (slots.length === 0) {
      const next = published
        .flatMap((e) => reminderSchedule(e.jubilee).map((r) => ({ slug: e.row.slug, ...r })))
        .filter((r) => r.at > now)
        .sort((a, b) => a.at - b.at)
        .slice(0, 3);
      console.log("No reminders are scheduled on this day.");
      if (next.length > 0) {
        console.log("Next send times:");
        for (const r of next) console.log(`  ${addisText(r.at)}  ${r.slug}  -${r.offsetDays}d`);
      }
      return;
    }

    console.log("Send times today:");
    for (const s of slots) {
      const state = now < s.at ? "not yet" : now <= reminderDeadline(s.at) ? "window open" : "past the 21:00 deadline";
      const recipients = data.result.due.filter((r) => r.eventId === s.event.row.id && r.offsetDays === s.offsetDays).length;
      console.log(
        `  ${s.event.row.slug}  -${s.offsetDays}d  at ${addisText(s.at).slice(11)}  (${state})  ${recipients} to send`,
      );
    }

    const batches = groupBySendTime(data.result.due);
    console.log(`\nWould send now (${data.result.due.length} reminders in ${batches.length} messages):`);
    for (const b of batches) {
      const what = b.reminders.map((r) => describeReminder(r, data)).join("\n    + ");
      console.log(`  ${what}${b.reminders.length > 1 ? `\n    (one message with ${b.reminders.length} reminders)` : ""}`);
    }
    if (data.result.due.length === 0) console.log("  nobody");

    if (data.result.missed.length > 0) {
      console.log(`\nWould skip, past the 21:00 deadline (${data.result.missed.length}):`);
      for (const r of data.result.missed) console.log(`  ${describeReminder(r, data)}`);
    }
  } finally {
    await db.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
