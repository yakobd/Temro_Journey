"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { adminIdsFromEnv } from "@/lib/admin-ids";
import { allAdminIds } from "@/lib/admin/roles-db";
import { adminFor, endSession, startSession } from "@/lib/admin/auth";
import {
  MESSAGES,
  creationChanges,
  diffEvent,
  readEventForm,
  readNewEventForm,
  validateEventForm,
  validateNewEventForm,
} from "@/lib/admin/event-form";
import { consumeLoginToken, prismaTokenStore } from "@/lib/admin/login-token";
import { diffMonthTheme, readMonthThemeForm, validateMonthTheme } from "@/lib/admin/month-theme-form";
import { can } from "@/lib/admin/permissions";
import { adminDisplayName } from "@/lib/admin/session";
import { audienceWhere } from "@/lib/broadcast";
import { changeNotice } from "@/lib/change-notice";
import { getPrisma } from "@/lib/db";
import { EVENTS_CACHE_TAG } from "@/lib/event-source";
import { Prisma } from "@/generated/prisma/client";
import type { ChangeOffer, MonthSaveState, SaveState } from "./save-state";

/**
 * After a save: expire the programs' cached data, and the prerendered map and program pages
 * built from it, so the very next visit (by anyone) renders the change. updateTag alone left
 * the first visit to a prerendered page on its old copy.
 */
function refreshPublicPages(): void {
  updateTag(EVENTS_CACHE_TAG);
  revalidatePath("/");
  revalidatePath("/events/[slug]", "layout"); // the pages and their share images
}

/**
 * Exchange a one-time login link for a session. Runs on the button press on
 * /admin/login, not when the link is opened, so link previews and prefetchers
 * cannot use up the token.
 */
export async function login(formData: FormData): Promise<void> {
  const token = String(formData.get("token") ?? "");
  const db = getPrisma();
  // Owners and the admins added on the dashboard, as they are now.
  const adminIds = await allAdminIds(db, adminIdsFromEnv());
  const result = await consumeLoginToken(prismaTokenStore(db), token, Date.now(), adminIds);
  if (!result.ok) redirect(`/admin/signin?r=${result.reason}`);
  const { admin } = result;
  await startSession(admin.telegramUserId, adminDisplayName(admin.firstName, admin.username));
  redirect("/admin");
}

export async function logout(): Promise<void> {
  await endSession();
  redirect("/admin/signin?r=signed-out");
}

const SIGNED_OUT: SaveState = {
  status: "error",
  message: "ከአስተዳዳሪ ገጹ ወጥተዋል። በቴሌግራም አዲስ የመግቢያ አገናኝ ይጠይቁ።",
  errors: {},
  version: null,
  savedAt: 0,
};

const DENIED: SaveState = {
  status: "error",
  message: "መርሐግብሮችን የማስተካከል ፈቃድ የለዎትም።",
  errors: {},
  version: null,
  savedAt: 0,
};

/** The answer for an admin who is signed out or lacks the permission. */
const refused = (why: "signed-out" | "denied"): SaveState => ({ ...(why === "denied" ? DENIED : SIGNED_OUT), savedAt: Date.now() });

/** Save the program form. Bound to the program's slug on the page. */
export async function saveEvent(slug: string, _previous: SaveState, formData: FormData): Promise<SaveState> {
  const admin = await adminFor("saveEvent");
  if (typeof admin === "string") return refused(admin);

  const input = readEventForm(formData);
  const result = validateEventForm(input);
  const savedAt = Date.now();
  const version = String(formData.get("version") ?? "") || null;
  if (!result.ok) {
    return { status: "error", message: "አንዳንድ መስኮች መስተካከል አለባቸው (ከታች በቀይ ተጽፈዋል)።", errors: result.errors, version, savedAt };
  }

  const db = getPrisma();
  const before = await db.event.findUnique({ where: { slug } });
  if (!before) return { status: "error", message: "መርሐግብሩ አልተገኘም።", errors: {}, version, savedAt };

  // Someone else saved since this form was opened: do not overwrite their change unseen.
  if (version && version !== before.updatedAt.toISOString()) {
    return {
      status: "error",
      message: "ይህን መርሐግብር ሌላ አስተዳዳሪ በዚህ መሀል አስተካክሎታል። ገጹን አድሰው ለውጦቹን ይመልከቱ፤ ከዚያ እንደገና ያስቀምጡ።",
      errors: {},
      version: null,
      savedAt,
    };
  }

  const changes = diffEvent(before, result.data);
  if (changes.length === 0) {
    return { status: "unchanged", message: "ምንም ለውጥ የለም።", errors: {}, version: before.updatedAt.toISOString(), savedAt };
  }

  const updated = await db.$transaction(async (tx) => {
    const { count } = await tx.event.updateMany({ where: { id: before.id, updatedAt: before.updatedAt }, data: result.data });
    if (count !== 1) return null;
    await tx.adminAudit.create({
      data: {
        eventId: before.id,
        telegramUserId: BigInt(admin.uid),
        adminName: admin.name,
        changes: changes as unknown as Prisma.InputJsonValue,
      },
    });
    return tx.event.findUnique({ where: { id: before.id } });
  });
  if (!updated) {
    return {
      status: "error",
      message: "ይህን መርሐግብር ሌላ አስተዳዳሪ በዚህ መሀል አስተካክሎታል። ገጹን አድሰው እንደገና ይሞክሩ።",
      errors: {},
      version: null,
      savedAt,
    };
  }

  // The map shows the change on its next request; the bot reads the database directly.
  refreshPublicPages();

  // Offer (never send) a message to the program's subscribers about a change that matters to them.
  let offer: ChangeOffer | null = null;
  const notice = changeNotice(before, updated, savedAt);
  if (notice) {
    const count = await db.subscriber.count({ where: audienceWhere({ kind: "event", eventId: updated.id }) });
    if (count > 0) offer = { text: notice.text, button: notice.button, count, slug: updated.slug, canSend: can(admin.role, "sendMessages") };
  }

  return {
    status: "saved",
    message: "ተቀምጧል። ካርታው፣ የመርሐግብሩ ገጽና የቴሌግራም መልእክቶቹ ለውጡን አሁኑኑ ያሳያሉ።",
    errors: {},
    version: updated.updatedAt.toISOString(),
    savedAt,
    offer,
  };
}

