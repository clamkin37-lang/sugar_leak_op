import type { Metadata } from "next";
import { LeaderboardView } from "@/components/LeaderboardView";
import { dateInWords, getToday } from "../today-data";
import styles from "./page.module.css";

// The board belongs to today's date, so this page is built on every request.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Leaderboard",
  description: "Today's fastest times on each tier of Operation Sugar Leak.",
};

type LeaderboardPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function LeaderboardPage({ searchParams }: LeaderboardPageProps) {
  const [query, today] = await Promise.all([searchParams, getToday()]);
  // ?tier=chewy opens that tab. Anything the view does not recognize falls back to the first tier with a case.
  const tier = typeof query.tier === "string" ? query.tier : undefined;

  return (
    <main className="container page">
      <div className={styles.column}>
        <h1>Leaderboard</h1>
        <p>
          <time dateTime={today.date}>{dateInWords(today.date)}</time>.
          {today.dayNumber >= 1 ? ` Day ${today.dayNumber}.` : null}
        </p>
        <LeaderboardView
          initialTier={tier}
          date={today.date}
          tiers={today.tiers.map((entry) => ({ id: entry.id, label: entry.label, hasCase: entry.case !== null }))}
        />
      </div>
    </main>
  );
}
