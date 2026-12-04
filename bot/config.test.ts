import { describe, expect, it } from "vitest";
import { ConfigError, parseAdminChatIds, readConfig } from "./config";

describe("parseAdminChatIds", () => {
  it("reads comma-separated ids, including negative group ids", () => {
    expect(parseAdminChatIds("382624789, -1001234567890 ,42")).toEqual({ ids: [382624789, -1001234567890, 42], invalid: [] });
  });

  it("is empty when unset or blank", () => {
    expect(parseAdminChatIds(undefined)).toEqual({ ids: [], invalid: [] });
    expect(parseAdminChatIds(" , ")).toEqual({ ids: [], invalid: [] });
  });

  it("drops duplicates and reports entries that are not ids", () => {
    expect(parseAdminChatIds("5,5,@jacob,1.5")).toEqual({ ids: [5], invalid: ["@jacob", "1.5"] });
  });
});

const TOKEN = "123456789:AAH-abcdefghijklmnopqrstuvwxyz012345";

describe("readConfig", () => {
  it("fails fast without a token", () => {
    expect(() => readConfig({})).toThrow(ConfigError);
    expect(() => readConfig({ TELEGRAM_BOT_TOKEN: "  " })).toThrow(/TELEGRAM_BOT_TOKEN is not set/);
  });

  it("rejects something that is not a bot token", () => {
    expect(() => readConfig({ TELEGRAM_BOT_TOKEN: "hello" })).toThrow(/does not look like a bot token/);
  });

  it("accepts an https web app URL", () => {
    const c = readConfig({ TELEGRAM_BOT_TOKEN: TOKEN, WEBAPP_URL: "https://example.org/" });
    expect(c.webAppUrl).toBe("https://example.org/");
    expect(c.webAppSkipReason).toBeNull();
  });

  it("leaves the Web App out for a missing, invalid or http URL, saying why", () => {
    expect(readConfig({ TELEGRAM_BOT_TOKEN: TOKEN }).webAppSkipReason).toMatch(/not set/);
    expect(readConfig({ TELEGRAM_BOT_TOKEN: TOKEN, WEBAPP_URL: "nope" }).webAppSkipReason).toMatch(/not a valid URL/);
    const http = readConfig({ TELEGRAM_BOT_TOKEN: TOKEN, WEBAPP_URL: "http://localhost:3000" });
    expect(http.webAppUrl).toBeNull();
    expect(http.webAppSkipReason).toMatch(/https/);
  });

  it("reads the expected bot username without @", () => {
    expect(readConfig({ TELEGRAM_BOT_TOKEN: TOKEN, NEXT_PUBLIC_BOT_USERNAME: "@temro_bot" }).expectedUsername).toBe("temro_bot");
    expect(readConfig({ TELEGRAM_BOT_TOKEN: TOKEN }).expectedUsername).toBeNull();
  });
});
