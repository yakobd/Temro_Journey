"use server";

/**
 * Admin management (owners only) and committee messages (owners and admins with "send
 * messages"). Every action checks the permission again on the server and writes an audit entry.
 * Results come back as a short code in the query (?done=…), which the page turns into Amharic.
 */

import { redirect } from "next/navigation";
import { Prisma } from "@/generated/prisma/client";
import { adminIdsFromEnv } from "@/lib/admin-ids";
import { activitySubject, flagChanges, personName, type Activity } from "@/lib/admin/activity";
import { adminFor } from "@/lib/admin/auth";
import type { AdminFlags } from "@/lib/admin/permissions";
import {
  audienceColumns,
  audienceFromColumns,
  audienceLabel,
  audienceWhere,
  validateBroadcastText,
  type Audience,
} from "@/lib/broadcast";
import { getPrisma } from "@/lib/db";
import type { ComposeState } from "./compose-state";

type Tx = Prisma.TransactionClient;

async function audit(tx: Tx, admin: { uid: number; name: string }, activity: Activity): Promise<void> {
  await tx.adminAudit.create({
    data: {
      subject: activitySubject(activity),
      telegramUserId: BigInt(admin.uid),
      adminName: admin.name,
      changes: activity as unknown as Prisma.InputJsonValue,
    },
  });
}

