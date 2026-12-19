# TODO: Operation Sugar Leak

Submission is at 3:30 PM ET on Saturday, December 19, 2026. Chase moved it from 5:00 to 4:00 at 12:40 PM and then to 3:30 at 2:15 PM. The last deploy has to be live and checked by 3:15 PM.

Order today (Chase's call): backend first, then git, Vercel and Supabase, then the frontend.

## Milestones

### M0: Setup
- [x] Node 22, git, Next.js 16 scaffold (App Router, TypeScript, CSS Modules, npm)
- [x] `CLAUDE.md`, `.env.example`, `TODO.md`, `supabase/schema.sql`
- [x] `SESSION_SECRET` generated in the build container's `.env.local` (not committed)
- [x] `/api/health`
- [x] Supabase project `sugar-leak` created (East US, free plan) and `supabase/schema.sql` applied. Both tables exist with RLS on and no policies.
- [ ] Chase: switch the GitHub default branch to `main`
- [x] Chase: imported the repo into Vercel
- [x] Chase: added the three env vars in Vercel and redeployed. The Supabase URL is `https://ekcwzebwcaacvqkpgesp.supabase.co`. The secret key comes from the Supabase dashboard (Project Settings, API Keys).
- [x] Live URL loads and `/api/health` shows the database configured and reachable and the session secret set (confirmed by Chase)

### Backend (M1 to M3 server side, done before any UI)
- [x] Case schema (zod), markup parser, secret stripping
- [x] Game engine: search, redaction, contradiction, accusation, hints, reveal, scoring
- [x] Signed run tokens (HMAC-SHA256)
- [x] Daily schedule, tiers, day number
- [x] Routes: today, run/start, case, search, redaction, contradiction, accuse, hint, reveal, score, leaderboard, health
- [x] `npm run check-cases`, wired into `npm run build`
- [x] Starter case 1 and case 2 as drafts
- [x] `CONTENT_GUIDE.md`
- [x] Leaderboard storage (Supabase), nickname cleaning
- [x] Tests (489), plus full playthroughs of both cases through the engine and the route handlers
- [x] Case 1 played end to end over real HTTP on a local production build
- [x] Independent review pass on the backend, fixes applied (19 confirmed findings, see "Decisions made")
- [x] Score submit and leaderboard read checked against the live Supabase project (test row deleted afterward)
- [x] Case 1 played end to end on https://sugar-leak-op.vercel.app

### Frontend foundation
- [x] Shared styles (globals.css), site header and footer
- [x] Browser API client, local storage helpers, game state provider with live countdown
- [x] Screens built in separate working copies and merged

### M1: Archive core UI
- [x] Briefing screen
- [x] Archive: file browser, viewer per file type, search, evidence tray
- [x] Redaction filling by tap
- [x] Comparison mode (side by side on desktop, stacked on mobile)
- [x] Progress tracker, accusation form, solved screen
- [x] Case 1 solvable on the live URL at desktop and 390px

### M2: Timer, tiers, daily cases, scoring UI
- [x] Home screen with today's cases
- [x] Countdown, last 60 seconds warning, melt state
- [x] Copy result

### M3: Leaderboard UI
- [x] Leaderboard page with tier tabs, top 20, own rank
- [x] Nickname form, device id in localStorage
- [ ] Two devices see each other on the live board (the team has not posted a time yet)

### M4: Feel
- [x] Sound (howler) with an on/off switch, `public/sfx/README.md`, placeholder tones
- [x] CCTV frame and tap to zoom
- [x] Glitch tags and watermark stamps
- [x] Drag and drop redactions (dnd-kit), tap still works
- [x] Hints UI
- [x] Case 2 draft

### M5: Demo hardening
- [x] `/demo` page with QR and live leaderboard
- [x] Phone pass, loading and error states, 404, title, favicon, social image
- [x] `README.md`
- [ ] Final playthrough on production in a fresh browser after the redesign deploy

### M6: Stretch
- [x] Evidence pinboard (the notes board)
- [x] Case builder at `/builder` with live checks, play test and Download JSON
- [ ] Saving builder cases to Supabase with a share link. Cut at 2:05 PM for the redesign. The backend is built but parked, not merged.

### Redesign from the team's brief (received 2:00 PM)
The team sent a 36 page redesign brief with approved art. For looks it replaces the "plain white site" design rules in `CLAUDE.md`.
- [x] Candy palette, pixel titles, rounded body font
- [x] Lobby: factory panorama, logo, Play, case folders with Available, In progress or Solved
- [x] Practice with Pip at `/practice`
- [x] "Compare evidence" wording and controls
- [x] Briefing: no draft notice, rules in a dropdown
- [x] Evidence archive naming
- [x] Hints cost 0:30 and each has a picture
- [x] Loading dock illustration in the vault case, uncropped
- [x] Search accepts PB07, PB-07 and pb 07
- [x] Detective titles on the leaderboard, logo as link preview, About page
- [x] All four pieces merged at 2:35 PM: lint, typecheck, 552 tests and the build pass. Both cases replayed in a browser at 1280 and 390 wide.

Not built, listed as future work: Sugar ID accounts, the 10,000 point score and its chart, untimed mode, the highlight and magnify toolbar, the five view notebook, per attempt receipts on the server, builder share links.

## Decisions made (say so if you want any changed)

- Cache Components is turned off in `next.config.ts`. Every API route runs at request time.
- Penalties eat the clock. Remaining time is the limit minus elapsed time minus penalties, so a ranked final time is always at or under the limit. The case melts when that reaches zero.
- Evidence is sealed until a run starts. `/api/case/[id]` without a run token returns only the briefing.
- The run token also carries unlocked file ids, hint count and the right or wrong guess history (for the share row).
- Players see how many files are still locked, but never their titles or types.
- Search ignores capitals, spaces, underscores and hyphens, so `PB07`, `pb 07` and `PB-07` all match. Anything else stays an exact match.
- Redaction answers are checked ignoring case and extra spaces. The first accepted answer in the case file is the text that gets revealed.
- A wrong accusation does not say which answer was wrong.
- Without `SESSION_SECRET` the game still plays (insecure fallback key) but the leaderboard refuses scores.
- `custom_cases` is already in `schema.sql` so the SQL only has to be run once.
- `npm run build` runs `check-cases` first. A broken case file fails the deploy and the last good deploy stays live.
- Test tooling: vitest and tsx (dev only).
- The manual's bigger features are out for today: Sugar ID accounts, the 10,000 point score, proof slots, the notebook timeline, the comparison graph. The brief's time-plus-penalty leaderboard is what ships.

From the backend review:

- Nickname filter: two lists at the top of `src/lib/engine/nickname.ts`. The strongest swear word and a few rude compounds of the short words are caught anywhere in the name, so a rude word glued to another word no longer passes. The other short words still match only as a whole word, now with a plural "s" too, so Scunthorpe, Matsushita, Harshit and Slutsky still pass. It is still a light filter: creative spellings get through.
- A flagged contradiction answers with `required`. `false` means a real but optional pair, so the UI can say so and the progress count stays put. For the tracker, count from `run.progress.contradictions`, not `run.contradictions.length`.
- A run keeps at most 500 guess letters. Later guesses still score, they just add no letter, so the run token can never outgrow its limit.
- `check-cases` is stricter. Markup in a plain field (briefing, titles, names, hints, unlock words, answers) is an error. An unlock word must appear as its own word in text players can reach. A redaction answer must be a token in a file, not the briefing. Every log row needs one cell per column.
- `check-cases` loads the config and the schedule the same guarded way as the cases, so a JSON typo in either prints a plain message.
- `/api/health`: `db.reachable` comes from a real read of the scores table (a missing table or a wrong address now reads false), a malformed `SUPABASE_URL` reads false instead of a 500, and `db.secretKey` is false when the key is the publishable or anon key.
- Database calls give up after 4 seconds and are not retried by the client, so a dead database answers "try again" instead of hanging the board.
- `supabase/schema.sql` now grants the tables to `service_role`, for projects that no longer do it by default. The live project already has the grants. Do not re-run the file for this.
- Everything under `public/` is public, READMEs included. The photo shot list moved to `CONTENT_GUIDE.md` section 7, and `public/evidence/README.md` holds rules only.
- Extra unlock words: `supply`, `lab supply` and `TIN 2` open the supply log, `badge` opens the badge log, `PB07` opens the mint ledger.
- The playthrough test reads its case list from `content/cases/index.ts`, so a new case is tested as soon as it is listed there.

- Decided by Chase at 1:20 PM: the middle tier keeps the name "Chewy", Case 2 keeps the 10:00 limit, and the README credit line "Build: Chase, with Claude Code" stays.

## Open questions

- Ron, Case 1: the brief has Chef Mint giving his alibi at 1:05 PM, but "stayed in the lobby until 3:00 PM" cannot be said at 1:05. The draft keeps a 1:05 PM message and puts the alibi in a 3:05 PM message. Chef Mint is the culprit (the manual's version blames Penny). He ate the tray, signed the ledger out of habit, then tore out the page.
- Ron, Case 2: culprit is Baron Butterscotch with the manual's insurance motive. Invented details: he signed out sour dust tin 2, the dock cart is a kitchen cart carrying ledger boxes, the second voice on VM_882 is never named, Lord Truffle is safe at the audit office. A third locked file (the original audit) opens with AUDIT.
- Ron, Case 2: three contradictions are required now (alibi vs badge swipe, supply denial vs tin 2, formula "in its case" vs the 6:00 PM audit), so the motive has to be proven. Drop the third to optional if it plays too long.

- Ron: Case 1 and Case 2 are drafts built from the brief's outlines with the manual's cast. Culprits are placeholders until Ron confirms.
- Chase: reference sites for the UI (design rules step 1). The three I picked (CourtListener, DocumentCloud, Lichess) block automated browsers, so no reference screenshots exist. Sizing was taken from the published stylesheets of Bootstrap 3, GOV.UK and Wikipedia's Codex tokens instead. Send a URL or screenshots to compare against.
- Design conflict to settle before M4: the design rules ban themes, monospace and retro effects, but the brief's M4 asks for CCTV grain, scanlines and a mono timestamp. Proposal: keep the site plain and confine the CCTV treatment to the photo frame itself.

## Demo day

- The nickname filter is light. If a rude name reaches the board, delete its row in Supabase (Table Editor, `scores`). Someone should have that tab open during the pitch.

## Housekeeping before the day ends

- Remove the five hosts added to the Default cloud environment's allowed list (sugar-leak-op.vercel.app, www.courtlistener.com, lichess.org, lichess1.org, www.documentcloud.org), unless Chase wants to keep the Vercel one.
- The `sugar_leak_op` cloud environment exists but is unused by this session.

## Placeholders still to fill

- The hall camera still for Case 1 (`public/evidence/cctv-hall-01.jpg`) is a stand-in drawn in code by `scripts/make-hall-camera.py` (Chase asked for it at 2:50 PM). Nyla's own picture replaces it by file name. The loading dock picture for Case 2 is delivered.
- Sounds in `public/sfx/`: placeholder tones made by `scripts/make-placeholder-sfx.py` are in. Nyla's replace them by file name.
- All case text is draft (Ron).
