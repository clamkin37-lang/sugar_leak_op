# Operation Sugar Leak

![The Operation Sugar Leak lobby: a pixel art candy factory, the logo, a Play button and today's case folders](docs/screenshots/lobby.jpg)

**Play it: https://sugar-leak-op.vercel.app** (works on a phone, no login)

A daily detective game set inside a leaked candy company archive. There is no map and nothing to walk around. You read the files (emails, chat logs, camera stills, voicemail transcripts, logs and memos), search for the words that open sealed files, fill in what was blacked out, catch two statements that cannot both be true, and name who did it before the clock runs out.

Everyone gets the same cases each day. Three tiers, each with its own countdown: Quick to Melt (5:00), Chewy (10:00) and Hard to Crack (15:00). When the clock hits zero the case melts: the run stops counting for the leaderboard, but you can keep investigating or see the solution.

Built in one day, December 19, 2026, by a three person team for a candy-themed high school hackathon.

## Team

- Ron: story, world, cast and the presentation
- Nyla: theme, palette, art and sounds
- Chase: build, accounts and decisions, working with Claude Code (an AI coding assistant)

## Screenshots

| | |
|---|---|
| ![A camera still in the Quick to Melt case, with the evidence archive beside it](docs/screenshots/hall-camera.jpg) | ![Compare evidence: one statement picked, a second record open beside it](docs/screenshots/compare-evidence.jpg) |
| ![A recovered ledger with one name blacked out, and the saved clues that can fill it](docs/screenshots/black-bar.jpg) | ![The loading dock camera still in the Chewy case](docs/screenshots/dock-camera.jpg) |

New players can start with Practice with Pip, a five step case with no timer:

![Practice with Pip, step one of five](docs/screenshots/practice-with-pip.jpg)

## Where the code is

The whole game is in this repo: about 190 files, mostly TypeScript, with 552 automated tests.

| What | Where |
|---|---|
| The game rules as pure functions: clue markup, search, black bars, comparisons, the report, scoring, the daily schedule | [`src/lib/engine/`](src/lib/engine) |
| The API routes. Every guess is checked here, on the server | [`src/app/api/`](src/app/api) |
| Signed run tokens, case loading and leaderboard storage | [`src/lib/server/`](src/lib/server) |
| Screens and components | [`src/components/`](src/components) and [`src/app/`](src/app) |
| The two cases, the schedule and the game settings | [`content/`](content) |
| The case checker that stops an unfair case from shipping | [`scripts/check-cases.ts`](scripts/check-cases.ts) |
| Tests | next to the code as `*.test.ts`, plus full playthroughs in [`test/`](test) |
| Database setup | [`supabase/schema.sql`](supabase/schema.sql) |
| The build brief the team wrote for the AI assistant, and the task list from the day | [`CLAUDE.md`](CLAUDE.md), [`TODO.md`](TODO.md) |

## How a case plays

1. Read the briefing and start the timed case.
2. Open records. Tap an underlined name, time or codename to save it as a clue.
3. Search a saved clue to unseal locked records. `PB07`, `PB-07` and `pb 07` all count as the same word.
4. Reveal a black bar with a saved clue. Drag the clue onto the bar, or tap the bar and pick one.
5. Compare two statements that disagree and confirm the contradiction.
6. Once every required contradiction is found, file your report.
7. Post your time under a nickname and copy your result to share.

Time costs come off the clock: wrong redaction 0:15, wrong pair 0:30, wrong accusation 1:00, each new hint 0:30. Rereading a hint is free.

New players can start with Practice with Pip at `/practice`: a five step mystery with no timer and no penalties.

## What is in the demo

- Two daily cases: The Missing Mint Ledger (Quick to Melt, 5:00) and The Sugarworks Vault Cover-Up (Chewy, 10:00). Hard to Crack shows as coming soon.
- Search, sealed records, redactions, comparisons, three hints with pictures, the final report
- A countdown with time costs, and a melt state when it reaches zero
- A daily leaderboard per tier with nicknames, and a copyable result
- Practice with Pip
- A notes board for pinning clues and drawing lines between them. It is a scratchpad and does not affect solving.
- Sound effects with an on/off switch
- A case builder at `/builder` that checks a case as you write it and downloads it as JSON
- A projector page at `/demo` with a QR code and a live leaderboard

## Not built yet

These are in the team's plans and are not in the demo: Sugar ID accounts, a 10,000 point score with a score chart, untimed play, a highlighter and magnifier for selected text, a notebook with separate views, and share links for cases made in the builder. Both cases were written during the hackathon from the team's outlines and are still marked as drafts in their files. Only two cases exist so far, so the daily schedule rotates through them.

## Stack

- Next.js (App Router) with TypeScript and CSS Modules
- Vercel for hosting. Every push to `main` deploys.
- Supabase (Postgres) for the leaderboard only. Only the server talks to it, with the secret key. Row level security is on with no policies, so the public key cannot read or write anything.
- zod to validate case files
- howler for sound, dnd-kit for drag and drop, React Flow for the notes board, qrcode for the demo page
- vitest for tests, Playwright for browser playthroughs during the build

The answers never reach the browser. Case files are loaded on the server only, locked files are sent only after they are unlocked, and every guess is checked by the server. Each run is a signed token (HMAC-SHA256), and the server works out the final time itself.

## Run it in a Codespace

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/clamkin37-lang/sugar_leak_op)

On GitHub, press the green Code button, choose the Codespaces tab, and create a codespace on `main`. It installs everything, builds the game and opens it in a preview after a couple of minutes. No keys are needed. Without database settings the game is fully playable and the leaderboard stays closed.

To edit with live reload, stop the running server in the terminal (Ctrl+C) and run `npm run dev`.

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

Tier names, time limits, time costs and leaderboard titles live in `content/config.json`.

Photos go in `public/evidence/` and sounds in `public/sfx/`. Each folder has a README with the rules and sizes. The list of photos, and what each one must show, is in `CONTENT_GUIDE.md` (section 7), because everything under `public/` can be opened by anyone on the site.

## Credits

Who did what is under Team at the top.

The logo, the factory panorama, the loading dock picture, Pip and the pixel icons were supplied by the team. The hall camera picture for Case 1 was drawn in code by `scripts/make-hall-camera.py` during the build, as a stand-in until the team sends its own.

Sound credits (source and license for each file) are listed in `public/sfx/README.md`. The sounds in the repo today are placeholders made by `scripts/make-placeholder-sfx.py` from sine tones and filtered noise, released as CC0.

Sugarworks Industries and everyone in its files are fictional.
