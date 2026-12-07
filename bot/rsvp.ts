/**
 * "እገኛለሁ" (I'll come) in the bot: the toggle button under reminders, program confirmations and
 * /my, and what pressing it says. Pure (no grammY, no database) so every rule is testable.
 *
 * Only through Telegram, so each person counts once (one Rsvp row per subscriber and program).
 * Open until the program ends (eventEndsAt): during a program of several days people may still
 * say they are coming on a later day.
 */

import { eventEndsAt, type JubileeEvent } from "../src/lib/events";
import { escapeHtml } from "../src/lib/html";
import { eventDetails, type KeyButton } from "./messages";
import { encodeCallback } from "./picker";

export const RSVP_LABEL = "እገኛለሁ";

/** "🙋 እገኛለሁ" before, "✅ እገኛለሁ" after; with several programs in one message, each names its own. */
export function rsvpButtonText(e: Pick<JubileeEvent, "shortTitle">, going: boolean, withTitle: boolean): string {
  return `${going ? "✅" : "🙋"} ${RSVP_LABEL}${withTitle ? ` · ${e.shortTitle}` : ""}`;
}

/** Whether "እገኛለሁ" can still be pressed for a program. */
export function rsvpOpen(e: Pick<JubileeEvent, "startsAt" | "endDate">, now: number): boolean {
  return now < eventEndsAt(e);
}

/**
 * The "እገኛለሁ" rows for the programs of one message (those still open), each showing whether
 * this subscriber already said they are coming.
 */
export function rsvpButtons(
  events: readonly (Pick<JubileeEvent, "shortTitle" | "startsAt" | "endDate"> & { id: number })[],
  going: ReadonlySet<number>,
  now: number,
): KeyButton[][] {
  const open = events.filter((e) => rsvpOpen(e, now));
  return open.map((e) => [{ text: rsvpButtonText(e, going.has(e.id), events.length > 1), data: encodeCallback({ type: "rsvp", eventId: e.id }) }]);
}

/** The bits of a Telegram inline button this module reads and writes. */
export interface InlineButtonLike {
  text: string;
}

const callbackOf = (b: InlineButtonLike): string | undefined =>
  "callback_data" in b && typeof b.callback_data === "string" ? b.callback_data : undefined;

/**
 * The same keyboard with the "እገኛለሁ" button of one program relabelled, everything else as it
 * was (so a reminder keeps its other buttons). Null when the keyboard has no such button.
 */
export function relabelRsvp<T extends InlineButtonLike>(
  rows: readonly (readonly T[])[],
  event: Pick<JubileeEvent, "shortTitle"> & { id: number },
  going: boolean,
): T[][] | null {
  const data = encodeCallback({ type: "rsvp", eventId: event.id });
  let found = false;
  const next = rows.map((row) =>
    row.map((b) => {
      if (callbackOf(b) !== data) return { ...b };
      found = true;
      // Keep "· <title>" if the button had it (a message about several programs).
      return { ...b, text: rsvpButtonText(event, going, b.text.includes(" · ")) };
    }),
  );
  return found ? next : null;
}

export function rsvpToast(e: Pick<JubileeEvent, "shortTitle">, going: boolean): string {
  return going ? `✅ እንደሚገኙ ተመዝግቧል፦ ${e.shortTitle}። እናመሰግናለን!` : `«${RSVP_LABEL}» ተሰርዟል፦ ${e.shortTitle}`;
}

export const RSVP_CLOSED_TOAST = "ይህ መርሐግብር ተጠናቋል።";

export const REMIND_BUTTON = "🔔 ማሳሰቢያም ላክልኝ";

/** After "እገኛለሁ" from the program page: the program, and how to change it. */
export function rsvpConfirmMessage(e: JubileeEvent): string {
  return [
    `✅ <b>እንደሚገኙ ተመዝግቧል። እናመሰግናለን!</b>`,
    "",
    eventDetails(e),
    "",
    `ሐሳብዎን ከቀየሩ «${escapeHtml(RSVP_LABEL)}» የሚለውን ቁልፍ እንደገና ይጫኑ።`,
  ].join("\n");
}

export const RSVP_CLOSED_MESSAGE = "ይህ መርሐግብር ተጠናቋል፤ «እገኛለሁ» ማለት አይቻልም። ለሚቀጥሉት መርሐግብሮች ከታች ይመዝገቡ።";