function intField(formData: FormData, name: string): number | null {
  const n = Number(formData.get(name));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** Where a refused action goes: sign-in, or the program list with "no permission". */
function refuse(why: "signed-out" | "denied"): never {
  redirect(why === "signed-out" ? "/admin/signin?r=signed-out" : "/admin?denied=1");
}

// ---------------------------------------------------------------------------
// Admins

/** Make a subscriber (someone who pressed START) an admin, with the default permissions. */
export async function addAdmin(formData: FormData): Promise<void> {
  const admin = await adminFor("addAdmin");
  if (typeof admin === "string") refuse(admin);
  const subscriberId = intField(formData, "subscriberId");
  if (!subscriberId) redirect("/admin/admins?done=missing");

  const db = getPrisma();
  const s = await db.subscriber.findUnique({ where: { id: subscriberId }, select: { telegramUserId: true, firstName: true, username: true } });
  if (!s) redirect("/admin/admins?done=missing");
  if (adminIdsFromEnv().includes(Number(s.telegramUserId))) redirect("/admin/admins?done=owner");

  const created = await db.$transaction(async (tx) => {
    const exists = await tx.adminUser.findUnique({ where: { telegramUserId: s.telegramUserId }, select: { id: true } });
    if (exists) return false;
    const row = await tx.adminUser.create({
      data: { telegramUserId: s.telegramUserId, firstName: s.firstName, username: s.username, addedByName: admin.name },
    });
    const flags: AdminFlags = { canEditPrograms: row.canEditPrograms, canSendMessages: row.canSendMessages, receivesSummaries: row.receivesSummaries };
    await audit(tx, admin, { kind: "adminAdded", who: personName(s), flags });
    return true;
  });
  redirect(`/admin/admins?done=${created ? "added" : "exists"}`);
}

export async function saveAdminPermissions(formData: FormData): Promise<void> {
  const admin = await adminFor("saveAdminPermissions");
  if (typeof admin === "string") refuse(admin);
  const id = intField(formData, "adminId");
  if (!id) redirect("/admin/admins?done=missing");
  const next: AdminFlags = {
    canEditPrograms: formData.get("canEditPrograms") === "on",
    canSendMessages: formData.get("canSendMessages") === "on",
    receivesSummaries: formData.get("receivesSummaries") === "on",
  };

  const result = await getPrisma().$transaction(async (tx) => {
    const row = await tx.adminUser.findUnique({ where: { id } });
    if (!row) return "missing" as const;
    const changes = flagChanges(row, next);
    if (changes.length === 0) return "unchanged" as const;
    await tx.adminUser.update({ where: { id }, data: next });
    await audit(tx, admin, { kind: "adminPermissions", who: personName(row), changes });
    return "saved" as const;
  });
  redirect(`/admin/admins?done=${result}`);
}

export async function removeAdmin(formData: FormData): Promise<void> {
  const admin = await adminFor("removeAdmin");
  if (typeof admin === "string") refuse(admin);
  const id = intField(formData, "adminId");
  if (!id) redirect("/admin/admins?done=missing");

  const removed = await getPrisma().$transaction(async (tx) => {
    const row = await tx.adminUser.findUnique({ where: { id } });
    if (!row) return false;
    await tx.adminUser.delete({ where: { id } });
    // An unused login link of theirs stops working too (sign-in also re-checks the list).
    await tx.adminLoginToken.deleteMany({ where: { telegramUserId: row.telegramUserId, usedAt: null } });
    await audit(tx, admin, { kind: "adminRemoved", who: personName(row) });
    return true;
  });
  // Their session stops working on their next request: every request re-reads the list.
  redirect(`/admin/admins?done=${removed ? "removed" : "missing"}`);
}

// ---------------------------------------------------------------------------
// Messages

const ERROR = (message: string): ComposeState => ({ status: "error", message });

/** Queue a message. The bot sends it (outside 21:00–07:00); it can be cancelled until then. */
export async function queueBroadcast(_previous: ComposeState, formData: FormData): Promise<ComposeState> {
  const admin = await adminFor("queueBroadcast");
  if (admin === "signed-out") return ERROR("ከአስተዳዳሪ ገጹ ወጥተዋል። በቴሌግራም አዲስ የመግቢያ አገናኝ ይጠይቁ።");
  if (admin === "denied") return ERROR("መልእክት የመላክ ፈቃድ የለዎትም።");

  const checked = validateBroadcastText(formData.get("text"));
  if (!checked.ok) return ERROR(checked.error);

  const db = getPrisma();
  const to = String(formData.get("to") ?? "");
  let audience: Audience;
  let names: { eventShortTitle?: string } = {};
  if (to === "all") {
    audience = { kind: "all" };
  } else if (to === "event") {
    const eventId = intField(formData, "eventId");
    const event = eventId ? await db.event.findUnique({ where: { id: eventId }, select: { id: true, shortTitle: true } }) : null;
    if (!event) return ERROR("መርሐግብሩን ይምረጡ።");
    audience = { kind: "event", eventId: event.id };
    names = { eventShortTitle: event.shortTitle };
  } else if (to === "person") {
    const personId = intField(formData, "personId");
    const person = personId ? await db.subscriber.findUnique({ where: { id: personId }, select: { id: true } }) : null;
    if (!person) return ERROR("ተመዝጋቢው አልተገኘም።");
    audience = { kind: "person", subscriberId: person.id };
  } else {
    return ERROR("መልእክቱ ለማን እንደሚላክ ይምረጡ።");
  }

  const buttonKind = String(formData.get("button") ?? "none");
  let button: { button: string | null; buttonEventId: number | null } = { button: null, buttonEventId: null };
  if (buttonKind === "map") button = { button: "map", buttonEventId: null };
  else if (buttonKind === "event") {
    const slug = String(formData.get("buttonSlug") ?? "");
    const target = await db.event.findUnique({ where: { slug }, select: { id: true, published: true } });
    // An unpublished program has no public page to open.
    if (!target || !target.published) return ERROR("ቁልፉ የሚከፍተውን መርሐግብር ይምረጡ።");
    button = { button: "event", buttonEventId: target.id };
  }

  const count = await db.subscriber.count({ where: audienceWhere(audience) });
  if (count === 0) return ERROR("ይህ መልእክት የሚደርሰው ተመዝጋቢ የለም።");

  // The audit never names the person: /forget must leave no trace of them.
  const label = audienceLabel(audience, { eventShortTitle: names.eventShortTitle });
  const id = await db.$transaction(async (tx) => {
    const row = await tx.broadcast.create({
      data: {
        text: checked.text,
        ...audienceColumns(audience),
        ...button,
        plannedCount: count,
        createdByUserId: BigInt(admin.uid),
        createdByName: admin.name,
      },
      select: { id: true },
    });
    await audit(tx, admin, { kind: "broadcastQueued", id: row.id, audience: label, count });
    return row.id;
  });
  redirect(`/admin/messages?done=queued&id=${id}`);
}

/** Cancel a message that has not started sending. */
export async function cancelBroadcast(formData: FormData): Promise<void> {
  const admin = await adminFor("cancelBroadcast");
  if (typeof admin === "string") refuse(admin);
  const id = intField(formData, "broadcastId");
  if (!id) redirect("/admin/messages?done=missing");

  const db = getPrisma();
  const result = await db.$transaction(async (tx) => {
    // Only while queued: once the bot has started (status "sending"), it is too late.
    const { count } = await tx.broadcast.updateMany({
      where: { id, status: "queued" },
      data: { status: "cancelled", cancelledAt: new Date(), cancelledByName: admin.name },
    });
    if (count !== 1) return "late" as const;
    const row = await tx.broadcast.findUniqueOrThrow({ where: { id }, include: { audienceEvent: { select: { shortTitle: true } } } });
    // As when queued: never the person's name in the audit.
    const label = audienceLabel(audienceFromColumns(row), { eventShortTitle: row.audienceEvent?.shortTitle });
    await audit(tx, admin, { kind: "broadcastCancelled", id, audience: label });
    return "cancelled" as const;
  });
  redirect(`/admin/messages?done=${result}`);
}
