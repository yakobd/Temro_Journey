import "server-only";

import { revalidatePath, revalidateTag, updateTag } from "next/cache";
import { EVENTS_CACHE_TAG } from "@/lib/event-source";

/**
 * After a save: expire the programs' cached data, and the prerendered map and program pages
 * built from it, so the very next visit (by anyone) renders the change. updateTag alone left
 * the first visit to a prerendered page on its old copy. Only from server actions.
 */
export function refreshPublicPages(): void {
  updateTag(EVENTS_CACHE_TAG);
  revalidatePath("/");
  revalidatePath("/events/[slug]", "layout"); // the pages and their share images
}

/** The same from a route handler (the photo uploads), where updateTag is not available. */
export function refreshPublicPagesFromRoute(): void {
  revalidateTag(EVENTS_CACHE_TAG, { expire: 0 });
  revalidatePath("/");
  revalidatePath("/events/[slug]", "layout");
}
