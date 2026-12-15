import type { NextConfig } from "next";

/**
 * Who may show the app in a frame. Telegram's own apps open the Mini App in a
 * webview (no frame), but Telegram Web (web.telegram.org/k and /a) puts it in
 * an iframe, so X-Frame-Options: DENY would break it there.
 */
const FRAME_ANCESTORS = "'self' https://web.telegram.org https://*.telegram.org";

/**
 * A CSP that only sets what cannot break the app. Next.js hydrates with
 * inline scripts, and the page is prerendered (no per-request nonce), so a
 * script-src policy would need 'unsafe-inline' and add little; the Telegram
 * Mini App script also loads from telegram.org.
 */
const CONTENT_SECURITY_POLICY = [
  `frame-ancestors ${FRAME_ANCESTORS}`,
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
].join("; ");

const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The map needs none of these ("you are here" comes from the date, not GPS).
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  // Browsers ignore HSTS over plain http, so this is harmless in local `next start`.
  // No includeSubDomains: the final domain may share a parent with other sites.
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // The proxy (src/proxy.ts) sees the request at the server's own address. Without this,
  // Next.js gives it "localhost" while PM2 starts it on 127.0.0.1 (deploy/ecosystem.config.cjs):
  // its rewrite to the not-found page then looks external, is fetched over https (Nginx's
  // X-Forwarded-Proto) and fails with a 500 instead of the Amharic 404.
  skipProxyUrlNormalize: true,
  // No "X-Powered-By: Next.js".
  poweredByHeader: false,
  // Nginx compresses (deploy/nginx/temro80.conf), so Node does not spend CPU on it.
  compress: false,
  // The default, stated so nobody turns it on: with it, .map files are served next to the JS.
  productionBrowserSourceMaps: false,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
};

export default nextConfig;
