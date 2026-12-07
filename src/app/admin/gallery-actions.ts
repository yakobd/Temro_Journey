"use server";

/**
 * A program's gallery on the admin page: captions, order and removal (uploads go through
 * /api/admin/gallery). Each checks the permission on the server, is audited in the program's log
 * (merged with the same admin's gallery changes of the last ten minutes) and refreshes the
 * public pages, where photos show at once.
 */

import { adminFor } from "@/lib/admin/auth";
import { deleteGalleryFiles } from "@/lib/admin/gallery";
import { writeGalleryAudit } from "@/lib/admin/gallery-db";
import { GALLERY_ERRORS, countChange, movedOrder, validateCaption } from "@/lib/admin/gallery-rules";
import { getPrisma } from "@/lib/db";
import { refreshPublicPages } from "./refresh";

export type GalleryResult = { ok: true } | { ok: false; error: string };

const SIGNED_OUT: GalleryResult = { ok: false, error: "ከአስተዳዳሪ ገጹ ወጥተዋል። በቴሌግራም አዲስ የመግቢያ አገናኝ ይጠይቁ።" };
const DENIED: GalleryResult = { ok: false, error: "መርሐግብሮችን የማስተካከል ፈቃድ የለዎትም።" };
const GONE: GalleryResult = { ok: false, error: GALLERY_ERRORS.gone };

const validId = (id: unknown): id is number => typeof id === "number" && Number.isSafeInteger(id) && id > 0;

export async function saveGalleryCaption(photoId: number, caption: string): Promise<GalleryResult> {
  const admin = await adminFor("saveGalleryCaption");
  if (typeof admin === "string") return admin === "denied" ? DENIED : SIGNED_OUT;
  if (!validId(photoId)) return GONE;
  const checked = validateCaption(caption);
  if (!checked.ok) return { ok: false, error: checked.error };

  const db = getPrisma();
  const done = await db.$transaction(async (tx) => {
    const photo = await tx.galleryPhoto.findUnique({ where: { id: photoId }, select: { eventId: true, caption: true } });
    if (!photo) return false;
    if (photo.caption === checked.caption) return true;
    await tx.galleryPhoto.update({ where: { id: photoId }, data: { caption: checked.caption } });
    await writeGalleryAudit(tx, photo.eventId, admin, { field: "galleryCaption", old: photo.caption, new: checked.caption });
    return true;
  });
  if (!done) return GONE;
  refreshPublicPages();
  return { ok: true };
}

/** Move a photo one place earlier (-1) or later (+1). */
export async function moveGalleryPhoto(photoId: number, step: -1 | 1): Promise<GalleryResult> {
  const admin = await adminFor("moveGalleryPhoto");
  if (typeof admin === "string") return admin === "denied" ? DENIED : SIGNED_OUT;
  if (!validId(photoId) || (step !== -1 && step !== 1)) return GONE;

  const db = getPrisma();
  const done = await db.$transaction(async (tx) => {
    const photo = await tx.galleryPhoto.findUnique({ where: { id: photoId }, select: { eventId: true } });
    if (!photo) return false;
    const all = await tx.galleryPhoto.findMany({ where: { eventId: photo.eventId }, orderBy: [{ position: "asc" }, { id: "asc" }], select: { id: true } });
    const order = movedOrder(
      all.map((p) => p.id),
      photoId,
      step,
    );
    if (!order) return true; // already first or last
    // Renumber 0, 1, 2… so the order is exact whatever it was before.
    for (const [position, id] of order.entries()) await tx.galleryPhoto.update({ where: { id }, data: { position } });
    await writeGalleryAudit(tx, photo.eventId, admin, { field: "galleryOrder", old: null, new: "ተቀይሯል" });
    return true;
  });
  if (!done) return GONE;
  refreshPublicPages();
  return { ok: true };
}

/** Remove a photo from the gallery, and its files from the disk. */
export async function deleteGalleryPhoto(photoId: number): Promise<GalleryResult> {
  const admin = await adminFor("deleteGalleryPhoto");
  if (typeof admin === "string") return admin === "denied" ? DENIED : SIGNED_OUT;
  if (!validId(photoId)) return GONE;

  const db = getPrisma();
  const removed = await db.$transaction(async (tx) => {
    const photo = await tx.galleryPhoto.findUnique({ where: { id: photoId } });
    if (!photo) return null;
    const count = await tx.galleryPhoto.count({ where: { eventId: photo.eventId } });
    await tx.galleryPhoto.delete({ where: { id: photoId } });
    await writeGalleryAudit(tx, photo.eventId, admin, countChange(count, count - 1));
    return photo;
  });
  if (!removed) return GONE;
  // After the row is gone, so a failure here never leaves a photo pointing at nothing.
  await deleteGalleryFiles([removed.path, removed.thumbPath]);
  console.info(`[admin] ${admin.name} (${admin.uid}) removed photo #${photoId}`);
  refreshPublicPages();
  return { ok: true };
}
