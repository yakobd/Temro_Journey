import type { Metadata, Viewport } from "next";
import { Noto_Sans_Ethiopic, Noto_Serif_Ethiopic } from "next/font/google";
import { TelegramMiniApp } from "@/components/TelegramMiniApp";
import { SHARE_DESCRIPTION, SHARE_TITLE, SITE_DESCRIPTION, SITE_TITLE, THEME_COLOR, siteUrl } from "@/lib/site";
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

// The share image itself is src/app/opengraph-image.tsx; Next.js adds og:image and its size.
export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  openGraph: {
    type: "website",
    locale: "am_ET",
    siteName: SITE_TITLE,
    title: SHARE_TITLE,
    description: SHARE_DESCRIPTION,
    url: "/",
  },
  twitter: { card: "summary_large_image", title: SHARE_TITLE, description: SHARE_DESCRIPTION },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: THEME_COLOR,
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
