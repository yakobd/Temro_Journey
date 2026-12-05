import { readFile } from "node:fs/promises";
import path from "node:path";
import { uploadDir } from "@/lib/admin/photo";

const TYPES: Record<string, string> = { ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png" };

/**
 * Uploaded files (UPLOAD_DIR) in development. In production Nginx serves
 * /uploads/ straight from UPLOAD_DIR (deploy/nginx/*.conf) and this answers 404.
 */
export async function GET(_request: Request, { params }: RouteContext<"/uploads/[...path]">) {
  if (process.env.NODE_ENV === "production") return new Response("Not found", { status: 404 });

  const parts = (await params).path;
  const root = uploadDir();
  const file = path.resolve(root, ...parts);
  const type = TYPES[path.extname(file).toLowerCase()];
  // Stay inside UPLOAD_DIR, images only.
  if (!type || !file.startsWith(root + path.sep)) return new Response("Not found", { status: 404 });

  try {
    const body = await readFile(file);
    return new Response(new Uint8Array(body), {
      headers: { "Content-Type": type, "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