/**
 * Add a new program. The slug is checked for form and uniqueness and can never change
 * afterwards (it is in links). The program is published as the form says: once saved it is on
 * the map, in the bot and, for subscribers to "all programs", in their reminders at once.
 * On success, goes to the new program's page.
 */
export async function createEvent(_previous: SaveState, formData: FormData): Promise<SaveState> {
  const admin = await adminFor("createEvent");
  if (typeof admin === "string") return refused(admin);

  const input = readNewEventForm(formData);
  const result = validateNewEventForm(input);
  const savedAt = Date.now();
  if (!result.ok) {
    return { status: "error", message: "አንዳንድ መስኮች መስተካከል አለባቸው (ከታች በቀይ ተጽፈዋል)።", errors: result.errors, version: null, savedAt };
  }
  const taken: SaveState = {
    status: "error",
    message: "አንዳንድ መስኮች መስተካከል አለባቸው (ከታች በቀይ ተጽፈዋል)።",
    errors: { slug: MESSAGES.slugTaken },
    version: null,
    savedAt,
  };

  const db = getPrisma();
  if (await db.event.findUnique({ where: { slug: result.slug }, select: { id: true } })) return taken;

  try {
    await db.$transaction(async (tx) => {
      const created = await tx.event.create({ data: { slug: result.slug, ...result.data } });
      await tx.adminAudit.create({
        data: {
          eventId: created.id,
          telegramUserId: BigInt(admin.uid),
          adminName: admin.name,
          changes: creationChanges(result.slug, result.data) as unknown as Prisma.InputJsonValue,
        },
      });
    });
  } catch (err) {
    // Another admin took the same slug a moment ago.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return taken;
    throw err;
  }

  console.info(`[admin] ${admin.name} (${admin.uid}) added program ${result.slug}`);
  refreshPublicPages();
  redirect(`/admin/events/${result.slug}?created=1`);
}

/**
 * Save one month's theme (name and purpose). Bound to the month (1–13) on the page. The row is
 * created on its first save. Recorded in the audit log like a program edit.
 */
export async function saveMonthTheme(month: number, _previous: MonthSaveState, formData: FormData): Promise<MonthSaveState> {
  const savedAt = Date.now();
  const admin = await adminFor("saveMonthTheme");
  if (typeof admin === "string") return { status: "error", message: refused(admin).message, errors: {}, version: null, savedAt };
  if (!Number.isInteger(month) || month < 1 || month > 13) {
    return { status: "error", message: "ወሩ አልታወቀም።", errors: {}, version: null, savedAt };
  }

  const result = validateMonthTheme(readMonthThemeForm(formData));
  const version = formData.get("version");
  const sentVersion = typeof version === "string" ? version : null;
  if (!result.ok) {
    return { status: "error", message: "አንዳንድ መስኮች መስተካከል አለባቸው።", errors: result.errors, version: sentVersion, savedAt };
  }

  const db = getPrisma();
  const conflict: MonthSaveState = {
    status: "error",
    message: "ይህን ወር ሌላ አስተዳዳሪ በዚህ መሀል አስተካክሎታል። ገጹን አድሰው ለውጦቹን ይመልከቱ፤ ከዚያ እንደገና ያስቀምጡ።",
    errors: {},
    version: null,
    savedAt,
  };
  const before = await db.monthTheme.findUnique({ where: { month } });
  const currentVersion = before?.updatedAt.toISOString() ?? "";
  if (sentVersion !== null && sentVersion !== currentVersion) return conflict;

  const changes = diffMonthTheme(before, result.data);
  if (changes.length === 0) return { status: "unchanged", message: "ምንም ለውጥ የለም።", errors: {}, version: currentVersion, savedAt };

  const saved = await db.$transaction(async (tx) => {
    if (before) {
      const { count } = await tx.monthTheme.updateMany({ where: { month, updatedAt: before.updatedAt }, data: result.data });
      if (count !== 1) return null;
    } else {
      // No error on a duplicate (it would abort the transaction): 0 rows means another admin
      // saved this month for the first time a moment ago.
      const { count } = await tx.monthTheme.createMany({ data: [{ month, ...result.data }], skipDuplicates: true });
      if (count !== 1) return null;
    }
    await tx.adminAudit.create({
      data: {
        month,
        telegramUserId: BigInt(admin.uid),
        adminName: admin.name,
        changes: changes as unknown as Prisma.InputJsonValue,
      },
    });
    return tx.monthTheme.findUnique({ where: { month } });
  });
  if (!saved) return conflict;

  refreshPublicPages();
  return {
    status: "saved",
    message: "ተቀምጧል። የመርሐግብሮቹ ገጾችና ካርታው ለውጡን አሁኑኑ ያሳያሉ።",
    errors: {},
    version: saved.updatedAt.toISOString(),
    savedAt,
  };
}
