"use client";

import { useEffect } from "react";
import { openedInTelegram } from "@/lib/telegram-webapp";

function sessionStore(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Counts one page view (src/app/api/hit/route.ts): which page, and whether it is open inside
 * Telegram. No cookies, no identifiers; nothing is read back. Only on the public pages.
 */
export function VisitBeacon() {
  useEffect(() => {
    const telegram = openedInTelegram(window.location.hash, sessionStore()) || /Telegram/i.test(navigator.userAgent);
    const body = JSON.stringify({ p: window.location.pathname, tg: telegram });
    try {
      if (navigator.sendBeacon?.("/api/hit", body)) return;
    } catch {
      // Fall through to fetch.
    }
    void fetch("/api/hit", { method: "POST", body, keepalive: true }).catch(() => {});
  }, []);
  return null;
}
