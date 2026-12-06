import { InlineKeyboard } from "grammy";
import type { KeyButton } from "./messages";

/** Turn plain button rows (from the pure message/picker functions) into a grammY inline keyboard. */
export function toInlineKeyboard(rows: readonly (readonly KeyButton[])[]): InlineKeyboard {
  return InlineKeyboard.from(
    rows.map((row) =>
      row.map((b) =>
        "webAppUrl" in b
          ? InlineKeyboard.webApp(b.text, b.webAppUrl)
          : "url" in b
            ? InlineKeyboard.url(b.text, b.url)
            : InlineKeyboard.text(b.text, b.data),
      ),
    ),
  );
}
