import localFont from "next/font/local";

export const berkeleyMono = localFont({
  adjustFontFallback: false,
  display: "swap",
  fallback: ["ui-monospace", "monospace"],
  src: [
    {
      path: "./fonts/BerkeleyMono-Regular.woff2",
      style: "normal",
      weight: "400",
    },
    { path: "./fonts/BerkeleyMono-Bold.woff2", style: "normal", weight: "700" },
  ],
  variable: "--font-berkeley-mono",
});
