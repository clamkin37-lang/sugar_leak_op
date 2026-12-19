# TODO: Operation Sugar Leak

Due Saturday, December 19, 2026, about 5:00 PM ET. Time gates: skip the rest of M4 at 3:30 PM, start M5 by 3:45 PM.

Order today (Chase's call): backend first, then git, Vercel and Supabase, then the frontend.

## Milestones

### M0: Setup
- [x] Node 22, git, Next.js 16 scaffold (App Router, TypeScript, CSS Modules, npm)
- [x] `CLAUDE.md`, `.env.example`, `TODO.md`, `supabase/schema.sql`
- [x] `SESSION_SECRET` generated in the build container's `.env.local` (not committed)
- [x] `/api/health`
- [ ] Chase: import the repo into Vercel
- [ ] Chase: create the Supabase project and run `supabase/schema.sql`
- [ ] Chase: add the three env vars in Vercel (Production and Preview), redeploy
- [ ] Live URL loads and `/api/health` shows `db.configured: true` and `db.reachable: true`

### Backend (M1 to M3 server side, done before any UI)
- [ ] Case schema (zod), markup parser, secret stripping
- [ ] Game engine: search, redaction, contradiction, accusation, hints, reveal, scoring
- [ ] Signed run tokens (HMAC-SHA256)
- [ ] Daily schedule, tiers, day number
- [ ] Routes: today, run/start, case, search, redaction, contradiction, accuse, hint, reveal, score, leaderboard, health
- [ ] `npm run check-cases`, wired into `npm run build`
- [ ] Starter case 1 and case 2 as drafts
- [ ] `CONTENT_GUIDE.md`
- [ ] Leaderboard storage (Supabase), nickname cleaning
- [ ] Tests, plus a full playthrough test through the route handlers

### M1: Archive core UI
- [ ] Briefing screen
- [ ] Archive: file browser, viewer per file type, search, evidence tray
- [ ] Redaction filling by tap
- [ ] Contradiction mode (side by side on desktop, stacked on mobile)
- [ ] Progress tracker, accusation form, solved screen
- [ ] Case 1 solvable on the live URL at desktop and 390px

### M2: Timer, tiers, daily cases, scoring UI
- [ ] Home screen with date and three tier cards
- [ ] Countdown, last 60 seconds warning, melt state
- [ ] Copy result

### M3: Leaderboard UI
- [ ] Leaderboard page with tier tabs, top 20, own rank
- [ ] Nickname form, device id in localStorage
- [ ] Two devices see each other on the live board

### M4: Feel (in order, stop at 3:30 PM)
- [ ] Sound (howler), `public/sfx/README.md`
- [ ] CCTV look and lightbox
- [ ] Glitch tags and watermark stamps
- [ ] Drag and drop redactions (dnd-kit)
- [ ] Hints UI
- [ ] Case 2 polish

### M5: Demo hardening (start by 3:45 PM)
- [ ] `/demo` page with QR and live leaderboard
- [ ] Mobile pass, loading and error states, 404, title, favicon, social image
- [ ] `README.md`
- [ ] Final playthrough on production in a fresh browser

### M6: Stretch
- [ ] Evidence pinboard
- [ ] Case builder

## Decisions made (say so if you want any changed)

- Cache Components is turned off in `next.config.ts`. Every API route runs at request time.
- Penalties eat the clock. Remaining time is the limit minus elapsed time minus penalties, so a ranked final time is always at or under the limit. The case melts when that reaches zero.
- Evidence is sealed until a run starts. `/api/case/[id]` without a run token returns only the briefing.
- The run token also carries unlocked file ids, hint count and the right or wrong guess history (for the share row).
- Players see how many files are still locked, but never their titles or types.
- Search treats spaces, underscores and hyphens the same, so `PB 07` finds `PB-07`.
- Redaction answers are checked ignoring case and extra spaces. The first accepted answer in the case file is the text that gets revealed.
- A wrong accusation does not say which answer was wrong.
- Without `SESSION_SECRET` the game still plays (insecure fallback key) but the leaderboard refuses scores.
- `custom_cases` is already in `schema.sql` so the SQL only has to be run once.
- `npm run build` runs `check-cases` first. A broken case file fails the deploy and the last good deploy stays live.
- Test tooling: vitest and tsx (dev only).
- The manual's bigger features are out for today: Sugar ID accounts, the 10,000 point score, proof slots, the notebook timeline, the comparison graph. The brief's time-plus-penalty leaderboard is what ships.

## Open questions

- Ron: Case 1 and Case 2 are drafts built from the brief's outlines with the manual's cast. Culprits are placeholders until Ron confirms.
- Chase: middle tier name is still "Chewy". Keep it?
- Chase: does Case 2 need its own time limit, or is 10:00 fine?
- Chase: 2 to 3 reference sites for the UI (design rules step 1). If none, I pick them.
- Design conflict to settle before M4: the design rules ban themes, monospace and retro effects, but the brief's M4 asks for CCTV grain, scanlines and a mono timestamp. Proposal: keep the site plain and confine the CCTV treatment to the photo frame itself.

## Placeholders still to fill

- CCTV stills in `public/evidence/` (Nyla). Labeled placeholders until then.
- Sounds in `public/sfx/` (Nyla).
- All case text is draft (Ron).
