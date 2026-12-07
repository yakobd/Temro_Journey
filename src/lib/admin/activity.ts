/**
 * Audit entries that are not about a program or a month: admins added, changed or removed
 * (subject "admins"), messages queued or cancelled and inbox replies (subject "messages"), and
 * the owners' settings (subject "settings"). Stored in AdminAudit.changes as one Activity; shown
 * as one Amharic line. Never a subscriber's name or words: /forget must leave no trace of them.
 * Pure.
 */

import { FLAG_LABELS, type AdminFlags } from "./permissions";

export type ActivitySubject = "admins" | "messages" | "settings";

export type Activity =
  | { kind: "adminAdded"; who: string; flags: AdminFlags }
  | { kind: "adminRemoved"; who: string }
  | { kind: "adminPermissions"; who: string; changes: { flag: keyof AdminFlags; old: boolean; new: boolean }[] }
  | { kind: "broadcastQueued"; id: number; audience: string; count: number }
  | { kind: "broadcastCancelled"; id: number; audience: string }
  | { kind: "inboxReplied"; messageId: number }
  | { kind: "inboxSetting"; enabled: boolean };

export function activitySubject(a: Activity): ActivitySubject {
  if (a.kind === "inboxSetting") return "settings";
  return a.kind.startsWith("admin") ? "admins" : "messages";
}

const FLAG_KEYS = ["canEditPrograms", "canSendMessages", "receivesSummaries"] as const satisfies readonly (keyof AdminFlags)[];

/** The permissions that differ, in a fixed order. */
export function flagChanges(before: AdminFlags, after: AdminFlags): { flag: keyof AdminFlags; old: boolean; new: boolean }[] {
  return FLAG_KEYS.filter((f) => before[f] !== after[f]).map((flag) => ({ flag, old: before[flag], new: after[flag] }));
}

function onFlags(flags: AdminFlags): string {
  const on = FLAG_KEYS.filter((f) => flags[f]).map((f) => FLAG_LABELS[f].label);
  return on.length ? on.join("፣ ") : "ምንም ፈቃድ የለም";
}

/** One line for the audit list, e.g. "አስተዳዳሪ ጨመረ፦ አበበ (@abebe) · መርሐግብሮችን ማስተካከል". */
export function activityText(a: Activity): string {
  switch (a.kind) {
    case "adminAdded":
      return `አስተዳዳሪ ጨመረ፦ ${a.who} · ${onFlags(a.flags)}`;
    case "adminRemoved":
      return `አስተዳዳሪ አስወገደ፦ ${a.who}`;
    case "adminPermissions":
      return `ፈቃድ ቀየረ፦ ${a.who} · ${a.changes.map((c) => `${FLAG_LABELS[c.flag].label} ${c.new ? "ተፈቀደ" : "ተከለከለ"}`).join("፣ ")}`;
    case "broadcastQueued":
      return `መልእክት #${a.id} ላከ፦ ${a.audience} · ${a.count} ሰዎች`;
    case "broadcastCancelled":
      return `መልእክት #${a.id} ሰረዘ፦ ${a.audience}`;
    case "inboxReplied":
      return `ለገቢ መልእክት #${a.messageId} መልስ ላከ`;
    case "inboxSetting":
      return a.enabled ? "ከተመዝጋቢዎች መልእክት መቀበልን አበራ" : "ከተመዝጋቢዎች መልእክት መቀበልን አጠፋ";
  }
}

/** Reads a stored entry back; null for anything unexpected (never shown raw). */
export function parseActivity(value: unknown): Activity | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const kind = (value as { kind?: unknown }).kind;
  const known = ["adminAdded", "adminRemoved", "adminPermissions", "broadcastQueued", "broadcastCancelled", "inboxReplied", "inboxSetting"];
  return typeof kind === "string" && known.includes(kind) ? (value as Activity) : null;
}

/** "አበበ (@abebe)" */
export function personName(p: { firstName: string; username: string | null }): string {
  return p.username ? `${p.firstName} (@${p.username})` : p.firstName;
}
