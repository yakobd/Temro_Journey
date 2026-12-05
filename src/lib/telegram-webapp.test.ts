import { describe, expect, it } from "vitest";
import { MINI_APP_FLAG, openedInTelegram } from "./telegram-webapp";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

// What Telegram appends when the bot's menu button or a web_app button opens the map.
const LAUNCH_HASH =
  "#tgWebAppData=query_id%3DAAH%26user%3D%257B%257D%26auth_date%3D1%26hash%3Dabc&tgWebAppVersion=8.0&tgWebAppPlatform=android&tgWebAppThemeParams=%7B%7D";

describe("openedInTelegram", () => {
  it("recognises Telegram's launch parameters in the hash, and remembers them for this tab", () => {
    const storage = memoryStorage();
    expect(openedInTelegram(LAUNCH_HASH, storage)).toBe(true);
    expect(storage.map.get(MINI_APP_FLAG)).toBe("1");
    // A reload inside Telegram that lost the hash still counts.
    expect(openedInTelegram("", storage)).toBe(true);
  });

  it("any one launch parameter is enough (Telegram Desktop sends no tgWebAppData for some buttons)", () => {
    expect(openedInTelegram("#tgWebAppPlatform=tdesktop&tgWebAppVersion=7.10", memoryStorage())).toBe(true);
  });

  it("a normal visit is not a Mini App", () => {
    for (const hash of ["", "#", "#stop-3", "#tgWebApp", "#utm_source=telegram"]) {
      expect(openedInTelegram(hash, memoryStorage())).toBe(false);
    }
  });

  it("works when storage is missing or blocked", () => {
    const blocked = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("SecurityError");
      },
    };
    expect(openedInTelegram(LAUNCH_HASH, blocked)).toBe(true);
    expect(openedInTelegram("", blocked)).toBe(false);
    expect(openedInTelegram(LAUNCH_HASH, null)).toBe(true);
    expect(openedInTelegram("", null)).toBe(false);
  });
});
