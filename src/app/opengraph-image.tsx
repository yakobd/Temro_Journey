/**
 * The share preview (Open Graph image, 1200×630) for the site link in
 * Telegram, WhatsApp and Facebook. Built once at build time by Next.js
 * (ImageResponse), in the maroon and gold of the map, with both logos.
 *
 * Fonts: ImageResponse cannot use next/font's woff2 files, and draws variable
 * fonts at their default weight, so static Noto Ethiopic TTFs (SIL Open Font
 * License) live in src/assets/fonts. Without an Ethiopic font the Amharic
 * would come out as empty boxes.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { OG_ALT, OG_PLACE, OG_SUBTITLE, OG_TITLE } from "@/lib/site";

export const alt = OG_ALT;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const MAROON = "#5A1A14";
const MAROON_DARK = "#3A0E0A";
const GOLD = "#C8962E";
const GOLD_LIGHT = "#E9C46A";
const CREAM = "#FBF6EA";

const dataUri = (png: Buffer) => `data:image/png;base64,${png.toString("base64")}`;

function Logo({ src }: { src: string }) {
  return (
    <div
      style={{
        width: 188,
        height: 188,
        borderRadius: 94,
        background: CREAM,
        border: `5px solid ${GOLD}`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        boxShadow: "0 6px 18px rgba(0,0,0,0.35)",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders plain <img> */}
      <img src={src} width={150} height={150} style={{ objectFit: "contain" }} alt="" />
    </div>
  );
}

/** A small map pin, as on the map. */
function Pin({ color }: { color: string }) {
  return (
    <div
      style={{
        width: 22,
        height: 22,
        borderRadius: 11,
        background: color,
        border: `4px solid ${CREAM}`,
        display: "flex",
      }}
    />
  );
}

export default async function OpenGraphImage() {
  // Fixed paths (not a helper taking any path), so the build traces only these four files.
  const [serifBold, sansSemiBold, temro, jubilee] = await Promise.all([
    readFile(path.join(process.cwd(), "src/assets/fonts/NotoSerifEthiopic-Bold.ttf")),
    readFile(path.join(process.cwd(), "src/assets/fonts/NotoSansEthiopic-SemiBold.ttf")),
    readFile(path.join(process.cwd(), "public/images/temro-logo.png")),
    readFile(path.join(process.cwd(), "public/images/jubilee-80-logo.png")),
  ]);

  const [line1, line2] = OG_TITLE;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          background: `radial-gradient(circle at 50% 30%, ${MAROON} 0%, ${MAROON_DARK} 100%)`,
          fontFamily: "Noto Serif Ethiopic",
          color: CREAM,
          position: "relative",
        }}
      >
        {/* Gold frame */}
        <div
          style={{
            position: "absolute",
            top: 18,
            left: 18,
            right: 18,
            bottom: 18,
            border: `2px solid ${GOLD}`,
            borderRadius: 18,
            display: "flex",
          }}
        />

        <div style={{ display: "flex", gap: 64, marginTop: 40 }}>
          <Logo src={dataUri(temro)} />
          <Logo src={dataUri(jubilee)} />
        </div>

        <div style={{ display: "flex", fontSize: 50, fontWeight: 700, marginTop: 26, letterSpacing: 0.5 }}>{line1}</div>
        <div style={{ display: "flex", fontSize: 64, fontWeight: 700, color: GOLD_LIGHT, marginTop: 2 }}>{line2}</div>

        {/* The route with stops, and "የጉዞ ካርታ" on it */}
        <div style={{ display: "flex", alignItems: "center", marginTop: 22 }}>
          <Pin color="#A3A9B1" />
          <div style={{ width: 120, borderTop: `4px dashed ${GOLD}`, display: "flex" }} />
          <div
            style={{
              display: "flex",
              fontFamily: "Noto Sans Ethiopic",
              fontWeight: 600,
              fontSize: 40,
              color: MAROON_DARK,
              background: GOLD_LIGHT,
              padding: "6px 34px 10px",
              borderRadius: 40,
              margin: "0 18px",
            }}
          >
            {OG_SUBTITLE}
          </div>
          <div style={{ width: 120, borderTop: `4px dashed ${GOLD}`, display: "flex" }} />
          <Pin color={GOLD} />
        </div>

        <div
          style={{
            display: "flex",
            fontFamily: "Noto Sans Ethiopic",
            fontWeight: 600,
            fontSize: 28,
            color: "rgba(251,246,234,0.78)",
            marginTop: 30,
          }}
        >
          {OG_PLACE}
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Noto Serif Ethiopic", data: serifBold, weight: 700, style: "normal" },
        { name: "Noto Sans Ethiopic", data: sansSemiBold, weight: 600, style: "normal" },
      ],
    },
  );
}
