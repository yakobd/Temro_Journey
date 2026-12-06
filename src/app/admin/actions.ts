"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { adminIdsFromEnv } from "@/lib/admin-ids";
import { endSession, getAdmin, startSession } from "@/lib/admin/auth";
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
import { adminDisplayName } from "@/lib/admin/session";
import { getPrisma } from "@/lib/db";
import { EVENTS_CACHE_TAG } from "@/lib/event-source";
import { Prisma } from "@/generated/prisma/client";
import type { SaveState } from "./save-state";

/**
 * Exchange a one-time login link for a session. Runs on the button press on
 * /admin/login, not when the link is opened, so link previews and prefetchers
 * cannot use up the token.
 */
export async function login(formData: FormData): Promise<void> {
  const token = String(formData.get("token") ?? "");
  const result = await consumeLoginToken(prismaTokenStore(getPrisma()), token, Date.now(), adminIdsFromEnv());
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

/** Save the program form. Bound to the program's slug on the page. */
export async function saveEvent(slug: string, _previous: SaveState, formData: FormData): Promise<SaveState> {
  const admin = await getAdmin();
  if (!admin) return { ...SIGNED_OUT, savedAt: Date.now() };

  const input = readEventForm((name) => formData.get(name));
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
  updateTag(EVENTS_CACHE_TAG);
  return {
    status: "saved",
    message: "ተቀምጧል። ካርታውና የቴሌግራም መልእክቶቹ ለውጡን አሁኑኑ ያሳያሉ።",
    errors: {},
    version: updated.updatedAt.toISOString(),
    savedAt,
  };
}

/**
 * Add a new program. The slug is checked for form and uniqueness and can never change
 * afterwards (it is in links). The program is published as the form says: once saved it is on
 * the map, in the bot and, for subscribers to "all programs", in their reminders at once.
 * On success, goes to the new program's page.
 */
export async function createEvent(_previous: SaveState, formData: FormData): Promise<SaveState> {
  const admin = await getAdmin();
  if (!admin) return { ...SIGNED_OUT, savedAt: Date.now() };

  const input = readNewEventForm((name) => formData.get(name));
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
  updateTag(EVENTS_CACHE_TAG);
  redirect(`/admin/events/${result.slug}?created=1`);
}
