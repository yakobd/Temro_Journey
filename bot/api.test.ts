import { GrammyError, HttpError } from "grammy";
import { describe, expect, it } from "vitest";
import { classifySendError } from "./api";

const tgError = (code: number, description: string) =>
  new GrammyError(`Call to 'sendMessage' failed! (${code}: ${description})`, { ok: false, error_code: code, description }, "sendMessage", {});

describe("classifySendError", () => {
  it("treats blocked users and gone chats as unreachable", () => {
    expect(classifySendError(tgError(403, "Forbidden: bot was blocked by the user"))).toBe("unreachable");
    expect(classifySendError(tgError(403, "Forbidden: user is deactivated"))).toBe("unreachable");
    expect(classifySendError(tgError(400, "Bad Request: chat not found"))).toBe("unreachable");
  });

  it("retries rate limits, server errors and network errors", () => {
    expect(classifySendError(tgError(429, "Too Many Requests: retry after 5"))).toBe("temporary");
    expect(classifySendError(tgError(502, "Bad Gateway"))).toBe("temporary");
    expect(classifySendError(new HttpError("Network request for 'sendMessage' failed!", new Error("ECONNRESET")))).toBe("temporary");
    expect(classifySendError(new Error("something else"))).toBe("temporary");
  });

  it("does not retry other bad requests", () => {
    expect(classifySendError(tgError(400, "Bad Request: can't parse entities"))).toBe("permanent");
  });
});
