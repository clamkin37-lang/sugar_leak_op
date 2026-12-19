# Content guide

For Ron (stories), Nyla (photos and sounds) and Chase (turning the doc into JSON).

## 1. What a case is

A case is a small pile of leaked files (emails, chats, camera stills, voicemails, logs, memos) with a crime hidden in it. Players read the files, search words to unlock hidden files, fill in blacked-out words, and flag two statements that cannot both be true. When every required contradiction is flagged, they answer a short final quiz (Who? How? When?) to close the case.

## 2. The markup

Type these right in the Google Doc.

| You type | What it is | Example |
|---|---|---|
| `[[text]]` | Clue token. Players click it to collect it. | `Ask [[Chef Mint]] about it.` |
| `{{id\|statement}}` | Claim. Players flag two claims that clash. | `{{c1\|I was in the lobby until 3:00 PM}}` |
| `[REDACTED:id]` | Black bar. Players fill it with a token. | `Signed, [REDACTED:r1]` |
| `[CAPS WORDS]` | Audio glitch tag, styled as noise. | `You will regret [STATIC] the vault.` |

Rules:

- Ids are short and unique in the whole case: claims `c1`, `c2`, redactions `r1`, `r2`.
- A claim can hold tokens and redactions. A claim cannot hold another claim.
- Glitch tags are capital letters and spaces only: `[STATIC]`, `[CRUNCHING SOUND]`, `[UNINTELLIGIBLE]`. Any all-caps words in square brackets turn into a glitch tag, so do not use square brackets for anything else.
- A token is the whole answer. Write `[[Chef Mint]]`, not `[[Chef]] Mint`.

Markup works in:

- Email: from, to, subject, body
- Chat: message text
- CCTV: caption
- Voicemail: from, to, transcript
- Log: every cell in the rows
- Memo: body

Markup does **not** work anywhere else. That means: the briefing, titles, timestamps, watermarks, chat author names and times, the chat channel, the camera name, the voicemail length, log column names, unlock words, hints, the accusation questions and their options, the solution's notes and explanation, and the closing line. Type plain text there.

`npm run check-cases` reports `[[ ]]`, `{{ }}` or `[REDACTED]` in any of those as an error, because players would see the brackets. A word in the briefing cannot be collected as a token, so a redaction answer has to be a `[[token]]` in a file.

## 3. Google Doc templates

Copy a block, fill it in, one block per file. Leave a line blank if it does not apply.

Before you start, in Google Docs open Tools, Preferences and turn off "Use smart quotes" and "Automatic substitutions". That keeps quotes straight and stops Docs from making long dashes.

### Case header

```
CASE ID: mint-ledger            (lowercase, dashes, no spaces)
TITLE: The Missing Mint Ledger
TIER: quick                     (quick = 5 min, chewy = 10 min, hard = 15 min)
TIME LIMIT:                     (blank = use the tier's time. Or a number of seconds, like 420)
DRAFT: yes or no                (yes = placeholder story)
BRIEFING: Two or three plain sentences that set the scene. No markup here.
```

### Every file starts with these lines

```
TYPE: email                     (email, chat, cctv, voicemail, log or memo)
ID: FW_OVERRIDE_1015            (CAPITALS, numbers, underscores)
TITLE: FW: Thermostat override
TIME: Dec 18, 10:15 PM
LOCKED: yes or no
UNLOCK WORDS:                   (only if locked. Separate with commas: SOUR_DUST, OVERRIDE)
WATERMARK:                      (optional stamp, like CONFIDENTIAL / STICKY FINGERS ONLY)
```

### Then add the lines for its type

Email:

```
FROM: [REDACTED:r1]
TO: Facilities Night Desk
SUBJECT: Override the [[East Vault]] thermostat
BODY:
Set it to 90 before midnight. {{c1|Nobody will be in the vault tonight.}}
```

Chat (one line per message: time, name, text):

```
CHANNEL: #breakroom
MESSAGES:
1:02 PM | Penny Praline | The bark is gone. [[Chef Mint]], was that you?
1:05 PM | Chef Mint | {{c1|I was in the lobby until 3:00 PM.}}
```

CCTV:

```
CAMERA: CAM 01 HALL
PHOTO FILE: cctv-hall-01.jpg
CAPTION: 2:18 PM. {{c2|Chef Mint walks out of the breakroom with a spatula.}}
```

