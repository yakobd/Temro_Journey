/**
 * Speaker photos uploaded on the admin page: checked, turned upright, cropped
 * to 480×480 and saved as WebP in UPLOAD_DIR/speakers. Nginx serves
 * UPLOAD_DIR at /uploads/ in production (files added after a build are not
 * served by `next start`); in development src/app/uploads/[...path] does.
 */

import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const PHOTO_SIZE = 480;
export const ALLOWED_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp"]);

export const PHOTO_ERRORS = {
  missing: "ፎቶ አልተመረጠም።",
  tooBig: "ፎቶው ከአምስት ሜጋባይት መብለጥ የለበትም።",
  type: "የ jpg፣ png ወይም webp ፎቶ ብቻ ይስቀሉ።",
  unreadable: "ፎቶውን ማንበብ አልተቻለም፤ ሌላ ፎቶ ይሞክሩ።",
  setup: "የፎቶ ማስቀመጫው ገና አልተዘጋጀም (UPLOAD_DIR)።",
} as const;

export class PhotoError extends Error {
  constructor(public readonly userMessage: string) {
    super(userMessage);
  }
}

/**
 * Where uploads live. UPLOAD_DIR must be set in production (outside the app
 * folder, readable by Nginx); in development it defaults to ./uploads.
 */
export function uploadDir(env: Record<string, string | undefined> = process.env): string {
  const dir = env.UPLOAD_DIR?.trim();
  if (dir) return path.resolve(dir);
  if (env.NODE_ENV === "production") throw new PhotoError(PHOTO_ERRORS.setup);
  return path.resolve("uploads");
}

/** Any jpg/png/webp up to 5 MB → a 480×480 WebP (EXIF orientation applied, metadata such as GPS dropped). */
export async function processPhoto(input: Buffer): Promise<Buffer> {
  if (input.length > MAX_PHOTO_BYTES) throw new PhotoError(PHOTO_ERRORS.tooBig);
  let format: string | undefined;
  try {
    // Check the real format from the file's contents, not the name or the browser's claim.
    format = (await sharp(input).metadata()).format;
  } catch {
    throw new PhotoError(PHOTO_ERRORS.unreadable);
  }
  if (!format || !ALLOWED_FORMATS.has(format)) throw new PhotoError(PHOTO_ERRORS.type);
  try {
    return await sharp(input, { limitInputPixels: 50_000_000 })
      .rotate()
      .resize(PHOTO_SIZE, PHOTO_SIZE, { fit: "cover", position: sharp.strategy.attention })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new PhotoError(PHOTO_ERRORS.unreadable);
  }
}

/** Save a processed photo for a program; returns its public path, e.g. /uploads/speakers/research-paper-1-k3j9x2.webp */
export async function savePhoto(slug: string, webp: Buffer, dir = uploadDir()): Promise<string> {
  const name = `${slug}-${Date.now().toString(36)}${randomBytes(3).toString("hex")}.webp`;
  const folder = path.join(dir, "speakers");
  await mkdir(folder, { recursive: true, mode: 0o755 });
  await writeFile(path.join(folder, name), webp, { mode: 0o644 });
  return `/uploads/speakers/${name}`;
}
