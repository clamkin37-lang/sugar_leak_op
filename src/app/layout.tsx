import type { Metadata } from "next";
import { Source_Sans_3 } from "next/font/google";
import Link from "next/link";
import { SiteNav } from "@/components/SiteNav";
import "./globals.css";

const sourceSans = Source_Sans_3({
  subsets: ["latin"],
  variable: "--font-source-sans",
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

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={sourceSans.variable}>
      <body>
        <header className="site-header">
          <div className="container">
            <Link href="/" className="site-name">
              Operation Sugar Leak
            </Link>
            <SiteNav />
          </div>
        </header>
        {children}
        <footer className="site-footer">
          <div className="container">
            <p>Operation Sugar Leak is a candy-themed hackathon project by Chase, Ron and Nyla.</p>
            <p>
              Sugarworks Industries and everyone in its files are made up. One new set of cases opens each day at
              midnight Eastern.
            </p>
            {/* The projector page for the pitch. No prefetch: almost nobody goes there. */}
            <p>
              <Link href="/demo" prefetch={false}>
                Demo screen
              </Link>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
