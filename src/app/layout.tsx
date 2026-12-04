import type { Metadata, Viewport } from "next";
import { Noto_Sans_Ethiopic, Noto_Serif_Ethiopic } from "next/font/google";
import { TelegramMiniApp } from "@/components/TelegramMiniApp";
import "./globals.css";

// Variable fonts: one file each covers every weight the design uses (400–800).
const notoSans = Noto_Sans_Ethiopic({
  variable: "--font-noto-sans-ethiopic",
  subsets: ["ethiopic", "latin"],
  display: "swap",
});

const notoSerif = Noto_Serif_Ethiopic({
  variable: "--font-noto-serif-ethiopic",
  subsets: ["ethiopic", "latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "ተምሮ 80 ጉዞ ካርታ",
  description:
    "የተምሮ ማስተማር ሰንበት ትምህርት ቤት የ80ኛ ዓመት በዓል መርሐግብሮች ጉዞ ካርታ፤ ምስካየ ኅዙናን መድኃኔዓለም ገዳም።",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#5A1A14",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: browser extensions add attributes to <html>.
    <html lang="am" className={`${notoSans.variable} ${notoSerif.variable}`} suppressHydrationWarning>
      <body>
        {children}
        <TelegramMiniApp />
      </body>
    </html>
  );
}
