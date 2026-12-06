/**
 * A program page's share preview (1200×630), in the style of the site's own
 * (src/app/opengraph-image.tsx): maroon and gold with both logos, plus the program's accent
 * colour, its month theme, title, Ethiopian date and stop number. Fonts as there: static Noto
 * Ethiopic TTFs, since ImageResponse cannot use next/font's files.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { notFound } from "next/navigation";
import { eventDateLong } from "@/lib/event-display";
import { eventPageData } from "@/lib/event-page";
import { gz } from "@/lib/geez";
import { getJourney } from "@/lib/journey-data";
import { programLook } from "@/lib/program-look";
import { OG_PLACE } from "@/lib/site";

export const alt = "የተምሮ ማስተማር ሰንበት ትምህርት ቤት 80ኛ ዓመት በዓል መርሐግብር";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const MAROON = "#5A1A14";
const MAROON_DARK = "#3A0E0A";
const GOLD = "#C8962E";
const GOLD_LIGHT = "#E9C46A";
const CREAM = "#FBF6EA";

const dataUri = (png: Buffer) => `data:image/png;base64,${png.toString("base64")}`;

export async function generateStaticParams() {
  const { events } = await getJourney();
  return events.map((e) => ({ slug: e.slug }));
}

function Logo({ src }: { src: string }) {
  return (
    <div
      style={{
        width: 104,
        height: 104,
        borderRadius: 52,
        background: CREAM,
        border: `4px solid ${GOLD}`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders plain <img> */}
      <img src={src} width={82} height={82} style={{ objectFit: "contain" }} alt="" />
    </div>
  );
}

export default async function EventOpenGraphImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { events, themes } = await getJourney();
  const data = eventPageData(events, themes, slug);
  if (!data) notFound();
  const { event: e, total, ribbon } = data;
  const accent = programLook(e.slug).accent;

  // Fixed paths (not a helper taking any path), so the build traces only these four files.
  const [serifBold, sansSemiBold, temro, jubilee] = await Promise.all([
    readFile(path.join(process.cwd(), "src/assets/fonts/NotoSerifEthiopic-Bold.ttf")),
    readFile(path.join(process.cwd(), "src/assets/fonts/NotoSansEthiopic-SemiBold.ttf")),
    readFile(path.join(process.cwd(), "public/images/temro-logo.png")),
    readFile(path.join(process.cwd(), "public/images/jubilee-80-logo.png")),
  ]);
  const titleSize = [...e.title].length > 30 ? 54 : 66;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: `radial-gradient(circle at 70% 30%, ${MAROON} 0%, ${MAROON_DARK} 100%)`,
          fontFamily: "Noto Serif Ethiopic",
          color: CREAM,
          position: "relative",
        }}
      >
        {/* The program's colour, down the left side */}
        <div style={{ width: 40, height: "100%", background: accent, display: "flex" }} />
        <div
          style={{
            position: "absolute",
            top: 18,
            left: 58,
            right: 18,
            bottom: 18,
            border: `2px solid ${GOLD}`,
            borderRadius: 18,
            display: "flex",
          }}
        />

        <div style={{ display: "flex", flexDirection: "column", flex: 1, padding: "52px 64px 48px 62px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <Logo src={dataUri(temro)} />
            <Logo src={dataUri(jubilee)} />
            <div style={{ display: "flex", flexDirection: "column", marginLeft: 10 }}>
              <div style={{ display: "flex", fontSize: 30, fontWeight: 700 }}>የተምሮ ማስተማር ሰንበት ትምህርት ቤት</div>
              <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: GOLD_LIGHT }}>80ኛ ዓመት በዓል</div>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              marginTop: 34,
              fontFamily: "Noto Sans Ethiopic",
              fontWeight: 600,
              fontSize: 28,
              color: GOLD_LIGHT,
            }}
          >
            {ribbon.title}
          </div>
          <div style={{ display: "flex", fontSize: titleSize, fontWeight: 700, lineHeight: 1.25, marginTop: 6 }}>{e.title}</div>
          <div
            style={{
              display: "flex",
              marginTop: 16,
              fontFamily: "Noto Sans Ethiopic",
              fontWeight: 600,
              fontSize: 32,
              color: "rgba(251,246,234,0.9)",
            }}
          >
            {eventDateLong(e)}
          </div>

          <div style={{ display: "flex", alignItems: "center", marginTop: "auto", gap: 22 }}>
            <div
              style={{
                display: "flex",
                fontFamily: "Noto Sans Ethiopic",
                fontWeight: 600,
                fontSize: 28,
                color: MAROON_DARK,
                background: GOLD_LIGHT,
                padding: "4px 26px 8px",
                borderRadius: 30,
              }}
            >
              {`ማረፊያ ${gz(e.order)} ከ${gz(total)}`}
            </div>
            <div style={{ display: "flex", fontFamily: "Noto Sans Ethiopic", fontWeight: 600, fontSize: 24, color: "rgba(251,246,234,0.75)" }}>
              {OG_PLACE}
            </div>
          </div>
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
