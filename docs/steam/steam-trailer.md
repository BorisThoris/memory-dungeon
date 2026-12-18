# Steam gameplay trailer v1

Written 2026-12-18 for the Steam page (`steam-store-page.md`, "Trailer"; the launch plan's "A gameplay trailer
first"; release plan Workstream F). Steam wants landscape MP4, H.264 + AAC, 1920x1080, 30 or 60 fps, and cuts its
microtrailers from the first seconds of the first trailer, so the first frame is already a board at Fever breaking
pairs. Every picture in it is the real game played through its own commands; nothing is mocked up or composited
except the line cards and the end card.

**The file:** `project-media/steam-art/trailer/memory-dungeon-trailer-v1.mp4` (git-ignored, 44 MB; the kept copy is `D:\agent-work\memory-dungeon\2026-12-18-trailer\memory-dungeon-trailer-v1.mp4`) (48.1 s, 1920x1080, 60 fps, H.264 High
+ AAC-LC 48 kHz stereo, about 44 MB, -14.0 LUFS integrated, -1.0 dBTP) and its poster
`memory-dungeon-trailer-v1-poster.jpg`. The music is the game's own realm loops, final: the re-render was cancelled (below).

## The script (as cut)

Lines are short, set in the game's own faces (Cinzel for the lines, Cormorant Garamond for the end card's subtitle),
and say what the game does. No cognitive-benefit claim (SR-E4: no "train your memory", no "improve your memory").
Every claim was checked against the code: five realms (`REALM_IDS`), twenty Depths (`DEPTH_RUNGS`), a weekly trial
(`trial-calendar.ts`), the store stop every third floor (`STORE_STOP_EVERY_FLOORS`).

| # | Time | Picture (the take and floor) | On screen |
|---|---|---|---|
| 1 | 0:00-0:05.6 | **Hook.** Floor 4, the Thunder Spire at Fever: a match, the Grove cascade pops the bound cards across the board, into a Kindled Sky reaction and Fire. | from 2.2 s: *Matches set off chain reactions* |
| 2 | 0:05-0:12 | **The rule.** Floor 1: the deal and the study (*Memorize*), then two flips, a match, the Water pop. | *Remember every card*, then *Find its pair* |
| 3 | 0:12-0:17 | **The chain.** Floor 2: Fire, Blaze, Grove; the floor clears. | *Keep the chain. The board breaks for you.* |
| 4 | 0:17-0:21 | **The run.** The store stop (framed on its shelf): a relic bought, Gilded Chain into the build. | *A store every third floor*, then *Relics bend the rules* |
| 5 | 0:21-0:28 | **Realms and weather.** The Thunder Spire's storm over a study, the doors before the boss (three realms to choose from), the Frozen Reach's title over its room. | *Five realms. Their weather plays against you.* |
| 6 | 0:28-0:32 | **The Colossus.** Floor 7: the boss card cracked by matches of its element, then *Felled*, Meltwater. | *Fell the Colossus* |
| 7 | 0:32-0:39 | **The Warden.** Floor 40, the Warden's hall: the deal of 22 pairs, then the floor at Fever (Frost, Frostbloom), the Warden felled. | *Face the Warden* |
| 8 | 0:39-0:43 | **Coming back.** The game's own *The Warden falls* sheet: end the run, or descend into Endless. | *Then Endless, twenty Depths, a trial every week* |
| 9 | 0:42-0:48 | **End card.** The logo on the key-art particles, a slow push-in. | *Wishlist on Steam* / *A memory roguelite* |

Sound: under the whole cut, the realm music of the realm on screen (storm, grove, storm, frost, tide: the game's
`music/realm/*-ambience.ogg` loops, crossfaded 1.5 s on the cuts, as the run crossfades between realms), with the
game's own flip, match (by chain tier), floor-clear and store sounds on the frames where they happened in the takes.
Music leads; the effects sit about 3 LU under it.

## How it is made

`scripts/trailer-pipeline/`:

