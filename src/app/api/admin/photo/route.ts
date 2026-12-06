import { adminFor } from "@/lib/admin/auth";
import { ALLOWED_PHOTO_TYPES, MAX_PHOTO_BYTES, PHOTO_ERRORS, PhotoError, processPhoto, savePhoto } from "@/lib/admin/photo";
import { getPrisma } from "@/lib/db";

/** A little over 5 MB for the multipart wrapping around the file. */
const MAX_REQUEST_BYTES = MAX_PHOTO_BYTES + 256 * 1024;

const json = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Upload a speaker photo (admin only): multipart with "slug" and "photo".
 * Returns { path } of the saved 480×480 WebP; the form stores it in the
 * program when "አስቀምጥ" is pressed. The session cookie is SameSite=Lax, so
 * other sites cannot post here with it.
 */
export async function POST(request: Request) {
  const admin = await adminFor("uploadPhoto");
  if (admin === "signed-out") return json({ error: "ከአስተዳዳሪ ገጹ ወጥተዋል። በቴሌግራም አዲስ የመግቢያ አገናኝ ይጠይቁ።" }, 401);
  if (admin === "denied") return json({ error: "መርሐግብሮችን የማስተካከል ፈቃድ የለዎትም።" }, 403);

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_REQUEST_BYTES) return json({ error: PHOTO_ERRORS.tooBig }, 413);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ error: PHOTO_ERRORS.missing }, 400);
  }
  const slug = form.get("slug");
  const file = form.get("photo");
  if (typeof slug !== "string" || !/^[a-z0-9-]{1,80}$/.test(slug)) return json({ error: "መርሐግብሩ አልተገኘም።" }, 400);
  if (!(file instanceof File) || file.size === 0) return json({ error: PHOTO_ERRORS.missing }, 400);
  if (file.size > MAX_PHOTO_BYTES) return json({ error: PHOTO_ERRORS.tooBig }, 413);
  if (!(ALLOWED_PHOTO_TYPES as readonly string[]).includes(file.type)) return json({ error: PHOTO_ERRORS.type }, 415);

  const event = await getPrisma().event.findUnique({ where: { slug }, select: { id: true } });
  if (!event) return json({ error: "መርሐግብሩ አልተገኘም።" }, 404);

  try {
    const webp = await processPhoto(Buffer.from(await file.arrayBuffer()));
    const path = await savePhoto(slug, webp);
    console.info(`[admin] ${admin.name} (${admin.uid}) uploaded ${path}`);
    return json({ path });
  } catch (err) {
    if (err instanceof PhotoError) return json({ error: err.userMessage }, 400);
    console.error("[admin] photo upload failed:", err);
    return json({ error: "ፎቶውን ማስቀመጥ አልተቻለም፤ እንደገና ይሞክሩ።" }, 500);
  }
}
