import Link from "next/link";
import { NextReset } from "@/components/NextReset";
import { clock } from "@/lib/client/files";
import styles from "./page.module.css";
import { dateInWords, getToday } from "./today-data";

// The cases change with the date, so this page is built on every request.
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const today = await getToday();

  return (
    <main className="container page">
      <div className={styles.column}>
        <h1>Today&apos;s cases</h1>
        <p>
          <time dateTime={today.date}>{dateInWords(today.date)}</time>.
          {today.dayNumber >= 1 ? ` Day ${today.dayNumber}.` : null}
        </p>

        <div className={`table-wrap ${styles.wrap}`}>
          <table className={`table ${styles.cases}`}>
            <caption className="visually-hidden">Today&apos;s case on each tier</caption>
            <thead>
              <tr>
                <th scope="col">Tier</th>
                <th scope="col">Case</th>
                <th scope="col" className={`num ${styles.limitCol}`}>
                  Time limit
                </th>
                <th scope="col">
                  <span className="visually-hidden">Briefing</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {today.tiers.map((tier) => (
                <tr key={tier.id}>
                  <th scope="row">
                    {tier.label}
                    {/* On a narrow phone the limit sits under the tier name and its own column is left out. */}
                    <span className={styles.limit}>{clock(tier.limitSec)} limit</span>
                  </th>
                  <td>
                    {tier.case ? (
                      <>
                        {tier.case.title}
                        {tier.case.draft ? <span className="muted"> (draft)</span> : null}
                      </>
                    ) : (
                      <span className="muted">No case yet</span>
                    )}
                  </td>
                  <td className={`num ${styles.limitCol}`}>{clock(tier.limitSec)}</td>
                  <td className={styles.action}>
                    {tier.case ? (
                      <Link href={`/play/${tier.id}`} className={styles.open}>
                        Open briefing<span className="visually-hidden"> for {tier.label}</span>
                      </Link>
                    ) : (
                      "Coming soon"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <NextReset resetAt={today.nextResetAt} />

        <h2>What this is</h2>
        <p>
          Sugarworks Industries is a candy company, and its internal files have leaked. Each case is a small archive of
          emails, chat logs, camera stills, voicemails and logs. Find the lie, fill in what was blacked out, and name
          who did it before the clock runs out. Everyone gets the same cases each day.
        </p>
        <p>
          Read{" "}
          <Link href="/how-to-play" prefetch={false}>
            how to play
          </Link>{" "}
          for the rules, or see today&apos;s times on the{" "}
          <Link href="/leaderboard">leaderboard</Link>.
        </p>
      </div>
    </main>
  );
}
