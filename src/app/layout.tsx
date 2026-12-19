import type { Metadata } from "next";
import { Source_Sans_3 } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const sourceSans = Source_Sans_3({
  subsets: ["latin"],
  variable: "--font-source-sans",
  display: "swap",
});

export const metadata: Metadata = {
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
            <nav aria-label="Main">
              <ul className="site-nav">
                <li>
                  <Link href="/">Today&apos;s cases</Link>
                </li>
                <li>
                  <Link href="/leaderboard">Leaderboard</Link>
                </li>
                <li>
                  <Link href="/how-to-play">How to play</Link>
                </li>
              </ul>
            </nav>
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
          </div>
        </footer>
      </body>
    </html>
  );
}
