import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import type { AuditChange } from "./event-form";
import { deleteGalleryFiles, galleryFile, processGalleryPhoto, saveGalleryPhoto } from "./gallery";
import {
  countChange,
  GALLERY_CONSENT_NOTE,
  GALLERY_ERRORS,
  GALLERY_MERGE_MS,
  galleryAudit,
  galleryOpen,
  MAX_CAPTION_LENGTH,
  MAX_GALLERY_BYTES,
  movedOrder,
  validateCaption,
} from "./gallery-rules";
import { PhotoError } from "./photo";

const image = (format: "png" | "jpeg" | "webp", width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: { r: 200, g: 150, b: 46 } } })
    .toFormat(format)
    .toBuffer();

describe("processGalleryPhoto", () => {
  it.each(["png", "jpeg", "webp"] as const)("turns a large %s into a WebP of at most 1600 px plus a 400 px thumbnail", async (format) => {
    const out = await processGalleryPhoto(await image(format, 3000, 2000));
    const full = await sharp(out.full).metadata();
    const thumb = await sharp(out.thumb).metadata();
    expect([full.format, full.width, full.height]).toEqual(["webp", 1600, 1067]);
    expect([out.width, out.height]).toEqual([1600, 1067]);
    expect([thumb.format, thumb.width, thumb.height]).toEqual(["webp", 400, 267]);
  });

  it("never enlarges a small photo", async () => {
    const out = await processGalleryPhoto(await image("jpeg", 800, 1200));
    expect([out.width, out.height]).toEqual([800, 1200]);
    const thumb = await sharp(out.thumb).metadata();
    expect([thumb.width, thumb.height]).toEqual([267, 400]);
  });

  it("drops metadata (GPS and all) and turns the photo upright", async () => {
    // A 600×300 photo taken sideways: EXIF orientation 6 (rotate 90°), with camera metadata.
    const sideways = await sharp({ create: { width: 600, height: 300, channels: 3, background: "#5a1a14" } })
      .jpeg()
      .withMetadata({ orientation: 6, exif: { IFD0: { Make: "Phone", Model: "Camera" } } })
      .toBuffer();
    expect((await sharp(sideways).metadata()).exif).toBeDefined();
    const out = await processGalleryPhoto(sideways);
    const meta = await sharp(out.full).metadata();
    expect([meta.width, meta.height]).toEqual([300, 600]);
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
  });

  it("rejects other formats, unreadable files and files over ten megabytes", async () => {
    const gif = await sharp({ create: { width: 10, height: 10, channels: 3, background: "#000" } }).gif().toBuffer();
    await expect(processGalleryPhoto(gif)).rejects.toThrow(new PhotoError(GALLERY_ERRORS.type));
    await expect(processGalleryPhoto(Buffer.from("not an image"))).rejects.toThrow(new PhotoError(GALLERY_ERRORS.unreadable));
    await expect(processGalleryPhoto(Buffer.alloc(MAX_GALLERY_BYTES + 1))).rejects.toThrow(new PhotoError(GALLERY_ERRORS.tooBig));
  });
});

describe("saving and deleting gallery files", () => {
  it("saves both files under gallery/<slug>/ and deletes them again", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "temro80-gallery-"));
    try {
      const photo = await processGalleryPhoto(await image("png", 1000, 700));
      const saved = await saveGalleryPhoto("timket-exhibition", photo, dir);
      expect(saved.path).toMatch(/^\/uploads\/gallery\/timket-exhibition\/[a-z0-9]+\.webp$/);
      expect(saved.thumbPath).toBe(saved.path.replace(/\.webp$/, "-t.webp"));
      const fullFile = galleryFile(saved.path, dir)!;
      expect((await readFile(fullFile)).equals(photo.full)).toBe(true);
      await deleteGalleryFiles([saved.path, saved.thumbPath, "/uploads/gallery/timket-exhibition/gone.webp"], dir);
      await expect(stat(fullFile)).rejects.toThrow();
      await expect(stat(galleryFile(saved.thumbPath, dir)!)).rejects.toThrow();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("refuses a bad slug", async () => {
    const photo = await processGalleryPhoto(await image("png", 20, 20));
    await expect(saveGalleryPhoto("../etc", photo, tmpdir())).rejects.toThrow();
  });

  it("galleryFile maps only gallery paths, never outside the folder", () => {
    const dir = path.join(tmpdir(), "uploads");
    expect(galleryFile("/uploads/gallery/zema/abc123.webp", dir)).toBe(path.join(dir, "gallery", "zema", "abc123.webp"));
    expect(galleryFile("/uploads/gallery/zema/abc123-t.webp", dir)).toBe(path.join(dir, "gallery", "zema", "abc123-t.webp"));
    for (const bad of [
      "/uploads/gallery/../speakers/x.webp",
      "/uploads/gallery/zema/../../x.webp",
      "/uploads/speakers/x.webp",
      "/uploads/gallery/zema/x.jpg",
      "/uploads/gallery/zema/sub/x.webp",
      "gallery/zema/x.webp",
    ]) {
      expect(galleryFile(bad, dir)).toBeNull();
    }
  });
});

