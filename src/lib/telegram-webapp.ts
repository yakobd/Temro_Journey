/**
 * The bits of Telegram's Mini App API (telegram-web-app.js) the site uses.
 * Outside Telegram the script still loads but reports no platform and no
 * init data, and everything here does nothing.
 */

interface TelegramWebApp {
  initData: string;
  platform: string;
  ready(): void;
  expand(): void;
  isVersionAtLeast(version: string): boolean;
  setHeaderColor(color: string): void;
  openTelegramLink(url: string): void;
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

export const TELEGRAM_WEB_APP_SCRIPT = "https://telegram.org/js/telegram-web-app.js";

/** The Mini App API, only when the page is actually open inside Telegram. */
export function telegramWebApp(): TelegramWebApp | null {
  if (typeof window === "undefined") return null;
  const wa = window.Telegram?.WebApp;
  if (!wa) return null;
  return wa.initData !== "" || (wa.platform && wa.platform !== "unknown") ? wa : null;
}

/** Open a t.me link inside Telegram. Returns false outside Telegram (follow the link normally). */
export function openTelegramLink(url: string): boolean {
  const wa = telegramWebApp();
  if (!wa) return false;
  wa.openTelegramLink(url);
  return true;
}
