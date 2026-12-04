"use client";

import Script from "next/script";
import { TELEGRAM_WEB_APP_SCRIPT, telegramWebApp } from "@/lib/telegram-webapp";

/** Header colour inside Telegram: the brand maroon of the nav card. */
const HEADER_COLOR = "#5A1A14";

/** Telegram Mini App setup. Inside Telegram: full height, maroon header. Outside: nothing happens. */
export function TelegramMiniApp() {
  return (
    <Script
      src={TELEGRAM_WEB_APP_SCRIPT}
      strategy="afterInteractive"
      onReady={() => {
        const wa = telegramWebApp();
        if (!wa) return;
        wa.ready();
        wa.expand();
        if (wa.isVersionAtLeast("6.1")) wa.setHeaderColor(HEADER_COLOR);
      }}
    />
  );
}
