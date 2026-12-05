/**
 * ADMIN_CHAT_IDS: the Telegram ids of the committee members who administer
 * the site and the bot. Shared by the bot (run summaries, /admin) and the
 * web app (admin pages). For a private chat the chat id is the user's id.
 */

/** "123, -1001234" → [123, -1001234]. Chat ids are integers (negative for groups). */
export function parseAdminChatIds(raw: string | undefined): { ids: number[]; invalid: string[] } {
  const ids: number[] = [];
  const invalid: string[] = [];
  for (const part of (raw ?? "").split(",").map((s) => s.trim()).filter(Boolean)) {
    if (/^-?\d{1,16}$/.test(part)) {
      const id = Number(part);
      if (!ids.includes(id)) ids.push(id);
    } else {
      invalid.push(part);
    }
  }
  return { ids, invalid };
}

/** The admin ids from the environment, read on every call (so tests and restarts see changes). */
export function adminIdsFromEnv(env: Record<string, string | undefined> = process.env): number[] {
  return parseAdminChatIds(env.ADMIN_CHAT_IDS).ids;
}

/** A user (positive id) listed in ADMIN_CHAT_IDS. Group ids are never users. */
export function isAdminUser(userId: number | bigint, adminIds: readonly number[]): boolean {
  const id = Number(userId);
  return id > 0 && adminIds.includes(id);
}
