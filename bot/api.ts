/**
 * Telegram API setup shared by the bot process and the CLI tools: rate
 * limiting and automatic retries, plus how to read a failed send.
 */

import { autoRetry } from "@grammyjs/auto-retry";
import { apiThrottler } from "@grammyjs/transformer-throttler";
import { GrammyError, HttpError, type Api } from "grammy";

/** Stay under Telegram's ~30 messages/second limit for bots. */
export const MAX_MESSAGES_PER_SECOND = 25;

/**
 * Install the throttler, then auto-retry. grammY runs the last installed
 * transformer first, so every retry goes through the throttler again.
 * Retries are bounded: a send that keeps failing is handed back to the
 * reminder run, which releases its claim so the next run tries again.
 * Network errors (HttpError) are handed back at once: auto-retry would
 * otherwise retry them forever, and a reminder run (or a shutdown waiting for
 * it) could hang for as long as the network is down. Polling has its own
 * retry loop for them.
 */
export function configureApi(api: Api): void {
  api.config.use(
    apiThrottler({
      global: {
        reservoir: MAX_MESSAGES_PER_SECOND,
        reservoirRefreshAmount: MAX_MESSAGES_PER_SECOND,
        reservoirRefreshInterval: 1000,
      },
    }),
  );
  api.config.use(autoRetry({ maxRetryAttempts: 3, maxDelaySeconds: 60, rethrowHttpErrors: true }));
}

export type SendFailure =
  /** The user blocked the bot, deleted their account, or the chat is gone: stop sending to them */
  | "unreachable"
  /** Network trouble, rate limit or a Telegram server error: try again on the next run */
  | "temporary"
  /** Anything else (e.g. a malformed message): retrying would fail the same way */
  | "permanent";

export function classifySendError(err: unknown): SendFailure {
  if (err instanceof HttpError) return "temporary";
  if (err instanceof GrammyError) {
    if (err.error_code === 403) return "unreachable";
    if (err.error_code === 400 && /chat not found|user is deactivated|bot was kicked|chat was deleted/i.test(err.description)) {
      return "unreachable";
    }
    if (err.error_code === 429 || err.error_code >= 500) return "temporary";
    return "permanent";
  }
  return "temporary";
}
