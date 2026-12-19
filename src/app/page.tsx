import Link from "next/link";
import { NextReset } from "@/components/NextReset";
import { CaseFolder } from "@/components/lobby/CaseFolder";
import { clock } from "@/lib/client/files";
import styles from "./page.module.css";
import { dateInWords, getToday } from "./today-data";

// The cases change with the date, so this page is built on every request.
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const today = await getToday();

  return (
    <main className="container page">
      {/* The factory, from edge to edge of the sheet. Plain img tags: pixel art must not be resampled. */}
      <div className={styles.scene}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className={styles.panorama}
          src="/art/sugarworks-day.png"
          alt="A candy factory under a blue sky, with lollipop trees and a striped bridge over a pink river."
          width={768}
          height={216}
        />
      </div>

      <div className={styles.lobby}>
        <h1 className={styles.sign}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className={styles.logo}
            src="/art/sugar-leak-logo.png"
            alt="Operation Sugar Leak"
            width={1200}
            height={800}
          />
        </h1>

        <div className={styles.menu}>
          <p className={styles.tagline}>Every sweet has a secret.</p>

          <dl className={styles.status}>
            <div>
              <dt>Today</dt>
              {today.dayNumber >= 1 ? (
                <dd className={styles.big}>Case {String(today.dayNumber).padStart(3, "0")}</dd>
              ) : null}
              <dd>
                <time dateTime={today.date}>{dateInWords(today.date)}</time>
              </dd>
            </div>
            <div>
              <dt>Next release</dt>
              <dd className={styles.big}>
                <NextReset resetAt={today.nextResetAt} />
              </dd>
              <dd>Midnight Eastern</dd>
            </div>
          </dl>

          <a href="#cases" className={`btn btn-primary ${styles.play}`}>
            Play
          </a>
          <div className={styles.more}>
            {/* No prefetch: the practice page and the builder are rarely the next stop. */}
            <Link href="/practice" prefetch={false} className="btn">
              How to play
            </Link>
            <Link href="/leaderboard" className="btn">
              Leaderboard
            </Link>
            <Link href="/builder" prefetch={false} className="btn">
              Case builder
            </Link>
          </div>
        </div>
      </div>

      <section id="cases" className={styles.cases} aria-labelledby="cases-heading">
        <h2 id="cases-heading">Today&apos;s cases</h2>
        <ul className={styles.folders}>
          {today.tiers.map((tier) => (
            <CaseFolder
              key={tier.id}
              date={today.date}
              tierId={tier.id}
              tierLabel={tier.label}
              limit={clock(tier.limitSec)}
              title={tier.case ? tier.case.title : null}
            />
          ))}
        </ul>
      </section>

      <h2>What this is</h2>
      <p className={styles.about}>
        Sugarworks Industries is a candy company, and its internal files have leaked. Each case is a small archive of
        emails, chat logs, camera stills, voicemails and logs. Find the lie, fill in what was blacked out, and name
        who did it before the clock runs out. Everyone gets the same cases each day.
      </p>
    </main>
  );
}
