"use client";

import { useSyncExternalStore } from "react";

/*
 * Whether the nav card is expanded (date line and four countdown boxes) or compact (one row,
 * the default). The choice lasts for the browser session only (sessionStorage), which also
 * works inside the Telegram Mini App. The server and the hydration pass see "compact".
 */

export const NAV_EXPANDED_KEY = "temro80:nav-expanded";

type SessionLike = Pick<Storage, "getItem" | "setItem">;

/** The stored choice; compact when nothing is stored or storage is blocked. */
export function readNavExpanded(storage: SessionLike | null): boolean {
  try {
    return storage?.getItem(NAV_EXPANDED_KEY) === "1";
  } catch {
    return false;
  }
}

/** Store the choice; blocked storage only means it is not remembered. */
export function writeNavExpanded(storage: SessionLike | null, expanded: boolean): void {
  try {
    storage?.setItem(NAV_EXPANDED_KEY, expanded ? "1" : "0");
  } catch {
    // Private modes can refuse storage: the card still toggles for this page.
  }
}

function session(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

let current: boolean | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): boolean {
  if (current === null) current = readNavExpanded(session());
  return current;
}

const getServerSnapshot = (): boolean => false;

/** Flip the card between compact and expanded, and remember it for the session. */
export function toggleNavExpanded(): void {
  current = !getSnapshot();
  writeNavExpanded(session(), current);
  listeners.forEach((l) => l());
}

export function useNavExpanded(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
