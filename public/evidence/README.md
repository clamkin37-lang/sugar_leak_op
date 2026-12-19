# Evidence photos and audio

CCTV stills and optional voicemail audio go in this folder.

## Photo rules

- Format: JPG.
- Size: 1280 by 720 pixels. That is 16:9, landscape (hold the phone sideways).
- Weight: under 300 KB. Export at about 70 percent quality to get there.
- Names: lowercase letters, numbers and dashes. No spaces. Example: `cctv-hall-01.jpg`.
- The name must match the case file's `image` field exactly. See the table below.
- Real photos only. No AI images.
- Do not add grain, a timestamp or a REC dot. The game adds those itself.
- Ask before you photograph a person.
- A clue must never hide only in the photo. If it matters, the caption says it too.

## Photos the cases expect

This list comes from the `image` field of each CCTV file in `content/cases/*.json`. If a case changes, update this table.

| Photo file | Case file id | Case | What it shows |
|---|---|---|---|
| `cctv-hall-01.jpg` | `CCTV_HALL_01` | The Missing Mint Ledger | 2:18 PM. Chef Mint walks out of the breakroom holding a frosting spatula with green flecks. |
| `cam-04-dock-1148.jpg` | `CAM_04_DOCK_1148` | The Sugarworks Vault Cover-Up | 11:48 PM. A cart leaves the loading dock. A trail of green sour powder is on the floor. |

Until a photo is here, the game shows a labeled placeholder.

## How the name maps to the case file

The file `public/evidence/cctv-hall-01.jpg` is written in the case JSON without `public`:

```json
"image": "/evidence/cctv-hall-01.jpg"
```

## Voicemail audio (optional)

- Format: MP3, lowercase name with dashes, like `vm-882.mp3`.
- It is named in the voicemail file's `audio` field: `"audio": "/evidence/vm-882.mp3"`.
- The transcript must still say everything that matters. Nobody should need sound to solve a case.

Sound effects do not go here. They go in `public/sfx/`.
