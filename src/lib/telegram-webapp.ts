/**
 * The bits of Telegram's Mini App API (telegram-web-app.js) the site uses.
 * The script is loaded only when the page was opened as a Mini App (see
 * openedInTelegram); elsewhere window.Telegram is undefined and everything
 * here does nothing.
 */

interface TelegramWebApp {
  initData: string;
  platform: string;
  ready(): void;
  expand(): void;
  isVersionAtLeast(version: string): boolean;
  setHeaderColor(color: string): void;
  /** Bot API 7.7+: stop vertical swipes from minimising the Mini App (the map and sheet use them). */
  disableVerticalSwipes?(): void;
  openTelegramLink(url: string): void;
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

export const TELEGRAM_WEB_APP_SCRIPT = "https://telegram.org/js/telegram-web-app.js";

/** sessionStorage flag: this tab was opened as a Mini App (Telegram may drop the hash on reload). */
export const MINI_APP_FLAG = "temro80:mini-app";

/** Launch parameters Telegram puts in the URL hash when it opens a Mini App. */
const LAUNCH_PARAMS = ["tgWebAppData", "tgWebAppPlatform", "tgWebAppVersion"];

/**
 * Whether the page was opened as a Telegram Mini App: Telegram's launch
 * parameters are in the URL hash, or were in an earlier load of this tab.
 * Pure, so it can be tested; the browser passes location.hash and sessionStorage.
 */
export function openedInTelegram(hash: string, storage: Pick<Storage, "getItem" | "setItem"> | null): boolean {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  if (LAUNCH_PARAMS.some((p) => params.has(p))) {
    try {
      storage?.setItem(MINI_APP_FLAG, "1");
    } catch {
      // Storage can be blocked; the hash alone is enough for this load.
    }
    return true;
  }
  try {
    return storage?.getItem(MINI_APP_FLAG) === "1";
  } catch {
    return false;
  }
}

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
