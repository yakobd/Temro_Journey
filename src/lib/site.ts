/** Site-wide titles and the share preview text (Amharic, per CLAUDE.md). */

export const SITE_TITLE = "ተምሮ 80 ጉዞ ካርታ";

export const SITE_DESCRIPTION =
  "የተምሮ ማስተማር ሰንበት ትምህርት ቤት የ80ኛ ዓመት በዓል መርሐግብሮች ጉዞ ካርታ፤ ምስካየ ኅዙናን መድኃኔዓለም ገዳም።";

/** The share preview's title (link previews in Telegram, WhatsApp, Facebook). */
export const SHARE_TITLE = "የተምሮ ማስተማር ሰንበት ትምህርት ቤት 80ኛ ዓመት በዓል · የጉዞ ካርታ";

export const SHARE_DESCRIPTION =
  "ከኅዳር እስከ ግንቦት ፳፻፲፱ ዓ.ም የሚካሄዱት 14 መርሐግብሮች በካርታ ላይ፤ ቀጣዩ መርሐግብር፣ የቀረው ጊዜ እና ማሳሰቢያ በቴሌግራም።";

/** The two title lines drawn on the share image, and the badge under them. */
export const OG_TITLE = ["የተምሮ ማስተማር ሰንበት ትምህርት ቤት", "80ኛ ዓመት በዓል"] as const;
export const OG_SUBTITLE = "የጉዞ ካርታ";
export const OG_PLACE = "ምስካየ ኅዙናን መድኃኔዓለም ገዳም";
export const OG_ALT = `${OG_TITLE.join(" ")} · ${OG_SUBTITLE}`;

export const THEME_COLOR = "#5A1A14";

/**
 * The site's public address, for absolute links in the share preview. From
 * WEBAPP_URL at build time (the server's .env); localhost otherwise.
 */
export function siteUrl(env: Record<string, string | undefined> = process.env): URL {
  try {
    if (env.WEBAPP_URL) return new URL(env.WEBAPP_URL);
  } catch {
    // An invalid WEBAPP_URL: fall back rather than fail the build.
  }
  return new URL("http://localhost:3000");
}
