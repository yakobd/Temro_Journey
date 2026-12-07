/**
 * Gallery photos uploaded on the admin page: checked by their contents, turned upright, metadata
 * (GPS and all) dropped, resized to at most 1600 px plus a 400 px thumbnail, both WebP, saved in
 * UPLOAD_DIR/gallery/<slug>/. Nginx serves UPLOAD_DIR at /uploads/ in production; in development
 * src/app/uploads/[...path] does.
 */

import { randomBytes } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { GALLERY_ERRORS, GALLERY_MAX_SIDE, GALLERY_THUMB_SIDE, MAX_GALLERY_BYTES } from "./gallery-rules";
import { PhotoError, uploadDir } from "./photo";

const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp"]);

export interface ProcessedPhoto {
  full: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
}

export async function processGalleryPhoto(input: Buffer): Promise<ProcessedPhoto> {
  if (input.length > MAX_GALLERY_BYTES) throw new PhotoError(GALLERY_ERRORS.tooBig);
  let format: string | undefined;
  try {
    format = (await sharp(input).metadata()).format;
  } catch {
    throw new PhotoError(GALLERY_ERRORS.unreadable);
  }
  if (!format || !ALLOWED_FORMATS.has(format)) throw new PhotoError(GALLERY_ERRORS.type);
  try {
    // rotate() applies the EXIF orientation; the output carries no metadata.
    const upright = sharp(input, { limitInputPixels: 80_000_000 }).rotate();
    const full = await upright
      .clone()
      .resize(GALLERY_MAX_SIDE, GALLERY_MAX_SIDE, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    const thumb = await upright
      .clone()
      .resize(GALLERY_THUMB_SIDE, GALLERY_THUMB_SIDE, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 74 })
      .toBuffer();
    return { full: full.data, thumb, width: full.info.width, height: full.info.height };
  } catch {
    throw new PhotoError(GALLERY_ERRORS.unreadable);
  }
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Save both files; returns their public paths. */
export async function saveGalleryPhoto(slug: string, photo: ProcessedPhoto, dir = uploadDir()): Promise<{ path: string; thumbPath: string }> {
  if (!SLUG_RE.test(slug)) throw new Error(`Bad slug for a gallery folder: ${slug}`);
  const name = `${Date.now().toString(36)}${randomBytes(4).toString("hex")}`;
  const folder = path.join(dir, "gallery", slug);
  await mkdir(folder, { recursive: true, mode: 0o755 });
  await writeFile(path.join(folder, `${name}.webp`), photo.full, { mode: 0o644 });
  await writeFile(path.join(folder, `${name}-t.webp`), photo.thumb, { mode: 0o644 });
  return { path: `/uploads/gallery/${slug}/${name}.webp`, thumbPath: `/uploads/gallery/${slug}/${name}-t.webp` };
}

/** The file on disk for a stored /uploads/gallery/… path, or null for anything else. */
export function galleryFile(publicPath: string, dir = uploadDir()): string | null {
  const m = /^\/uploads\/gallery\/([a-z0-9-]+)\/([a-z0-9]+(?:-t)?\.webp)$/.exec(publicPath);
  if (!m) return null;
  const root = path.join(dir, "gallery");
  const file = path.resolve(root, m[1], m[2]);
  return file.startsWith(root + path.sep) ? file : null;
}

/** Delete a removed photo's files; a file already gone is fine. */
export async function deleteGalleryFiles(paths: readonly string[], dir = uploadDir()): Promise<void> {
  for (const p of paths) {
    const file = galleryFile(p, dir);
    if (!file) continue;
    try {
      await unlink(file);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") console.warn(`[admin] could not delete ${p}:`, err);
    }
  }
}
