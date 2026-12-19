import type { Metadata, Viewport } from "next";
import { Nunito, Pixelify_Sans } from "next/font/google";
import Link from "next/link";
import { SiteNav } from "@/components/SiteNav";
import "./globals.css";

// The plain rounded face for everything that is read. One variable file covers every weight.
const nunito = Nunito({
  subsets: ["latin"],
  variable: "--font-nunito",
  display: "swap",
});

// The pixel face, for a few short titles only.
const pixelify = Pixelify_Sans({
  subsets: ["latin"],
  variable: "--font-pixelify",
  display: "swap",
});

export const metadata: Metadata = {
  // The live address, so the link preview image resolves to a full URL.
  metadataBase: new URL("https://sugar-leak-op.vercel.app"),
  title: {
    default: "Operation Sugar Leak",
    template: "%s | Operation Sugar Leak",
  },
  description:
    "A daily detective game. Search a leaked candy company archive, catch the lie, and name the culprit before the case melts.",
};

// Light only: the page never follows a visitor's dark mode. The browser bar takes the cocoa of the header.
export const viewport: Viewport = {
  colorScheme: "light",
  themeColor: "#351f32",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${nunito.variable} ${pixelify.variable}`}>
      <body>
        <header className="site-header">
          <div className="container">
            <Link href="/" className="site-name">
              {/* A decorative sprite: the name next to it is the link text. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="site-mark" src="/art/magnifier.svg" alt="" width={24} height={24} />
              Operation Sugar Leak
            </Link>
            <SiteNav />
          </div>
        </header>
        {children}
        <footer className="site-footer">
          <div className="container">
            <p>Sugarworks Industries and everyone in its files are made up.</p>
            {/* No prefetch: almost nobody goes to these two pages. */}
            <ul className="site-footer-links">
              <li>
                <Link href="/about" prefetch={false}>
                  About
                </Link>
              </li>
              <li>
                <Link href="/demo" prefetch={false}>
                  Demo screen
                </Link>
              </li>
            </ul>
          </div>
        </footer>
      </body>
    </html>
  );
}
