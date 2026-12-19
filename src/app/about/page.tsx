import type { Metadata } from "next";
import Link from "next/link";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "About",
  description: "Who made Operation Sugar Leak and what it is built with.",
};

export default function AboutPage() {
  return (
    <main className="container page">
      <h1>About</h1>
      <p className={styles.intro}>
        Operation Sugar Leak is a daily detective game. Each case is a small archive leaked from a candy company:
        read the files, catch the lie and name who did it before the case melts.
      </p>

      <h2>Credits</h2>
      <dl className="facts">
        <dt>Made by</dt>
        <dd>Chase, Ron and Nyla, for a candy-themed hackathon.</dd>
        <dt>Built with</dt>
        <dd>Next.js, Vercel and Supabase.</dd>
        <dt>Art</dt>
        <dd>By the team.</dd>
        <dt>Sounds</dt>
        <dd>Placeholders made for this project.</dd>
      </dl>

      <p>Sugarworks Industries and everyone in its files are made up.</p>
      <p>
        <Link href="/" className="btn">
          Back to today&apos;s cases
        </Link>
      </p>
    </main>
  );
}
