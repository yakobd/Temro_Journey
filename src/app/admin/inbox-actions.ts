"use server";

/**
 * The inbox ("ገቢ መልእክቶች"): owners turn it on or off; admins who may send messages reply to
 * subscribers' messages and mark them done. A reply is only queued here: the bot sends it, as a
 * reply to the subscriber's message, outside the quiet hours (bot/inbox-run.ts). Audit entries
 * never hold the subscriber's name or words, so /forget leaves no trace of them.
 */

import { redirect } from "next/navigation";
import { Prisma } from "@/generated/prisma/client";
import { activitySubject, type Activity } from "@/lib/admin/activity";
import { adminFor } from "@/lib/admin/auth";
import { getPrisma } from "@/lib/db";
import { validateReplyText } from "@/lib/inbox";

async function audit(tx: Prisma.TransactionClient, admin: { uid: number; name: string }, activity: Activity): Promise<void> {
  await tx.adminAudit.create({
    data: {
      subject: activitySubject(activity),
      telegramUserId: BigInt(admin.uid),
      adminName: admin.name,
      changes: activity as unknown as Prisma.InputJsonValue,
    },
  });
}

function refuse(why: "signed-out" | "denied"): never {
  redirect(why === "signed-out" ? "/admin/signin?r=signed-out" : "/admin?denied=1");
}

function messageId(formData: FormData): number | null {
  const n = Number(formData.get("messageId"));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** Owners only: "ከተመዝጋቢዎች መልእክት ተቀበል" on or off. */
export async function setInboxEnabled(formData: FormData): Promise<void> {
  const admin = await adminFor("setInboxEnabled");
  if (typeof admin === "string") refuse(admin);
  const enabled = formData.get("enabled") === "on";

  const db = getPrisma();
  const changed = await db.$transaction(async (tx) => {
    const current = await tx.appSetting.findUnique({ where: { id: 1 } });
    if ((current?.inboxEnabled ?? false) === enabled) return false;
    await tx.appSetting.upsert({
      where: { id: 1 },
      create: { id: 1, inboxEnabled: enabled, updatedByName: admin.name },
      update: { inboxEnabled: enabled, updatedByName: admin.name },
    });
    await audit(tx, admin, { kind: "inboxSetting", enabled });
    return true;
  });
  redirect(`/admin/inbox?done=${changed ? (enabled ? "on" : "off") : "same"}`);
}

/** Queue a reply to one message (and mark the message done). */
export async function replyToInbox(formData: FormData): Promise<void> {
  const admin = await adminFor("replyToInbox");
  if (typeof admin === "string") refuse(admin);
  const id = messageId(formData);
  if (!id) redirect("/admin/inbox?done=missing");
  const checked = validateReplyText(String(formData.get("text") ?? ""));
  if (!checked.ok) redirect(`/admin/inbox?done=${checked.error === "መልሱ ባዶ ነው።" ? "empty" : "long"}#m${id}`);

  const db = getPrisma();
  const ok = await db.$transaction(async (tx) => {
    const message = await tx.inboxMessage.findUnique({ where: { id }, select: { id: true } });
    if (!message) return false;
    await tx.inboxReply.create({
      data: { messageId: id, text: checked.text, createdByUserId: BigInt(admin.uid), createdByName: admin.name },
    });
    await tx.inboxMessage.update({ where: { id }, data: { doneAt: new Date(), doneByName: admin.name } });
    await audit(tx, admin, { kind: "inboxReplied", messageId: id });
    return true;
  });
  redirect(ok ? `/admin/inbox?done=replied#m${id}` : "/admin/inbox?done=missing");
}

/** Mark a message done (answered, or nothing to answer), or open again. */
export async function setInboxDone(formData: FormData): Promise<void> {
  const admin = await adminFor("setInboxDone");
  if (typeof admin === "string") refuse(admin);
  const id = messageId(formData);
  if (!id) redirect("/admin/inbox?done=missing");
  const done = formData.get("done") === "1";
  const { count } = await getPrisma().inboxMessage.updateMany({
    where: { id },
    data: done ? { doneAt: new Date(), doneByName: admin.name } : { doneAt: null, doneByName: null },
  });
  redirect(count === 1 ? `/admin/inbox?done=${done ? "closed" : "reopened"}` : "/admin/inbox?done=missing");
}
