# Operation Sugar Leak

A daily detective game set inside a leaked candy company archive. There is no map and nothing to walk around. You read the files (emails, chat logs, camera stills, voicemail transcripts, logs and memos), search for the words that open sealed files, fill in what was blacked out, catch two statements that cannot both be true, and name who did it before the clock runs out.

Everyone gets the same cases each day. Three tiers, each with its own countdown: Quick to Melt (5:00), Chewy (10:00) and Hard to Crack (15:00). When the clock hits zero the case melts: the run stops counting for the leaderboard, but you can keep investigating or see the solution.

Built for a candy-themed high school hackathon in December 2026.

Live site: https://sugar-leak-op.vercel.app

## How a case plays

1. Read the briefing and start the clock.
2. Open files. Tap names, times and codenames to collect them in your evidence tray.
3. Search exact words you found to unlock sealed files.
4. Tap a black bar and pick the token that belongs under it.
5. Flag two statements that contradict each other.
6. Once every required contradiction is flagged, file your accusation.
7. Post your time under a nickname and copy your result to share.

Penalties are added to your time: wrong redaction 0:15, wrong contradiction 0:30, wrong accusation 1:00, hint 1:00.

## Stack

- Next.js (App Router) with TypeScript and CSS Modules
- Vercel for hosting. Every push to `main` deploys.
- Supabase (Postgres) for the leaderboard only. Only the server talks to it, with the secret key. Row level security is on with no policies, so the public key cannot read or write anything.
- zod to validate case files
- vitest for tests

The answers never reach the browser. Case files are loaded on the server only, locked files are sent only after they are unlocked, and every guess is checked by the server. Each run is a signed token (HMAC-SHA256), and the server works out the final time itself.

## Run it locally

You need Node 20.9 or newer.

```bash
npm install
```

```bash
cp .env.example .env.local
```

Fill in `.env.local`:

| Variable | What it is |
|---|---|
| `SESSION_SECRET` | Any long random string. Signs run tokens. |
| `SUPABASE_URL` | Your Supabase project URL. Optional. |
| `SUPABASE_SECRET_KEY` | The Supabase secret key (never the publishable key). Optional. |

The game is fully playable with no Supabase settings. The leaderboard just stays closed.

```bash
npm run dev
```

Then open http://localhost:3000.

To set up the leaderboard, create a Supabase project and run `supabase/schema.sql` once in its SQL editor.

Other commands:

| Command | What it does |
|---|---|
| `npm run check-cases` | Checks every case file and explains any problem in plain English |
| `npm test` | Runs the tests |
| `npm run lint` | Lints the code |
| `npm run typecheck` | Type-checks the code |
| `npm run build` | Checks the cases, then builds for production |

`/api/health` reports whether the database and the session secret are set up. It never shows their values. `db.reachable` is true only when a real read of the scores table works. `db.secretKey` is false when `SUPABASE_SECRET_KEY` holds the publishable or anon key, which can never save a score.

## Add a case

Cases are JSON files in `content/cases/`. `CONTENT_GUIDE.md` has the full format, a template for each file type, and the fairness checklist. The short version:

1. Write the case and save it as `content/cases/<case-id>.json`.
2. Import it in `content/cases/index.ts` and add it to the list.
3. Add it to `content/schedule.json` under the date and tier it should run on. Dates with no entry rotate through the cases of each tier.
4. Run `npm run check-cases` and fix what it reports.

Tier names, time limits, penalties and rank badges live in `content/config.json`.

Photos go in `public/evidence/` and sounds in `public/sfx/`. Each folder has a README with the rules and sizes. The list of photos, and what each one must show, is in `CONTENT_GUIDE.md` (section 7), because everything under `public/` can be opened by anyone on the site.

## Project layout

| Path | What is in it |
|---|---|
| `content/` | Cases, schedule and game settings |
| `src/lib/engine/` | The game rules as pure functions: markup, search, redactions, contradictions, accusation, scoring, schedule, validation |
| `src/lib/server/` | Server-only code: case loading, run tokens, leaderboard storage |
| `src/app/api/` | The API routes |
| `src/app/`, `src/components/` | Pages and screens |
| `scripts/check-cases.ts` | The case checker |
| `supabase/schema.sql` | Database setup |

## Credits

- Story and cases: Ron
- Theming, photos and sounds: Nyla
- Build: Chase, with Claude Code

Sound credits (source and license for each file) are listed in `public/sfx/README.md`. The sounds in the repo today are placeholders made by `scripts/make-placeholder-sfx.py` from sine tones and filtered noise, released as CC0.

Sugarworks Industries and everyone in its files are fictional.