Voicemail:

```
FROM: Unknown caller
TO: [[Lord Truffle]]
LENGTH: 0:14
AUDIO FILE:                     (optional, like vm-882.mp3)
TRANSCRIPT:
You were warned. [LOUD CRUNCHING SOUND] Stay away from the [STATIC]
```

Log (use | between cells). Every row needs exactly one cell per column, no more and no fewer. For an empty cell, leave the space between two bars blank:

```
COLUMNS: Time | Name | Item
ROWS:
9:40 PM | [[Dr. Sherbet]] | [[green sour powder]], 2 jars
10:12 PM | [REDACTED:r2] | East Vault control room
10:30 PM | Night clerk |
```

`npm run check-cases` reports a row with too few or too many cells as an error. It names the file and the row.

Memo:

```
BODY:
All staff: the breakroom fridge is for [[peppermint bark]] only.
```

### Hints, accusation and solution (once per case)

```
HINTS (up to 3, weakest first, each costs the player 30 seconds)
A hint can also have a short TITLE and a PICTURE: clock, messages or camera. Both are optional.
The picture says what kind of evidence to look at. It never gives an answer.
1. Someone told you where to look.
   TITLE: Read the claims
   PICTURE: messages
2. The camera has a name. Search it.
   TITLE: Check the camera
   PICTURE: camera
3.

ACCUSATION QUESTIONS (2 or more options each)
who: Who took the bark?
  - Chef Mint
  - Penny Praline
  - Lord Truffle

SOLUTION
CONTRADICTIONS (two claim ids, then required or optional, then why)
c1 + c2 | required | He said lobby. The camera shows the breakroom.

REDACTION ANSWERS (the exact token text. If two tokens should both count, list both. The first is shown)
r1: Chef Mint

ACCUSATION ANSWERS (copy the option exactly)
who: Chef Mint

EXPLANATION: One or two sentences on what really happened.
CLOSING LINE: One line the player sees after solving.
```

Required or optional: every required contradiction must be flagged before the accusation opens. An optional one is a real clash the case does not need. It is accepted with no penalty, the player is told the case does not turn on it, and it does not count toward opening the accusation.

## 4. How the doc becomes JSON (for Chase)

| Doc line | JSON field |
|---|---|
| CASE ID, TITLE, TIER, TIME LIMIT, DRAFT, BRIEFING | `id`, `title`, `tier`, `timeLimitSec`, `draft`, `briefing` |
| TYPE, ID, TITLE, TIME, LOCKED, UNLOCK WORDS, WATERMARK | `type`, `id`, `title`, `timestamp`, `locked`, `unlockKeywords`, `watermark` |
| Email: FROM, TO, SUBJECT, BODY | `from`, `to`, `subject`, `body` |
| Chat: CHANNEL, MESSAGES | `channel`, `messages` (each has `author`, `time`, `text`) |
| CCTV: CAMERA, PHOTO FILE, CAPTION | `camera`, `image`, `caption` |
| Voicemail: FROM, TO, LENGTH, AUDIO FILE, TRANSCRIPT | `from`, `to`, `duration`, `audio`, `transcript` |
| Log: COLUMNS, ROWS | `columns`, `rows` |
| Memo: BODY | `body` |
| HINTS | `hints` (plain text, or a group with `text`, `title` and `icon`) |
| ACCUSATION QUESTIONS | `accusation.questions` (each has `id`, `prompt`, `options`) |
| CONTRADICTIONS | `solution.contradictions` (each has `claims`, `required`, `note`) |
| REDACTION ANSWERS | `solution.redactions` |
| ACCUSATION ANSWERS | `solution.accusation` |
| EXPLANATION | `solution.explanation` |
| CLOSING LINE | `closing` (top level, not inside `solution`) |

Notes:

- A hint is plain text in quotes, or a group when it has a title or a picture: `{ "text": "When was it last seen?", "title": "Look at the times", "icon": "clock" }`. Only `text` is required. `icon` is `clock`, `messages` or `camera`. The pictures are `hint-clock.svg`, `hint-messages.svg` and `hint-camera.svg` in `public/art/`. A hint with no title shows its old trace name, and a hint with no icon shows no picture.
- `image` and `audio` start with `/evidence/`. The file `public/evidence/cctv-hall-01.jpg` is written `"/evidence/cctv-hall-01.jpg"`.
- A new line inside a body or transcript is `\n`. A quote mark inside text is `\"`.
- A log row is a list with one text per column, like `["10:30 PM", "Night clerk", ""]`. An empty cell is `""`. Never drop a cell.
- Leave out optional fields you do not need (`timeLimitSec`, `watermark`, `audio`, `note`, `explanation`, `closing`). Do not write them as empty strings.
- Spelling of field names is checked. A typo like `unlockKeyword` is an error.

A complete tiny case:

```json
{
  "id": "tiny-example",
  "title": "The Empty Gumdrop Jar",
  "tier": "quick",
  "briefing": "The gumdrop jar on the front desk was full at noon. By 1:00 PM it was empty.",
  "draft": true,
  "files": [
    {
      "id": "CHAT_FRONTDESK_01",
      "type": "chat",
      "title": "Front desk chat",
      "timestamp": "Dec 18, 1:05 PM",
      "locked": false,
      "unlockKeywords": [],
      "channel": "#front-desk",
      "messages": [
        { "author": "Penny Praline", "time": "1:02 PM", "text": "Jar is empty again. [[Chef Mint]], was that you?" },
        { "author": "Chef Mint", "time": "1:05 PM", "text": "{{c1|I have been in the kitchen since noon.}} Check [[CAM 02]] if you do not believe me." }
      ]
    },
    {
      "id": "CCTV_DESK_02",
      "type": "cctv",
      "title": "Front desk camera",
      "timestamp": "Dec 18, 12:40 PM",
      "locked": true,
      "unlockKeywords": ["CAM 02"],
      "watermark": "CONFIDENTIAL / STICKY FINGERS ONLY",
      "camera": "CAM 02 FRONT DESK",
      "image": "/evidence/cctv-desk-02.jpg",
      "caption": "12:40 PM. {{c2|A chef in a green apron stands at the front desk with one hand in the jar.}} The name on the apron reads [REDACTED:r1]."
    }
  ],
  "hints": ["Someone told you where to look.", "The camera has a name. Search it."],
  "accusation": {
    "questions": [
      { "id": "who", "prompt": "Who emptied the jar?", "options": ["Chef Mint", "Penny Praline", "Lord Truffle"] }
    ]
  },
  "solution": {
    "contradictions": [
      { "claims": ["c1", "c2"], "required": true, "note": "He said kitchen. The camera shows the front desk." }
    ],
    "redactions": { "r1": ["Chef Mint"] },
    "accusation": { "who": "Chef Mint" },
    "explanation": "Chef Mint left the kitchen at 12:40 PM and helped himself."
  },
  "closing": "Case closed. The jar gets a lid."
}
```

## 5. Fairness checklist

Check every case before it ships:

- [ ] Every locked file has at least one unlock word, and that word appears in a file players can already read. A locked file cannot hold the only clue that opens it.
- [ ] That unlock word is written out as its own word. `LEDGER` does not count if the files only say `ledgers`, and `PEPPER` does not count inside `peppermint`.
- [ ] Unlock words are typed whole. Capitals, spaces, underscores and hyphens do not matter: `SOUR_DUST`, `sour dust`, `Sour-Dust` and `sourdust` all count as the same. `sour` alone does not, and a misspelling never opens a file.
- [ ] Each locked file also lists the near misses a player will try, like the short form (`badge` as well as `badge log`). Extra unlock words cost nothing. The form with no dash or space needs no entry of its own: `PB07`, `PB-07`, `pb 07` and `pb_07` all open the same file, and `PB-06` stays separate.
- [ ] Every redaction answer appears as a `[[token]]` in a different file. The briefing does not count.
- [ ] Every log row has exactly one cell per column.
- [ ] No markup in the briefing, titles, names or any other plain field (the full list is in section 2).
- [ ] Every `[REDACTED:id]` has an answer in the solution, and every claim id in a contradiction exists in a file.
- [ ] Every accusation answer can be proven from the files, and matches one of its options exactly.
- [ ] No clue depends on a sound or on tiny details in a photo. If it matters, it is written in the caption or transcript.
- [ ] No em dashes anywhere. Use a period, comma or colon.

