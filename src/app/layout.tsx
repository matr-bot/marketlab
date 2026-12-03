import type { Metadata } from "next";
import localFont from "next/font/local";
import { cssVariables } from "@/components/terminal/tokens";
import "./globals.css";

// One face per job (D-094). The font files live in src/app/fonts (OFL-1.1, Latin subset), so no build
// and no visitor ever fetches a font from Google (D-105). Only these weights exist, all upright:
// fonts.test.ts fails on any stylesheet that asks for another, so the browser never fakes a weight.
// Each constant's name becomes its font-family name (IBM_Plex_Sans, …).
// tokens.ts FONTS turns these into --font-display / --font-sans / --font-mono. Newsreader is not
// preloaded: only the landing page's headlines use it.
const IBM_Plex_Sans = localFont({
  variable: "--font-plex-sans",
  src: [
    { path: "./fonts/ibm-plex-sans-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-sans-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-sans-latin-600-normal.woff2", weight: "600", style: "normal" },
  ],
});
const IBM_Plex_Mono = localFont({
  variable: "--font-plex-mono",
  src: [
    { path: "./fonts/ibm-plex-mono-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-mono-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-mono-latin-600-normal.woff2", weight: "600", style: "normal" },
  ],
});
const Newsreader = localFont({
  variable: "--font-newsreader",
  src: [
    { path: "./fonts/newsreader-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/newsreader-latin-600-normal.woff2", weight: "600", style: "normal" },
  ],
  preload: false,
});

export const metadata: Metadata = {
  title: "MarketLab",
  description:
    "An AI-native market laboratory: simulated traders, a real limit order book, and glass-box strategies.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${IBM_Plex_Sans.variable} ${IBM_Plex_Mono.variable} ${Newsreader.variable}`} style={cssVariables()}>
      {/* Browser extensions (Grammarly) add attributes to <body> before React hydrates; that is not a bug of ours (D-089). */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
