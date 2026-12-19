# Evidence photos and audio

CCTV stills and optional voicemail audio go in this folder.

**Everything in this folder is public, this note included.** Anyone can open these files in a browser without starting a case. So nothing about the story goes in this file: no list of photos, no file ids, no clues.

The list of photos the cases need, and what each one has to show, is in `CONTENT_GUIDE.md`, section 7.

## Photo rules

- Format: JPG.
- Size: 1280 by 720 pixels (16:9) or 1440 by 960 pixels (3:2). Landscape either way (hold the phone sideways).
- The game shows the whole picture in its own shape and never crops it.
- Weight: under 300 KB. Export at about 70 percent quality to get there.
- Names: lowercase letters, numbers and dashes. No spaces. Example: `cctv-desk-02.jpg`.
- The name must match the case file's `image` field exactly. The shot list in `CONTENT_GUIDE.md` gives the name for each photo.
- Real photos, or art the team has approved. No AI images.
- Do not add grain, a timestamp or a REC dot. The game adds those itself.
- Ask before you photograph a person.
- A clue must never hide only in the photo. If it matters, the caption says it too.
- The photo must match its caption. Read the caption first. Do not show anything the caption says is not there, and do not leave out anything it says is there.

Until a photo is here, the game shows a labeled placeholder.

One picture is delivered and one is a stand-in drawn in code. The shot list in `CONTENT_GUIDE.md`, section 7, says which is which.

## How the name maps to the case file

The file `public/evidence/cctv-desk-02.jpg` is written in the case JSON without `public`:

```json
"image": "/evidence/cctv-desk-02.jpg"
```

## Voicemail audio (optional)

- Format: MP3, lowercase name with dashes, like `vm-101.mp3`.
- It is named in the voicemail file's `audio` field: `"audio": "/evidence/vm-101.mp3"`.
- The transcript must still say everything that matters. Nobody should need sound to solve a case.

Sound effects do not go here. They go in `public/sfx/`.
