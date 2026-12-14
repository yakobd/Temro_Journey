/**
 * Each program page's own look: an accent colour (dark enough for white text, and in the warm,
 * earthy family of the maroon and gold) and an illustration (src/components/ProgramArt.tsx).
 * Programs added later on the admin page get a colour from the fallback palette and the church
 * illustration, so they still have a page.
 */

export type ArtKind =
  | "candle"
  | "book"
  | "chant"
  | "road"
  | "timket"
  | "talk"
  | "phone"
  | "family"
  | "dome"
  | "signing"
  | "frames"
  | "masks"
  | "scroll"
  | "crest"
  | "church";

/** A program's own poster, in public/images/programs/. */
export interface ProgramPoster {
  src: string;
  width: number;
  height: number;
  /** Read out by screen readers (Amharic) */
  alt: string;
}

export interface ProgramLook {
  /** Accent colour (hex); white text on it meets WCAG AA */
  accent: string;
  art: ArtKind;
  /** Shown on the program page instead of the illustration, when the program has one */
  poster?: ProgramPoster;
}

const LOOKS: Record<string, ProgramLook> = {
  thanksgiving: { accent: "#9A4F12", art: "candle" },
  "research-paper-1": { accent: "#2C5A85", art: "book" },
  "research-paper-3": { accent: "#2C5A85", art: "book" },
  "yaredawi-zema": {
    accent: "#6E3A84",
    art: "chant",
    poster: { src: "/images/programs/yaredawi-zema.webp", width: 1080, height: 1350, alt: "የያሬዳዊ ዜማ እና መዝሙር መርሐግብር ማስታወቂያ፦ የቅዱስ ያሬድ ሥዕል" },
  },
  "run-and-walk": { accent: "#2B6E4F", art: "road" },
  "timket-exhibition": { accent: "#1C6E8C", art: "timket" },
  "panel-discussion": { accent: "#4F4589", art: "talk" },
  technology: { accent: "#36537A", art: "phone" },
  "children-and-parents": { accent: "#A2432A", art: "family" },
  fundraising: { accent: "#7A5A12", art: "dome" },
  "deaf-community": { accent: "#246F6A", art: "signing" },
  exhibition: { accent: "#8E4127", art: "frames" },
  arts: { accent: "#93334F", art: "masks" },
  "abinet-and-monasteries": { accent: "#63512F", art: "scroll" },
  "closing-ceremony": { accent: "#5A1A14", art: "crest" },
};

/** For programs added on the admin page: a colour picked from the slug, so it stays the same. */
const FALLBACK_ACCENTS = ["#7A3B2E", "#3E5C76", "#5B4A7A", "#2F6B58", "#875A1F"];

export function programLook(slug: string): ProgramLook {
  const look = LOOKS[slug];
  if (look) return look;
  let hash = 0;
  for (const ch of slug) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return { accent: FALLBACK_ACCENTS[hash % FALLBACK_ACCENTS.length], art: "church" };
}

/** Slugs with their own look (for tests). */
export const PROGRAMS_WITH_LOOKS = Object.keys(LOOKS);

/** All accent colours in use (for tests). */
export const ALL_ACCENTS = [...new Set([...Object.values(LOOKS).map((l) => l.accent), ...FALLBACK_ACCENTS])];
