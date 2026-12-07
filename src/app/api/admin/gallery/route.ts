import { refreshPublicPagesFromRoute } from "@/app/admin/refresh";
import { adminFor } from "@/lib/admin/auth";
import { deleteGalleryFiles, processGalleryPhoto, saveGalleryPhoto } from "@/lib/admin/gallery";
import { writeGalleryAudit } from "@/lib/admin/gallery-db";
import {
  GALLERY_ERRORS,
  GALLERY_TYPES,
  MAX_GALLERY_BYTES,
  MAX_GALLERY_PHOTOS,
  countChange,
  galleryOpen,
  validateCaption,
} from "@/lib/admin/gallery-rules";
import { PhotoError } from "@/lib/admin/photo";
import { getPrisma } from "@/lib/db";

/** A little over 10 MB for the multipart wrapping around the file. */
const MAX_REQUEST_BYTES = MAX_GALLERY_BYTES + 256 * 1024;

const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Add one photo to a program's gallery (admin only): multipart with "slug", "photo" and an
 * optional "caption". The upload form sends several photos one after another. The photo is
 * public at once: the program's pages are refreshed and the change is audited (merged with the
 * same admin's other gallery changes of the last ten minutes). The session cookie is
 * SameSite=Lax, so other sites cannot post here with it.
 */
export async function POST(request: Request) {
  const admin = await adminFor("uploadGalleryPhoto");
  if (admin === "signed-out") return json({ error: "ከአስተዳዳሪ ገጹ ወጥተዋል። በቴሌግራም አዲስ የመግቢያ አገናኝ ይጠይቁ።" }, 401);
  if (admin === "denied") return json({ error: "መርሐግብሮችን የማስተካከል ፈቃድ የለዎትም።" }, 403);

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_REQUEST_BYTES) return json({ error: GALLERY_ERRORS.tooBig }, 413);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ error: GALLERY_ERRORS.missing }, 400);
  }
  const slug = form.get("slug");
  const file = form.get("photo");
  if (typeof slug !== "string" || !/^[a-z0-9-]{1,80}$/.test(slug)) return json({ error: "መርሐግብሩ አልተገኘም።" }, 400);
  if (!(file instanceof File) || file.size === 0) return json({ error: GALLERY_ERRORS.missing }, 400);
  if (file.size > MAX_GALLERY_BYTES) return json({ error: GALLERY_ERRORS.tooBig }, 413);
  if (!(GALLERY_TYPES as readonly string[]).includes(file.type)) return json({ error: GALLERY_ERRORS.type }, 415);
  const caption = validateCaption(form.get("caption"));
  if (!caption.ok) return json({ error: caption.error }, 400);

  const db = getPrisma();
  const event = await db.event.findUnique({ where: { slug }, select: { id: true, startsAt: true } });
  if (!event) return json({ error: "መርሐግብሩ አልተገኘም።" }, 404);
  if (!galleryOpen(event, Date.now())) return json({ error: GALLERY_ERRORS.notStarted }, 409);
  if ((await db.galleryPhoto.count({ where: { eventId: event.id } })) >= MAX_GALLERY_PHOTOS) return json({ error: GALLERY_ERRORS.full }, 409);

  let saved: { path: string; thumbPath: string } | null = null;
  try {
    const photo = await processGalleryPhoto(Buffer.from(await file.arrayBuffer()));
    saved = await saveGalleryPhoto(slug, photo);
    const files = saved;
    const row = await db.$transaction(async (tx) => {
      const count = await tx.galleryPhoto.count({ where: { eventId: event.id } });
      const last = await tx.galleryPhoto.aggregate({ where: { eventId: event.id }, _max: { position: true } });
      const created = await tx.galleryPhoto.create({
        data: {
          eventId: event.id,
          ...files,
          width: photo.width,
          height: photo.height,
          caption: caption.caption,
          position: (last._max.position ?? -1) + 1,
          uploadedByName: admin.name,
        },
        select: { id: true },
      });
      await writeGalleryAudit(tx, event.id, admin, countChange(count, count + 1));
      return created;
    });
    console.info(`[admin] ${admin.name} (${admin.uid}) added photo #${row.id} to ${slug}`);
    refreshPublicPagesFromRoute();
    return json({ id: row.id, ...files });
  } catch (err) {
    if (saved) await deleteGalleryFiles([saved.path, saved.thumbPath]);
    if (err instanceof PhotoError) return json({ error: err.userMessage }, 400);
    console.error("[admin] gallery upload failed:", err);
    return json({ error: "ፎቶውን ማስቀመጥ አልተቻለም፤ እንደገና ይሞክሩ።" }, 500);
  }
}
