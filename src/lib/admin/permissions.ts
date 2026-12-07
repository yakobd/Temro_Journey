/**
 * Who may do what on the admin pages and in the bot. Pure, so every rule is tested.
 *
 * Owners: the Telegram ids in ADMIN_CHAT_IDS (.env). They have every permission and cannot be
 * removed from the dashboard, so nobody can lock everyone out. Admins: added by an owner on the
 * "አስተዳዳሪዎች" page (AdminUser table), each with their own permissions. Every page, server
 * action and admin API route looks its permission up in the tables below, on every request.
 */

import { isAdminUser } from "../admin-ids";

export type Permission =
  /** See the program list (every admin) */
  | "viewPrograms"
  /** Edit and add programs and month themes, upload speaker photos and gallery photos */
  | "editPrograms"
  /** The subscriber list (every admin; no export) */
  | "viewSubscribers"
  /** Subscribers' Telegram ids (owners only) */
  | "seeTelegramIds"
  /** Write, send and cancel messages to subscribers; read and answer the inbox */
  | "sendMessages"
  /** The owners' settings, e.g. whether the bot keeps messages for the committee (owners only) */
  | "manageSettings"
  /** Add, change and remove admins (owners only) */
  | "manageAdmins"
  /** The numbers page (every admin; counts only) */
  | "viewStats";

export interface AdminFlags {
  canEditPrograms: boolean;
  canSendMessages: boolean;
  receivesSummaries: boolean;
}

export type AdminRole = { kind: "owner" } | ({ kind: "admin" } & AdminFlags);

export function can(role: AdminRole | null, permission: Permission): boolean {
  if (!role) return false;
  if (role.kind === "owner") return true;
  switch (permission) {
    case "viewPrograms":
    case "viewSubscribers":
    case "viewStats":
      return true;
    case "editPrograms":
      return role.canEditPrograms;
    case "sendMessages":
      return role.canSendMessages;
    case "seeTelegramIds":
    case "manageAdmins":
    case "manageSettings":
      return false;
  }
}

/**
 * The role of a Telegram user: owner if listed in ADMIN_CHAT_IDS, admin if they have an
 * AdminUser row, otherwise none (never added, or removed).
 */
export function resolveRole(userId: number, ownerIds: readonly number[], adminRow: AdminFlags | null): AdminRole | null {
  if (isAdminUser(userId, ownerIds)) return { kind: "owner" };
  if (userId > 0 && adminRow) {
    return {
      kind: "admin",
      canEditPrograms: adminRow.canEditPrograms,
      canSendMessages: adminRow.canSendMessages,
      receivesSummaries: adminRow.receivesSummaries,
    };
  }
  return null;
}

/** The permission each admin page needs. */
export const PAGE_PERMISSIONS = {
  "/admin": "viewPrograms",
  "/admin/events/[slug]": "editPrograms",
  "/admin/events/new": "editPrograms",
  "/admin/months": "editPrograms",
  "/admin/stats": "viewStats",
  "/admin/subscribers": "viewSubscribers",
  "/admin/subscribers/[id]": "viewSubscribers",
  "/admin/messages": "sendMessages",
  "/admin/messages/new": "sendMessages",
  "/admin/inbox": "sendMessages",
  "/admin/admins": "manageAdmins",
} as const satisfies Record<string, Permission>;

export type AdminPage = keyof typeof PAGE_PERMISSIONS;

/** The permission each server action and admin API route needs. */
export const ACTION_PERMISSIONS = {
  saveEvent: "editPrograms",
  createEvent: "editPrograms",
  saveMonthTheme: "editPrograms",
  uploadPhoto: "editPrograms",
  uploadGalleryPhoto: "editPrograms",
  saveGalleryCaption: "editPrograms",
  moveGalleryPhoto: "editPrograms",
  deleteGalleryPhoto: "editPrograms",
  queueBroadcast: "sendMessages",
  cancelBroadcast: "sendMessages",
  replyToInbox: "sendMessages",
  setInboxDone: "sendMessages",
  setInboxEnabled: "manageSettings",
  addAdmin: "manageAdmins",
  saveAdminPermissions: "manageAdmins",
  removeAdmin: "manageAdmins",
} as const satisfies Record<string, Permission>;

export type AdminAction = keyof typeof ACTION_PERMISSIONS;

export const canOpen = (role: AdminRole | null, page: AdminPage): boolean => can(role, PAGE_PERMISSIONS[page]);
export const canDo = (role: AdminRole | null, action: AdminAction): boolean => can(role, ACTION_PERMISSIONS[action]);

/** Who gets the bot's summaries in Telegram: every owner, and admins who asked for them. */
export function summaryChatIds(
  ownerIds: readonly number[],
  admins: readonly ({ telegramUserId: number } & Pick<AdminFlags, "receivesSummaries">)[],
): number[] {
  const ids = [...ownerIds];
  for (const a of admins) if (a.receivesSummaries && !ids.includes(a.telegramUserId)) ids.push(a.telegramUserId);
  return ids;
}

/** Names for the roles and permissions, on the admin pages (Amharic). */
export const ROLE_LABELS = { owner: "ባለቤት", admin: "አስተዳዳሪ" } as const;
export const FLAG_LABELS: Record<keyof AdminFlags, { label: string; hint: string }> = {
  canEditPrograms: { label: "መርሐግብሮችን ማስተካከል", hint: "መርሐግብሮችንና የወራትን ስያሜ ማስተካከልና መጨመር" },
  canSendMessages: { label: "መልእክት መላክ", hint: "ለተመዝጋቢዎች መልእክት መጻፍ፣ መላክና መሰረዝ" },
  receivesSummaries: { label: "ማጠቃለያ በቴሌግራም", hint: "ከእያንዳንዱ የማሳሰቢያና የመልእክት ዙር በኋላ አጭር ማጠቃለያ" },
};
