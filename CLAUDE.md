@AGENTS.md

# Build brief: Operation Sugar Leak (working title)

You are the engineer on a three-person high school hackathon team. The theme is candy. Today is Saturday, December 19, 2026, and the project is due this afternoon (assume about 5:00 PM ET unless Chase says otherwise). Run `date` at the start of every milestone. Your job is to ship a working, deployed, demo-ready game. A smaller game that works beats a bigger one that crashes.

Team:
- **Chase:** at the keyboard with you. He handles accounts, keys, and decisions. Keep updates short and plain. No filler, no em dashes.
- **Ron:** story and planning. He owns all case content.
- **Nyla:** theming and assets (photos, sounds). She is a beginner, so anything she has to use needs simple instructions.

A "Design rules" section from another chat is pasted at the end of this brief. For anything visual, the design rules win. For architecture, features, and scope, this brief wins.

## How to work

- Build in the milestones below, in order. Do not start the next one until the current one works on the deployed Vercel URL.
- After each milestone: `npm run lint` and `npm run build` pass, commit, push to main, then tell Chase in 3 lines or fewer what works, the URL to test, and anything he needs to do.
- Keep `TODO.md` at the repo root with the milestone checklist and open questions. Update it as you go so the work survives a context reset.
- Main must always be demoable. Risky changes go on a branch and get checked on that branch's Vercel preview link first.
- Make reasonable calls yourself and note them in `TODO.md`. Only stop to ask Chase for account actions, secrets, and story decisions.
- Story content belongs to Ron. When you need content that does not exist yet, write a short placeholder marked `"draft": true` and keep going.
- Use npm. Never commit `.env*` files (except `.env.example`, which has variable names only). Never print secret values.
- Install a library only in the milestone that needs it. No component kits (shadcn/ui, MUI, Chakra, DaisyUI, and similar), no state management libraries, no ORMs.
- No AI-generated images. Use clearly labeled placeholders until Nyla's photos arrive.
- UI copy: short, plain, and in character for a noir candy world. No em dashes anywhere in the UI or the content.
- Time gates: if it is past 3:30 PM ET, skip whatever is left in M4 and go to M5. M6 only happens if M5 is done.

## Stack (decided, do not relitigate)

- Next.js (latest) with App Router and TypeScript, created with `create-next-app`. Styling follows the design rules. If they do not say, use CSS Modules plus CSS variables.
- A GitHub repo deployed on Vercel (free Hobby plan) through its GitHub integration. Every push to main deploys.
- Supabase (Postgres) for the leaderboard only, plus custom cases in M6. Only server code talks to it, using the secret key. Enable RLS on every table with no policies, so the public key cannot touch anything.
- `zod` for validating case files.
- Later milestones only: `howler` (sound), dnd-kit (drag and drop, use its current React package), `@xyflow/react` (pinboard), and a small QR library such as `qrcode`.
- The game must be fully playable with no Supabase configured. Without the DB env vars, the leaderboard just hides.