- `capture.mjs`: a deterministic capture at 1920x1080, device scale 1. Chromium's BeginFrame control and virtual
  time: the game advances exactly 1/60 s per frame and every frame is rendered and saved, on the RTX 3090 through
  ANGLE/D3D12 (the log's first line names the renderer). The wall clock and the VM's load do not show in the picture.
  Its save (`saves/fresh.json`) has Reduce Motion off (no notice, every effect), volumes at zero, no proximity hints.
- `scenarios/descent.mjs` (take 1) and `scenarios/deep.mjs` (take 2): a run from the main menu (Play, Start run) by a
  player who remembers every card, logging a mark for every beat and sound (`marks.json`). `scout.mjs` plays without
  filming and saves a still per floor, for choosing before shooting.
- `lines.json` and `cards.mjs`: the lines and the end card, rendered as PNGs in the game's @fontsource faces.
- `edit.json`: the cut (each shot names a take, a mark plus seconds, a length, its lines, an optional crop), the
  effects map and the music bed. `build.mjs` rebuilds the whole trailer from the takes with ffmpeg.

**Reaching the bosses without a TEST tag.** Both takes are test-pace runs (`?pace=fast`), which jump the Descent's
ladder (1, 2, 4, 7, 8, 9, 13, 16, ... 40 here). Test pace changes only which floor comes next and what the run counts
toward; each floor's board, boss, realm and room are the ones the floor deals. The run bar's TEST tag
(`[data-testid="hud-test-pace"]`) is hidden by a style the capture injects into the page (`HIDE` in `capture.mjs`);
nothing in the game was changed for it. No frame of the cut shows the tag (checked on stills every 2 s).

**Rebuild** (in the VM; the takes are on D:, about 3.1 GB of JPEG frames):

```bash
# 1. The takes (only if they are gone or the game changed): a private dev server, then each take under gpuq.
node_modules/.bin/vite --host 127.0.0.1 --port 5391 --strictPort &
T=/mnt/d/agent-work/memory-dungeon/2026-12-18-trailer/takes
GALLIUM_DRIVER=d3d12 gpuq node scripts/trailer-pipeline/capture.mjs --scenario descent --out $T/descent --query pace=fast
GALLIUM_DRIVER=d3d12 gpuq node scripts/trailer-pipeline/capture.mjs --scenario deep --out $T/deep --query pace=fast
# 2. The cut (minutes; shots whose spec did not change are reused from ~/.cache/memory-dungeon-trailer).
node scripts/trailer-pipeline/build.mjs --out project-media/steam-art/trailer/memory-dungeon-trailer-v1.mp4
# With the final music instead of the realm-loop bed:
TRAILER_MUSIC=/path/to/new-run-music.wav node scripts/trailer-pipeline/build.mjs --out ...
```

Take 1 (`descent`) took 50 min of wall time for 127 s of footage, take 2 (`deep`) about an hour, most of it playing
floors 1 to 33 off camera. A re-take is not frame-identical to the one cut here (the realm doors a run is offered
differed between two runs of the same seed), so after a re-take, check the marks the cut names still frame the same
beats (a contact sheet of each shot, as below) before trusting `edit.json`.

## What was checked (2026-12-18)

- Stills every 2 s of the final file (24), looked at one by one: no loading screen, no half-dealt board except the
  deals the game plays, no TEST or playtest tag, no Reduce Motion notice, no debug overlay; every line readable over
  its shade, none clipped.
- `ffprobe`: H.264 High, yuv420p, 1920x1080, 60/1 fps, 48.1 s; AAC-LC 48 kHz stereo, 48.1 s; both start at 0.
- Loudness (`ebur128`): -14.0 LUFS integrated, LRA 4.2 LU, true peak -1.0 dBFS.
- A/V sync: the effects stem's first onset is at 0.750 s, the frame where the hook's first card starts to turn (the
  frames at 0.70, 0.75 and 0.80 s show it face down, turning, face up). Every sound is placed from the same frame
  marks as the picture, so the rest follows.

## The audio

The bed is the game's realm loops; the effects (`flip`, `match-tier-*`, `floor-clear`, `drop-rare`) come from
`src/renderer/assets/audio/sfx/`. Both are final: on 2026-12-18 the owner stopped the audio re-render, removed the AI
music generation and kept the shipped tracks as they are. The bed is its own stem, so a different music file can still
be swapped in with `TRAILER_MUSIC=<file>` and the picture is reused as it is.

## Not in the portfolio's trailers

The trailer is not listed in `scripts/project-meta.config.mjs`: `yarn trailers` publishes a `kind: 'trailer'` item
into `public/trailers/`, which ships with the Cloudflare Pages site, and Pages refuses a file over 25 MiB. A web cut
(about 2.5 Mb/s) could join it later; this file is for the Steam page.