describe("gallery rules", () => {
  it("photos can be added once the program has started", () => {
    expect(galleryOpen({ startsAt: 1000 }, 999)).toBe(false);
    expect(galleryOpen({ startsAt: new Date(1000) }, 1000)).toBe(true);
  });

  it("captions are trimmed, optional and limited", () => {
    expect(validateCaption("  የጥምቀት   ዐውደ ርዕይ ")).toEqual({ ok: true, caption: "የጥምቀት ዐውደ ርዕይ" });
    expect(validateCaption("")).toEqual({ ok: true, caption: null });
    expect(validateCaption(undefined)).toEqual({ ok: true, caption: null });
    expect(validateCaption("ሀ".repeat(MAX_CAPTION_LENGTH + 1))).toEqual({ ok: false, error: GALLERY_ERRORS.captionTooLong });
  });

  it("moves a photo one place up or down", () => {
    expect(movedOrder([1, 2, 3], 2, -1)).toEqual([2, 1, 3]);
    expect(movedOrder([1, 2, 3], 2, 1)).toEqual([1, 3, 2]);
    expect(movedOrder([1, 2, 3], 1, -1)).toBeNull();
    expect(movedOrder([1, 2, 3], 3, 1)).toBeNull();
    expect(movedOrder([1, 2, 3], 9, 1)).toBeNull();
  });

  it("the consent note says photos are public and to ask first, above all for children", () => {
    expect(GALLERY_CONSENT_NOTE).toContain("ለሕዝብ");
    expect(GALLERY_CONSENT_NOTE).toContain("ሕፃናት");
    expect(GALLERY_CONSENT_NOTE).not.toMatch(/[A-Za-z]/);
  });
});

describe("galleryAudit", () => {
  const admin = { uid: 42 };
  const T = 1_000_000;
  const last = (over: Partial<{ telegramUserId: number; createdAt: number; changes: AuditChange[] }> = {}) => ({
    id: 9,
    telegramUserId: 42,
    createdAt: T,
    changes: [countChange(4, 5)],
    ...over,
  });

  it("merges the same admin's uploads within ten minutes, keeping the first count", () => {
    expect(galleryAudit(last(), admin, T + 60_000, countChange(5, 6))).toEqual({ kind: "update", id: 9, changes: [countChange(4, 6)] });
  });

  it("adds a different kind of change to the merged entry; captions are always listed", () => {
    const caption: AuditChange = { field: "galleryCaption", old: "", new: "ሀ" };
    const merged = galleryAudit(last(), admin, T + 1000, caption);
    expect(merged).toEqual({ kind: "update", id: 9, changes: [countChange(4, 5), caption] });
    const caption2: AuditChange = { field: "galleryCaption", old: "", new: "ለ" };
    const again = galleryAudit(last({ changes: [countChange(4, 5), caption] }), admin, T + 2000, caption2);
    expect(again.changes).toEqual([countChange(4, 5), caption, caption2]);
  });

  it("starts a new entry for another admin, after ten minutes, or after a non-gallery edit", () => {
    expect(galleryAudit(last({ telegramUserId: 7 }), admin, T + 1000, countChange(5, 6)).kind).toBe("create");
    expect(galleryAudit(last(), admin, T + GALLERY_MERGE_MS + 1, countChange(5, 6)).kind).toBe("create");
    expect(galleryAudit(last({ changes: [{ field: "venue", old: "", new: "አዳራሽ" }] }), admin, T + 1000, countChange(5, 6)).kind).toBe("create");
    expect(galleryAudit(null, admin, T, countChange(0, 1))).toEqual({ kind: "create", changes: [countChange(0, 1)] });
  });
});