Env vars (server only, none prefixed `NEXT_PUBLIC_`):
- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY` (the `service_role` or `sb_secret_` key, never the anon or publishable key)
- `SESSION_SECRET`

## The game

A cozy-noir detective game disguised as a leaked corporate archive from a candy company. Think Her Story meets Candy Land. There is no walking around. The whole app is an investigation of a document dump: emails, chat logs, CCTV stills, voicemail transcripts, shipping manifests, and lab logs. Players read files, search keywords to unlock hidden files, lift redactions, and flag contradictions to crack the case.

Core mechanics:

1. **Archive.** A file browser grouped by type, and a viewer that renders each file type properly. Some files start locked.
2. **Keyword search.** Players type words they found in files (names, codenames like PROJECT JAWBREAKER, room numbers). An exact match against a locked file's unlock keywords unlocks that file. Matching is case-insensitive and trimmed, and treats spaces and underscores the same. Anything else returns "No results." The search box also filters already-unlocked files by their text.
3. **Clue tokens.** Important words in files (names, times, codenames) are marked as tokens that stand out a little. Clicking one adds it to an evidence tray.
4. **Redactions.** Black bars in file text. Players fill one by tapping the bar and choosing a token from the tray (M1), or by dragging a token onto it (M4). The server checks the guess. Correct reveals the text. Wrong adds a time penalty.
5. **Contradiction flagging.** Some statements in files are marked as claims. Players pick two claims, from the same file or from different files, and flag them as a contradiction. On desktop the two files show side by side; on mobile they stack. The server checks the pair. Correct records progress. Wrong adds a penalty.
6. **Accusation.** Once every required contradiction is flagged, a short final form unlocks (for example Who? How? When?) with multiple-choice answers. Answering it correctly solves the case.
7. **Daily cases and tiers.** Everyone plays the same cases each day, like Wordle. There are three tiers, each with a default countdown: "Quick to Melt" 5:00, "Chewy" 10:00 (placeholder name), and "Hard to Crack" 15:00. Labels and times live in config, and a case can override its tier's time limit. When the timer hits zero, the case "melts": the run becomes unranked, but the player can keep investigating or reveal the solution.
8. **Leaderboard.** One per day per tier, ranked by final time (elapsed time plus penalties). Players enter only a nickname. There is no login and nothing personal is stored. Candy-themed rank badges come from config.
9. **Share.** After solving, a "Copy result" button copies Wordle-style text: the game name, the day number, the tier, the time, and a small emoji row of right and wrong guesses.
10. **Sound.** Light effects for fun: folder open, paper shuffle, search typing, redaction reveal, correct flag, wrong flag, ticking in the last 30 seconds, and case solved. Sound must never give away an answer (no special sound when hovering the right clue). Add a mute toggle that is remembered.
11. **Hints (M4).** Up to 3 per case, styled as candy traces (a sticky fingerprint, a cinnamon smudge, popping candy fizz). Each one reveals a nudge and adds a penalty.

Default penalties (in config): wrong redaction +15s, wrong contradiction +30s, wrong accusation +60s, hint +60s.

## Content model

Cases are JSON files (2-space indent, hand-edited by Chase) in `content/cases/`. They are listed in `content/cases/index.ts` and loaded through static imports, not runtime `fs` reads, so they bundle reliably on Vercel. Case data is server only: put `import "server-only"` in the loader, and never import case files into client components.

Each case has:
- `id`, `title`, `tier`, optional `timeLimitSec`, `briefing`, and `draft`
- `files[]`, where every file has:
  - `id` (like `CCTV_HALL_01`), `type`, `title`, `timestamp`, `locked`, and `unlockKeywords[]`
  - an optional `watermark` (like "CONFIDENTIAL / STICKY FINGERS ONLY")
  - fields that depend on its type:

| Type | Fields |
|---|---|
| `email` | `from`, `to`, `subject`, `body` |
| `chat` | `channel`, `messages[]` (each with `author`, `time`, `text`) |
| `cctv` | `camera`, `image` (a path in `/public/evidence/`), `caption` |
| `voicemail` | `from`, `to`, `duration`, `transcript`, optional `audio` |
| `log` | `columns[]`, `rows[][]` |
| `memo` | `body` |

- `hints[]`
- `accusation.questions[]`, each with `id`, `prompt`, and `options[]`
- `solution` (server only): `contradictions` (pairs of claim ids, each marked required or not), `redactions` (redaction id to accepted answers), and `accusation` (question id to correct option)

Markup works inside any text field, and is simple enough for non-coders to type in a Google Doc:
- `[[Chef Mint]]` is a clue token.
- `{{c1|I was in the lobby the whole time}}` is a claim with id `c1`.
- `[REDACTED:r1]` is a redaction with id `r1`.
- `[STATIC]`, `[CRUNCHING SOUND]`, and `[UNINTELLIGIBLE]` are audio glitch tags with their own styling.

Also build:
- `content/config.json`: tiers, penalties, rank badges, and `launchDate` (for the share day number).
- `content/schedule.json`: a date (America/New_York) mapped to one case id per tier. If a date is missing, rotate through the available cases by day number. A tier with no case shows a "Coming soon" card.
- `npm run check-cases`: validates every case with zod and checks cross-references:
  - every claim, redaction, and keyword referenced exists
  - every locked file has at least one unlock keyword that appears in text players can reach
  - every redaction answer appears as a token somewhere
  - every accusation answer is one of the question's options

  Errors print in plain English so Chase can fix content fast.
- `CONTENT_GUIDE.md`: a one-page guide for Ron and Nyla. It shows how to write a case in a Google Doc using this format (a template block per file type, plus the markup), and where Nyla's photos and sounds go, with exact filenames and sizes.

## Server model

- Gameplay checks run in route handlers, using pure functions in `src/lib/engine/`: parse markup, strip secrets, check search, check redaction, check contradiction, check accusation, and score.
- Some data never goes to the client: `solution`, `unlockKeywords`, unused hints, and locked files' contents. A locked file is sent only once it is unlocked.
- Runs use a signed token (HMAC-SHA256 with `SESSION_SECRET`). It carries `caseId`, `tier`, `date`, `startedAt`, `penaltySec`, the contradictions and redactions solved so far, and `solvedAt`. Every check endpoint takes the token and returns an updated one.
- The server computes the final time and never trusts a time from the client. This is good enough for a hackathon, so do not add more anti-cheat.

Routes (rename if you like):

| Method | Route |
|---|---|
| GET | `/api/today` |
| POST | `/api/run/start` |
| GET | `/api/case/[id]` (public payload) |
| POST | `/api/case/[id]/search` |
| POST | `/api/case/[id]/redaction` |
| POST | `/api/case/[id]/contradiction` |
| POST | `/api/case/[id]/accuse` |
| POST | `/api/case/[id]/hint` |
| POST | `/api/score` |
| GET | `/api/leaderboard?date=&tier=` |
| GET | `/api/health` (says whether the DB is configured, never shows values) |

## Milestones

### M0: Setup

1. Check `node -v` (Next.js needs 20.9 or newer) and that git is installed.
2. Scaffold with `create-next-app`. If the folder is not empty, scaffold into a temp folder and move the files up.
3. Save this entire brief as `CLAUDE.md` at the repo root.
4. Write `.env.example`, `TODO.md`, and `supabase/schema.sql`.
5. Generate a `SESSION_SECRET` into `.env.local`.
6. Stop and give Chase exact steps to:
   - create the GitHub repo (or use `gh repo create` if he says gh is logged in)
   - import the repo into Vercel
   - create a Supabase project and run `schema.sql` in its SQL editor
   - put all three env vars in `.env.local` and in Vercel (Production and Preview), then redeploy

Done when: the live URL loads and `/api/health` returns ok with the DB shown as configured.

### M1: Archive core (no timer or leaderboard yet)

- Build the engine, the schema, the markup renderer, `check-cases`, and all the routes except score and leaderboard.
- Build starter case 1 as a draft (outline below).
- Build the UI:
  - a briefing screen
  - the archive: file browser, a viewer for every file type, search, and the evidence tray
  - redaction filling by tapping a bar and choosing a token
  - contradiction mode
  - a progress tracker (contradictions x/y, redactions x/y)
  - the accusation form and the solved screen

Done when: case 1 is fully solvable on the live URL, both on desktop and on a phone at 390px width.

### M2: Timer, tiers, daily cases, scoring

- A home screen with today's date and the three tier cards.
- The countdown, with a warning state in the last 60 seconds and the melt state at 0.
- Penalties, signed run tokens, the final time, and Copy result.

Done when: a full playthrough produces a final time verified by the server.

### M3: Leaderboard

- A `scores` table with `id`, `play_date`, `tier`, `case_id`, `nickname`, `device_id`, `elapsed_ms`, `penalty_sec`, `final_ms`, and `created_at`. It is unique on (`play_date`, `tier`, `device_id`), and keeps each device's best time.
- `POST /api/score` checks that the token shows the case solved, cleans the nickname, and saves the result. A clean nickname is 2 to 16 characters of letters, numbers, spaces, `_`, and `-`, and passes a small blocklist.
- A leaderboard page with tier tabs, the top 20, and the player's own rank.
- `device_id` is a random UUID in localStorage. The nickname is remembered there too.

Done when: two devices submit and see each other on the live leaderboard.

### M4: Feel (in this order, skip the rest at 3:30 PM ET)

1. Sound with howler for the events listed above. Missing files fail silently, and `public/sfx/README.md` lists the expected filenames for Nyla.
2. The CCTV look: grain, scanlines, a mono timestamp overlay, a REC dot, and a tap-to-zoom lightbox with pan. Do all of it in CSS, not by editing images.
3. Styling for glitch tags and watermark stamps.
4. Drag-and-drop redactions with dnd-kit. Keep tapping as the fallback.
5. Hints.
6. Starter case 2 as a draft (outline below), unless Ron's version is ready.

### M5: Demo hardening (start by 3:45 PM ET no matter what)

- A `/demo` page with a big QR code for the live URL and a leaderboard that refreshes every 5 to 10 seconds, so judges can scan and play during the pitch.
- A mobile pass, loading and error states, a 404 page, the title, a favicon, and a social preview image.
- A `README.md` covering what the game is, the stack, how to run it, how to add a case, and credits for the sounds.
- A final playthrough on the production URL in a fresh browser.
- The leaderboard only ever shows real plays. Never seed fake entries.

### M6: Stretch (only if M5 is done, in this order)

1. **Evidence pinboard (React Flow).** Players pin tokens, claims, and files, connect them with red-string edges, and the board is saved per case in localStorage. It is a notes tool only and does not affect solving.
2. **Case builder at `/builder`.** It has:
   - a template per file type, and buttons that insert markup
   - contradictions defined by picking two claims
   - live validation using the same zod schema, and play-testing
   - saving to a Supabase `custom_cases` table, with a share link at `/c/[id]`
   - Export JSON, so Ron can author official cases with it

**Out of scope today:** the 72-hour "Project Gobstopper" case. It appears only as the "Hard to Crack: coming soon" card and in the pitch.

## Starter content (from the team's planning doc, mark it draft, Ron may replace it)

### Case 1: The Missing Mint Ledger (Quick to Melt, about 5 minutes)

A batch of peppermint bark vanished from the breakroom fridge before the afternoon shift.

- `CHAT_BREAKROOM_02`: at 1:05 PM, Chef Mint says he did not touch the fridge after 1:00 PM and stayed in the lobby until 3:00 PM. This is a claim.
- `CCTV_HALL_01`: a still at 2:18 PM of Chef Mint walking out of the breakroom holding a frosting spatula with green flecks. The caption holds the claim.
- Add exactly one redaction that a token from the other file resolves.

Solve: flag the alibi against the 2:18 PM sighting, then accuse.

### Case 2: The Sugarworks Vault Cover-Up (middle tier, may need its own time limit, ask Chase)

The night before the Grand Confection Gala, Lord Truffle vanishes from his temperature-controlled office. He leaves behind a golden wrapper, a half-eaten peppermint, and melted caramel over the Everlasting Flavor Formula. Executives blame a thermostat glitch.

Starting files:
- `FW_OVERRIDE_1015`: a 10:15 PM email ordering a thermostat override for the East Vault before midnight. The signature is redacted.
- `CAM_04_DOCK_1148`: CCTV of a cart leaving the loading dock at 11:48 PM, with a trail of green sour powder.
- `VM_882`: a voicemail transcript of an argument, then `[LOUD CRUNCHING SOUND]`, then a warning that cuts off.

The keywords `SOUR_DUST` or `OVERRIDE` unlock two locked files:
- a Lab Supply Log showing who checked out green sour powder
- a Badge Swipe Log showing who entered the East Vault control room at 10:12 PM

Solve:
1. Unredact the email's sender by matching the 10:12 PM badge swipe to the 10:15 PM email.
2. Tie the powder trail to the suspect who had both the chemical and a gap in their alibi.

Ron picks the culprit. Use placeholder suspects until then.

## Design rules (from Chase's other chat)

DESIGN RULES: this must look like a normal website made by a real web team, not like AI made it.

Why: AI-built sites give themselves away two ways. One is default polish: gradients, big rounded cards, stat tiles, everything centered. The other is trying too hard: themes, concepts, "distinctive" type. Real sites are plain, conventional and built around their content. If any skill or instruction tells you to be bold, distinctive or memorable, these rules win.

### STEP 1. Copy conventions from real sites before writing code

- Reference sites: [paste 2 to 3 URLs here]. If that's empty, pick 2 to 3 established real sites in the same category yourself (a college, a company, a team). For an app or tool, use real web apps in that category, not marketing pages.
- Open them in a real browser tool and take screenshots.
- Read their actual CSS and write a short spec: fonts, body and heading sizes, text color, link color, brand color, border radius, button style, table font size and row height, container width, header and footer layout.
- Build to that spec. Borrow conventions only. Never copy a logo, name, photo or exact branding.
- The references win. If they clearly do something the lists below ban, match the references.

### STEP 2. Hard rules

Background and color
- Light theme only. White #fff page background. Set color-scheme: light. No dark mode, and do not follow the visitor's dark-mode setting. Real sites mostly stay white, and AI dark versions (blue-black with a bright accent) are an instant tell.
- One brand color, the organization's real one, for the header or nav bar, links, the primary button and the active tab. Everything else is near-black text (#222), gray borders (#ddd) and light gray (#f4f4f4) for table headers and the footer.
- No gradients, no cream or tinted page backgrounds, no colored section bands as decoration.

Layout
- Standard header: logo or site name left, nav right. A solid brand-color bar is fine. Simple footer with real info.
- Content left-aligned inside a centered container, max 1100 to 1200px. H1 around 24 to 32px, bold. Do not center every heading.
- Use what real sites use: breadcrumbs, underline tabs, dropdown filters, sidebars, plain tables, "Label: value" fact lists.
- Do not build the template sequence: hero, three cards, stats row, testimonials, pricing, FAQ, call-to-action band.

Banned, because each one is an AI tell
- Big-number stat tiles and KPI card grids. Numbers go in tables or sentences.
- Grids of identical cards, cards around everything, cards inside cards.
- Border radius over 8px, pill buttons, soft shadows on everything. Use 1px borders. Shadow is at most 0 1px 3px rgba(0,0,0,.1) and usually none.
- Gradient text, glass or blur effects, glows.
- Tiny uppercase letter-spaced labels above headings, info strings joined with dots (A · B · C), arrows on buttons, pill badges above headlines.
- Emoji as icons, or an icon in a colored tile on every feature.
- Fade-in on scroll, hover lift or scale, floating or pulsing decoration.
- Any theme or concept: retro, brutalist, editorial serif on cream, terminal or monospace, trading card, newspaper. No metaphor and no "signature move".
- Decorative charts and fake dashboard mockups.

Type
- Use the fonts the reference sites use, or the closest free match. If unsure, one ordinary sans-serif for everything (Source Sans 3, Libre Franklin, Public Sans or Open Sans). Body 15 to 16px, line height 1.5, data tables 13px.
- Not Inter, Geist, Space Grotesk, Instrument Serif or Bricolage Grotesque. No monospace labels.

Components
- Buttons: one solid primary in the brand color, 4 to 6px radius, with a label that says what it does ("Save game", not "Get started"). Secondary actions are outline buttons or plain links.
- Links: underlined, in the brand color or standard blue.
- Forms: label above the field, 1px border, simple focus ring.
- Tables: light gray header row, 1px row borders, compact rows, a totals row where it fits.

Content
- Real content first. Use the real photos, logos, names and numbers I give you. If there are no images, use none. No AI images, blobs or stock-style filler.
- Never invent testimonials, customer logos, awards or stats. Leave a clearly marked placeholder, keep going, and list the placeholders at the end.
- Plain, specific copy in sentence case. No buzzwords (unlock, elevate, seamless, empower, supercharge, next-gen, all-in-one), no "Whether you're X or Y", no "not just X, it's Y", no three-word slogans, no em dashes.
- Empty states show the real structure: table headers, one plain "nothing here yet" row and one clear action. Never a row of boxes showing zeros.

### STEP 3. Check it the way a stranger would

- Screenshot the build at 1280, 720 and 390px wide, once with a light color scheme and once with dark emulated. It must be the same white page both times.
- Put each screenshot next to the reference screenshots. List every way yours feels different: more padding, bigger type, rounder corners, more boxes, more color, more centering. Fix those and repeat until yours could pass as another page on one of the reference sites.
- Go through the banned list once more and remove anything that slipped in.
- Report the reference sites you used, the spec you pulled from them, and every placeholder I still need to fill.

## Working notes (added during the build)

- Chase's order for today: backend first (engine, routes, tokens, scoring, leaderboard API), then git, Vercel and Supabase setup, then the frontend. UI work waits until the backend is in.
- The team also has a full game manual (a PDF Chase shared, not kept in this public repo). Use it for cast, tone, case content and fairness rules. Where it disagrees with this brief on scope or features (Sugar ID accounts, the 10,000 point score, the single 15 minute format), this brief wins. Where it disagrees with the design rules on looks (the navy and purple desktop), the design rules win.
- Chase moved the submission time to 4:00 PM ET. Every time gate in this brief shifts an hour earlier: skip the rest of M4 at 2:30 PM, start M5 by 2:45 PM. Freeze features at 3:30 PM and make the last deploy by 3:40 PM.
- At 2:00 PM the team sent a 36 page redesign brief with approved art (candy palette, factory panorama, logo, Pip). For looks it replaces the "Design rules" section above: the site is no longer a plain white page. Still in force: no em dashes, short plain copy, light theme only, no emoji as icons. The team's art replaces the "no images until Nyla's photos arrive" placeholders where it was supplied.
- At 2:15 PM Chase moved the submission to 3:30 PM ET.
- Decisions and open questions live in `TODO.md`.
