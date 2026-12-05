import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { MAX_PHOTO_BYTES, PHOTO_ERRORS, PhotoError, processPhoto, savePhoto, uploadDir } from "./photo";

const image = (format: "png" | "jpeg" | "webp", width = 1200, height = 800) =>
  sharp({ create: { width, height, channels: 3, background: { r: 90, g: 26, b: 20 } } })
    .toFormat(format)
    .toBuffer();

describe("processPhoto", () => {
  it.each(["png", "jpeg", "webp"] as const)("turns a %s into a 480×480 WebP", async (format) => {
    const out = await processPhoto(await image(format));
    const meta = await sharp(out).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["webp", 480, 480]);
  });

  it("rejects files that are not jpg, png or webp, whatever their name", async () => {
    const gif = await sharp({ create: { width: 10, height: 10, channels: 3, background: "#000" } }).gif().toBuffer();
    await expect(processPhoto(gif)).rejects.toThrow(new PhotoError(PHOTO_ERRORS.type));
    await expect(processPhoto(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"))).rejects.toThrow(PhotoError);
    await expect(processPhoto(Buffer.from("not an image"))).rejects.toThrow(new PhotoError(PHOTO_ERRORS.unreadable));
  });

  it("rejects files over five megabytes", async () => {
    await expect(processPhoto(Buffer.alloc(MAX_PHOTO_BYTES + 1))).rejects.toThrow(new PhotoError(PHOTO_ERRORS.tooBig));
  });
});

describe("savePhoto and uploadDir", () => {
  it("saves under speakers/ with the program's slug and returns the public path", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "temro80-uploads-"));
    try {
      const webp = await processPhoto(await image("png"));
      const publicPath = await savePhoto("research-paper-1", webp, dir);
      expect(publicPath).toMatch(/^\/uploads\/speakers\/research-paper-1-[a-z0-9]+\.webp$/);
      const saved = await readFile(path.join(dir, publicPath.replace("/uploads/", "")));
      expect(saved.equals(webp)).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("uses UPLOAD_DIR; ./uploads in development; must be set in production", () => {
    expect(uploadDir({ UPLOAD_DIR: "/srv/temro80/uploads" })).toBe(path.resolve("/srv/temro80/uploads"));
    expect(uploadDir({ NODE_ENV: "development" })).toBe(path.resolve("uploads"));
    expect(() => uploadDir({ NODE_ENV: "production" })).toThrow(PhotoError);
  });
});