Then run this and fix what it says:

```
npm run check-cases
```

## 6. Adding the case (for Chase)

1. Save the JSON as `content/cases/<id>.json`, for example `content/cases/mint-ledger.json`. The file name matches the case `id`. Use 2-space indent.
2. Open `content/cases/index.ts`. Add an import line and add the name to the list:

   ```ts
   import gumdropJar from "./gumdrop-jar.json";

   export const rawCases: unknown[] = [mintLedger, vaultCoverUp, gumdropJar];
   ```

3. Open `content/schedule.json`. Put the case id under the date and tier it should run:

   ```json
   {
     "2026-12-20": { "quick": "gumdrop-jar", "chewy": "vault-cover-up" }
   }
   ```

   Dates are `YYYY-MM-DD`, New York time. Tier names are `quick`, `chewy` and `hard`.
4. Run `npm run check-cases`.
5. Run `npm test`. It plays every case in that list from start to finish, using only what a player can see.

## 7. Photos and sounds (for Nyla)

### Photos (CCTV stills)

- Folder: `public/evidence/`
- Format: JPG, landscape, under 300 KB. 1280 by 720 pixels (16:9) and 1440 by 960 pixels (3:2) both work.
- The game shows the whole picture in its own shape, in the file and when it is enlarged. It never crops, so nothing near an edge gets lost.
- Names: lowercase with dashes, like `cctv-hall-01.jpg`. The name must match the case file's `image` field. Use the names in the shot list below.
- Real photos, or art the team has approved. No AI images.
- Do not add grain, a timestamp or a REC dot. The game adds those itself.
- The photo must match its caption. Read the caption in the case file first. Do not show anything the caption says is not there, and do not leave out anything it says is there.

Shot list. One row per CCTV file in `content/cases/*.json`. If a caption changes, update its row.

| Photo file | Case | Case file | Status | The photo must show |
|---|---|---|---|---|
| `cctv-hall-01.jpg` | The Missing Mint Ledger | `CCTV_HALL_01` | A stand-in drawn in code is in. Send a real one to replace it. | 2:18 PM. Chef Mint walks out of the breakroom into the hall, facing the camera, in a chef coat with a name on it. A frosting spatula with green flecks in the right hand. A folded sheet of paper in the coat pocket. No tray and no tin. |
| `cam-04-dock-1148.jpg` | The Sugarworks Vault Cover-Up | `CAM_04_DOCK_1148` | Delivered. 1440 by 960 (3:2). | 11:48 PM. One person in a long coat, face turned away from the camera, pushes a cart out of the loading dock. Two boxes under a tablecloth on the cart. A tin on its side on the lower shelf, lid off. A trail of green powder from the cart back to the dock door. |

Writing on the cart, the boxes and the tin does not have to be readable. The caption says what it reads. In the delivered loading dock picture all three labels can be read once it is enlarged.

The loading dock picture belongs to `CAM_04_DOCK_1148` only. Do not reuse it for another file or another case.

This list lives here and not in `public/evidence/`, because everything in that folder can be opened by anyone on the site, before a case even starts. Never write what a photo shows in a file in that folder.

### Sounds

- Folder: `public/sfx/`
- Format: MP3, under 100 KB each, under 2 seconds each (only `tick.mp3` may be longer).
- Use these exact names:

| File | Plays when |
|---|---|
| `folder-open.mp3` | A file opens |
| `paper-shuffle.mp3` | The player moves between files |
| `search-type.mp3` | The player types in search |
| `redaction-reveal.mp3` | A black bar is filled correctly |
| `flag-correct.mp3` | A contradiction is right |
| `flag-wrong.mp3` | A flag is wrong |
| `tick.mp3` | The last 30 seconds of the clock |
| `case-solved.mp3` | The case is solved |

- A missing sound just stays silent. Nothing breaks.
- Optional voicemail audio goes in `public/evidence/` as MP3, like `vm-882.mp3`. It is named in the file's `audio` field. The transcript must still say everything that matters.

### Sound credits

The README has to credit every sound. Write down where each one came from as you go, in the table in `public/sfx/README.md`:

```
File: tick.mp3 | Source: (site and link, or "recorded by Nyla") | License: (like CC0)
```
