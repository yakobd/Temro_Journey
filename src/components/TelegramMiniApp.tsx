"use client";

import { useEffect } from "react";
import { TELEGRAM_WEB_APP_SCRIPT, openedInTelegram, telegramWebApp } from "@/lib/telegram-webapp";

/** Header colour inside Telegram: the brand maroon of the nav card. */
const HEADER_COLOR = "#5A1A14";

function sessionStore(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Telegram Mini App setup. Opened as a Mini App: load telegram-web-app.js,
 * then full height and a maroon header. Anywhere else: no Telegram script
 * loads at all, so nothing extra is fetched or logged.
 */
export function TelegramMiniApp() {
  useEffect(() => {
    if (!openedInTelegram(window.location.hash, sessionStore())) return;
    if (document.querySelector(`script[src="${TELEGRAM_WEB_APP_SCRIPT}"]`)) return;
    const script = document.createElement("script");
    script.src = TELEGRAM_WEB_APP_SCRIPT;
    script.async = true;
    script.onload = () => {
      const wa = telegramWebApp();
      if (!wa) return;
      wa.ready();
      wa.expand();
      if (wa.isVersionAtLeast("6.1")) wa.setHeaderColor(HEADER_COLOR);
      // Dragging the map or the sheet's handle down must not close the Mini App;
      // users can still close it by swiping Telegram's header.
      if (wa.isVersionAtLeast("7.7")) wa.disableVerticalSwipes?.();
    };
    document.head.appendChild(script);
  }, []);
  return null;
}
