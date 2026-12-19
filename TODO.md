# TODO: Operation Sugar Leak

Submission is at 4:00 PM ET on Saturday, December 19, 2026 (Chase moved it up from 5:00 at 12:40 PM). Time gates, shifted an hour: skip the rest of M4 at 2:30 PM, start M5 by 2:45 PM, feature freeze at 3:30 PM, last deploy by 3:40 PM.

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
- [x] Tests (428), plus full playthroughs of both cases through the engine and the route handlers
- [x] Case 1 played end to end over real HTTP on a local production build
- [ ] Independent review pass on the backend, fixes applied
- [x] Score submit and leaderboard read checked against the live Supabase project (test row deleted afterward)
- [x] Case 1 played end to end on https://sugar-leak-op.vercel.app

### Frontend foundation
- [x] Shared styles (globals.css), site header and footer, Source Sans 3
- [x] Browser API client, local storage helpers, game state provider with live countdown
- [ ] Screens being built in a separate working copy (branch `ui-build`), then merged here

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

- Ron, Case 1: the brief has Chef Mint giving his alibi at 1:05 PM, but "stayed in the lobby until 3:00 PM" cannot be said at 1:05. The draft keeps a 1:05 PM message and puts the alibi in a 3:05 PM message. Chef Mint is the culprit (the manual's version blames Penny). He ate the tray, signed the ledger out of habit, then tore out the page.
- Ron, Case 2: culprit is Baron Butterscotch with the manual's insurance motive. Invented details: he signed out sour dust tin 2, the dock cart is a kitchen cart carrying ledger boxes, the second voice on VM_882 is never named, Lord Truffle is safe at the audit office. A third locked file (the original audit) opens with AUDIT.
- Ron, Case 2: three contradictions are required now (alibi vs badge swipe, supply denial vs tin 2, formula "in its case" vs the 6:00 PM audit), so the motive has to be proven. Drop the third to optional if it plays too long.

- Ron: Case 1 and Case 2 are drafts built from the brief's outlines with the manual's cast. Culprits are placeholders until Ron confirms.
- Chase: middle tier name is still "Chewy". Keep it?
- Chase: does Case 2 need its own time limit, or is 10:00 fine?
- Chase: reference sites for the UI (design rules step 1). The three I picked (CourtListener, DocumentCloud, Lichess) block automated browsers, so no reference screenshots exist. Sizing was taken from the published stylesheets of Bootstrap 3, GOV.UK and Wikipedia's Codex tokens instead. Send a URL or screenshots to compare against.
- Design conflict to settle before M4: the design rules ban themes, monospace and retro effects, but the brief's M4 asks for CCTV grain, scanlines and a mono timestamp. Proposal: keep the site plain and confine the CCTV treatment to the photo frame itself.

## Housekeeping before the day ends

- Remove the five hosts added to the Default cloud environment's allowed list (sugar-leak-op.vercel.app, www.courtlistener.com, lichess.org, lichess1.org, www.documentcloud.org), unless Chase wants to keep the Vercel one.
- The `sugar_leak_op` cloud environment exists but is unused by this session.

## Placeholders still to fill

- CCTV stills in `public/evidence/` (Nyla). Labeled placeholders until then.
- Sounds in `public/sfx/` (Nyla).
- All case text is draft (Ron).
