/**
 * The public "እገኛለሁ" count on a program page, shown only when the committee turned it on for
 * that program (Event.showRsvpCount). Digits, as for the program count ("14 መርሐግብሮች"). Pure.
 */
export function rsvpCountText(count: number | null | undefined): string | null {
  if (!count || count < 1) return null;
  if (count === 1) return "አንድ ሰው እንደሚገኝ ገልጿል";
  return `${count} ሰዎች እንደሚገኙ ገልጸዋል`;
}
