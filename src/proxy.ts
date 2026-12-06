/**
 * A real 404 for program pages that do not exist (unknown or unpublished programs).
 *
 * With Cache Components the page's prerendered shell is sent before the page can call
 * notFound(), so the first response for a missing program would carry a 200 status (with a
 * noindex tag). This check runs before rendering: one indexed lookup per program page request.
 * If the database cannot answer, the request goes through and the page decides from its
 * fallback data (reference/events.json).
 */

import { NextResponse, type NextRequest } from "next/server";
import { programPageExists } from "@/lib/event-source";

export async function proxy(request: NextRequest) {
  let slug: string;
  try {
    slug = decodeURIComponent(request.nextUrl.pathname.split("/")[2] ?? "");
  } catch {
    slug = ""; // a malformed address: no such program
  }
  if ((await programPageExists(slug)) === false) {
    // No route answers this path, so Next.js serves the Amharic not-found page with a 404.
    return NextResponse.rewrite(new URL("/_program-not-found", request.url));
  }
  return NextResponse.next();
}

export const config = {
  // The page itself only: not its share image (/events/<slug>/opengraph-image), which 404s on its own.
  matcher: "/events/:slug",
};
