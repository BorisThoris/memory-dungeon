# Rust rewrite: plan (2026-12-20)

The owner's word: "feel free to rewrite the entire game in the most performant stack for us. Can be made wasm in
the end to deploy to web". Warned that it competes with the Steam release (Thu 28 Jan 2027), the owner chose
"Full rewrite anyway". This document is the plan. Phase 1 (the rules core and its parity harness) started on the
branch `claude/rust-rewrite-d40336` in the top-level `rust/` workspace.

**Ground rules for the whole rewrite.**
- The TypeScript game on `main` stays the shipping game, untouched by this work, until the Rust game reaches
  parity (section 5). The Steam launch ships the TypeScript build.
- The owner's game-design decisions in `CLAUDE.md` and `AGENTS.md` do not change. The rewrite ports them; it does
  not reopen them.
- Free licenses only (MIT / Apache-2.0 / zlib / OFL for fonts). Every crate below is one of those.
- The TypeScript rules are the oracle until the switch: nothing in Rust is "right" unless the parity harness says
  it plays the same as TS.
- Read with [the performance stack study](../product/PERFORMANCE_STACK_STUDY_2026-12-16.md): it measured today's
  build and a Rust/wasm board spike (`spikes/wasm-board`) side by side. Its numbers are cited here, marked
  *(study)*; numbers measured for this plan are marked *(measured)*; anything else is *(cited)* or *(estimate)*.

## 1. The stack

**Chosen: Rust, with `wgpu` for rendering (WebGPU where the browser has it, WebGL2 otherwise; Vulkan, DX12 and
Metal natively), `winit` for windows and input, and a small game-owned UI layer. Not Bevy, not macroquad.**

| | wgpu + winit (chosen) | Bevy | macroquad |
|---|---|---|---|
| What it is | A graphics API and a window crate; the game owns its loop, scene and UI | A full ECS engine (renderer on wgpu, UI, audio, assets) | A tiny immediate-mode 2D/3D library on miniquad (GL) |
| Web backend | WebGPU, or WebGL2 through its GL backend | Same as wgpu (it is built on it) | WebGL1/2 only |
| Phone without WebGPU (the RT7 tablet has none *(study)*) | Runs on WebGL2 | Runs on WebGL2 | Runs |
| wasm size, empty window, release | 1.61 MB, 603 KB gzip, + 13 KB gzip JS (WebGPU + WebGL2) *(measured, 1.1)* | Several MB before assets *(cited; not measured)* | 361 KB, 135 KB gzip, + 14 KB gzip `gl.js` *(measured, 1.1)* |
| Start-up | wasm compile of the module only | ECS + plugin start-up, several hundred ms more on a phone *(estimate)* | Fastest |
| Text / CJK shaping (zh-Hans ships) | `cosmic-text` (+ `glyphon` on wgpu): full shaping and fallback | Its own text stack (cosmic-text since 0.15) | Bitmap glyphs, no shaping: zh-Hans and complex text would be ours to build |
| Accessibility | `accesskit` + `accesskit_winit` natively, a DOM mirror on the web (as today) | AccessKit integration, partial | None |
| Determinism of the rules | Rules are a plain crate, independent of all three | Same | Same |
| Control over frame cost | Full: one instanced draw for the board, as the spike did | Good, but the ECS and its render graph sit between us and the GPU | Full, but GL-only |

Why wgpu + winit:
- The study found the frame cost is shader links on first use, card art painted on the CPU and quadratic rules
  work, not the language. A rewrite only wins if it fixes those by construction: every pipeline is built at load
  (wgpu makes pipeline creation explicit, so "nothing compiles in play" becomes a load-time step), card art lives
  in a GPU atlas, and the board is one instanced draw. The spike already showed that board at 1024 pairs costs
  0.9 ms p50 of script per frame on the tablet in wasm against 1.4 ms in TS *(study)*.
- Bevy would give us all of that too, but it is the largest binary and the slowest start of the three on the
  device class that matters most (phones), and its ECS is a second architecture to learn on top of a game whose
  rules are already a pure reducer. We would use a fraction of it.
- macroquad is the smallest and fastest to start, but it has no text shaping (seven locales, one of them CJK), no
  accessibility, and only GL. Those are the expensive parts to build ourselves.
- The rules crate (`md-core`) depends on none of these. If the render choice is wrong, it is replaced without
  touching the rules.

### 1.1 Sizes measured for this plan

From `rust/` builds on the VM (`cargo build -p md-core --profile wasm --target wasm32-unknown-unknown`: release,
`opt-level = "z"`, `lto = true`, `codegen-units = 1`, `panic = "abort"`, symbols stripped, no wasm-opt):

| What | Raw | gzip -9 |
|---|---|---|
| `md-core` as of 2026-12-20, first slice (rng, flip, study, peek, bomb, shuffle, six pool relics' flip hooks; `serde` + `serde_json`; exports `md_alloc`, `md_free`, `md_apply`, one JSON-in/JSON-out entry point) *(measured)* | 215,867 B | 75,708 B |
| `md-core` with descend, run creation and miss resolution merged in (44 files, 8.3k lines of Rust) *(measured)* | 575,121 B | 183,185 B |
| The study's board spike (`spikes/wasm-board`) *(study)* | 78 KB | |

The size grows with the rules ported (it more than doubled when descend, run creation and misses landed; which
parts weigh most has not been profiled), so the Phase 2 exit adds a size budget; the JSON boundary goes away
when the renderer links the crate directly.

Empty-window builds, same profile, wgpu 30.0.2 and macroquad 0.4.16 (sources kept in
`D:\agent-work\memory-dungeon\2026-12-20-stack-size`) *(measured)*:

| Empty window, clear to a colour | wasm raw | wasm gzip -9 | JS glue gzip |
|---|---|---|---|
| wgpu on a canvas, WebGPU + WebGL2 backends, `wasm-bindgen --target web` (no winit) | 1,610,313 B | 603,091 B | 13,260 B |
| macroquad, default features off | 361,021 B | 134,834 B | 14,113 B (`gl.js`) |
| Bevy | not measured: a Bevy build at the VM's load (25 to 55) is a half-hour heavy job | | |

wgpu costs about 470 KB gzip more than macroquad's raw GL (not profiled; most likely naga, its shader
translator). That is the price of WebGPU, one shader language for every backend, and native Vulkan/DX12/Metal; on a phone it
is about one second more of download on a slow 4G link, once, then cached.

Re-measured when Phase 3 started (2026-12-21, wasm-bindgen 0.2.130, same profile; sources and outputs in
`D:\agent-work\memory-dungeon\2026-12-21-rust-render\stack-size`) *(measured)*:

| Empty window, clear to a colour | wasm raw | wasm gzip -9 | JS glue gzip |
|---|---|---|---|
| wgpu on a canvas (no winit) | 1,598,721 B | 597,051 B | 13,225 B |
| wgpu on a **winit** window (what `md-app` uses) | 1,748,766 B | 650,848 B | 16,427 B |
| macroquad | 361,021 B | 134,836 B | 14,113 B (`gl.js`) |
| wgpu + winit after `wasm-opt -Oz` (binaryen 108, run with the post-MVP features enabled) | 1,624,932 B | 650,765 B | |
| macroquad after `wasm-opt -Oz` | 321,841 B | 129,992 B | |

winit adds about 54 KB gzip. `wasm-opt -Oz` works here once the features are named (`--enable-bulk-memory
--enable-nontrapping-float-to-int --enable-sign-ext --enable-reference-types --enable-mutable-globals
--enable-multivalue`) but saves nothing that survives gzip, so the build does not use it. The numbers do not argue
for leaving wgpu: the gap is a one-off ~0.5 MB download, against text shaping, accessibility and WebGPU that
macroquad would make ours to build. **Kept: wgpu + winit.** Still not measured: start-up on the RT7 tablet (the
criterion above) and Bevy.

The Phase 3 slice itself (`md-app`, which links md-core, wgpu, winit and a PNG decoder) is 3,046,327 B raw,
1,134,723 B gzip, + 21,326 B gzip JS *(measured)*: md-core is about half of it (serde_json and the rules).
In headless Chrome on the VM (WebGL2 through ANGLE on D3D12, RTX 3090, load average about 40) it reached its
adapter at 1.6 to 2.4 s after navigation, its first frame (the loading screen) at 3.4 to 4.0 s and play at 5.2 to
6.7 s, of which the 5.5 MB atlas PNG took about 0.5 s to fetch, 0.3 to 0.4 s to decode and 0.45 s for mips and upload
*(measured, three runs; the machine was heavily loaded, so these are upper bounds, not phone numbers)*.

## 2. How each part of the game works in the rewrite

### 2.1 Crates

```
rust/
  md-core/      the rules: run state, board, turns, miss bank, floors, store, mutators, relics, realms.
                No I/O, no clock, no floats from the host. Deterministic. Compiles to wasm and native.
  md-parity/    the parity harness (native binary): replays TS-recorded traces through md-core.
  parity/       the TS recorders (tsx scripts that import src/shared read-only and write traces and save corpora).
  md-platform/  saves and settings (the TS JSON format, its normalizer), the storage trait with a native and a
                web impl; Steam to come (section 2.7).
  -- later --
  md-render/    wgpu renderer: board (instanced), rooms (layers, life, weather), effects, the pixel style.
  md-ui/        menus, HUD, sheets: layout + cosmic-text, AccessKit tree.
  md-audio/     music and cues.
  md-app/       the game: winit loop, scenes, input (keyboard, mouse, touch, gamepad via gilrs).
```

### 2.2 Rules (`md-core`)

- A pure reducer, `reduce(run, command) -> Result<(run, events), Refusal>`, the same shape as
  `reduceGameplayCommand` (`gameplay-core.ts`). The renderer, the soak, the lab and the hall all drive it.
- Seeded exactly as `rng.ts`: Mulberry32 on `u32` with wrapping multiplies, `hashStringToSeed` over UTF-16 code
  units, `pickRngIndex` in `f64`. Proven bit for bit by the harness (section 4).
- JS semantics that must be reproduced, not approximated: `Math.round` (half toward +inf), `Math.floor` on f64,
  `Math.imul`/`>>>`, stable sorts only, insertion-ordered maps (`Vec`/`IndexMap`, never `HashMap`), absent vs
  `false` fields (`Option`).
- Transcendental math (`**`, `Math.log2`, `Math.exp`, `Math.hypot`) feeds about ten decisions *(study, section
  4)*. V8 implements these with fdlibm (`src/base/ieee754.cc`); `md-core` carries its own port of the same
  routines (`md-core/src/jsmath.rs`), never the platform libm, and a test compares it against Node over a sweep
  of the inputs the rules use. If a routine cannot be matched, that site is changed in TS first, as one
  deliberate rules bump (the study's "Phase 0").
- Rules versions: `md-core` plays the current rules version only (127 at the start). A run, share key or replay
  from an older rules version is refused with a clear message. **This breaks old share keys and old replays**
  when the Rust game ships; the TS game keeps playing them until then. If the owner wants old keys to keep
  working, the old version gates are ported too (they are all in the TS source, gated on `runRulesVersion`).
  The test hall is the catch: most of its rooms pin an older rules version (92 to 126) to stage their mechanic,
  so 1,528 of the 2,374 recorded hall actions are refused today for that reason alone (2026-12-20). Before Phase 1
  can close, either the rooms move to the current version (a TS change on `main`, owner's call) or `md-core`
  ports the version gates those rooms use. Measured: the parity report's `rules_version.N` rows.

### 2.3 Rendering

- `wgpu` with every pipeline created during the loading screen (the Rust equivalent of the shader prewarm), card
  faces baked into a texture atlas once per look, the board drawn as one instanced mesh (the spike's pattern).
- The painted rooms, their life, weather, gold that lands and lies (AGENTS.md rules 2 to 4) become render
  systems over the same data the TS renderer uses (`REALM_FLOORS`, the ambient atlas). Each AGENTS.md test
  ("present per room, more of it deeper, halved on lean, none when still") is ported with it.
- **The pixel-art style** (branch `feat/pixel-art-style`: powder sim, GPU-lit pixel rooms, sprites in
  `src/renderer/pixel/`) is carried over, not reimplemented now. When Phase 3 starts, its shaders port to WGSL
  as they are, the powder sim moves into Rust (it is a cellular automaton: a natural fit), and the sprites are
  reused as assets.
- Phones: one render scale and a pixel budget, as `sceneCanvasWindow` does today; the `lean` and `still` tiers
  stay.

### 2.4 UI, text and i18n

- Menus, HUD and sheets are drawn by `md-ui`: a small retained layout (flex-like rows and columns) with
  `cosmic-text` shaping and a glyph atlas (`glyphon`). Fonts: today's OFL faces plus Noto Sans SC for zh-Hans.
- Copy stays in the seven catalogs (`src/locales/*.json`: en, zh-Hans, ru, es, pt-BR, de, fr). They are read at
  build time and embedded; keys and ICU-style plurals stay as they are, so `yarn i18n:fill` and the glossary keep
  working on the same files. The rules stay locale-free, as `i18n-rules-isolation.test.ts` requires today.
- `uiScale`, colour-vision modes and reduced motion are settings `md-ui` and `md-render` read.
- Accessibility: natively an AccessKit tree (screen readers on Windows, macOS, Linux). On the web, a hidden DOM
  mirror of the board and the current screen, as `tileBoardDomAccessibility.ts` does today, fed from the same
  tree. Gamepad (gilrs) and keyboard navigation walk that tree.

**Status (2026-12-23).** `rust/md-ui` draws the title page and its pages, the run's bar, chain
ladder and dock, the pause sheet, the floor's end with its realm doors, the stop, and the run's end; md-app's `shell.rs`
plays what is pressed through md-core's commands. Mouse, touch (the stop scrolls), arrow keys, Enter and Escape.
`--autoplay=tour` (`?autoplay=tour`) walks every screen by clicking and is what the screenshots come from; seen on the
RTX 3090 (WebGL2) at 1280 x 800, 780 x 1688 at two pixels a unit, and 844 x 390 in Russian.
- Text is `fontdue` with our own wrapping, not `cosmic-text`: the shipped languages need no shaping, and it is far
  smaller. The cost is kerning, which is not applied.
- The rules speak English with values filled in. `Tr::say` finds the catalog pattern a sentence was made from and says it
  in the language; a test holds every relic and supply to that in the six other languages.
- `storeOffer` is in md-core (`store_offer_rules.rs`, rules 127 only), compared with TypeScript at every stop the command
  harness passes (794 stops, 0 differ, 2026-12-23).

- Settings (`screens/settings.rs`) has the TypeScript's categories, tabs and draft with Save. Its controls, copy, key names,
  patch notes and credits are generated from `SettingsScreen.tsx` (`rust/parity/gen-settings-text.mts`), and it shows only
  what something in Rust reads (`settings_model::SHOWN` names the reader). Not shown yet: card motion and camera, resolve
  delay, the shuffle rules, focus assist, proximity hints, seen marks, distractions, display mode, graphics quality, bloom,
  anti-aliasing, shake, vibration, combo effects, save transfer. The game has no colour-vision modes, only the note.

- The run's end (`run_end.rs`, `results.rs`): the verdict with why it ended and what would have helped, and a page of the
  run's numbers. The stop sells a held relic, says what works with what, and asks before gold is left unspent. No relic
  fuses or evolves at rules 127, in either game, so there is no such button.
- Codex, Collection (with what is worn and the ban list), Profile and Inventory (`archive.rs` is their frame; what they
  count is `archive_model.rs`). Their lists are generated (`gen-archive-text.mts`, `gen-run-end-text.mts`). They scroll,
  where the TypeScript turns pages. Left out: the Codex's filter, the trial calendar.
- The Tutorial Hall (`screens/tutorial.rs`, md-app's `tutorial.rs`): all lessons, generated (`gen-tutorial-text.mts`), on the
  real rules; a test plays each one to its end. A card does not show its element or the ground under it yet.
- Choose Your Path (`screens/path.rs`, opened by Play as in the TypeScript): a Classic run or its setup (camp, kit, Depth up
  to `bestDepth`, vows, Calm, Wild, not recorded), today's descent and the week's trial with their modifiers, spent attempt and
  record, the ten challenges, Pass and Play for two to four, and a field for a run's key (typed, or Ctrl+V). Each Start button
  carries a `RunSetup`. Names, words and the languages' date formats are generated (`gen-setup-text.mts`). The clipboard is
  `arboard` natively and the browser's own on the web. A rematch now goes by the run's key, as in the TypeScript.
- Pass and Play in the run (`screens/table.rs`): the seats in the bar, the word to pass the device, the final scores. A table
  is offered no stop and no doors.
- Desktop first (owner, 2026-12-23): 1280 x 800 and up is what the setup and table screens are for. They have not been seen
  running yet: the machine's load kept the screenshots waiting. `autoplay=table` and `autoplay=pages` walk them.
- Not compared with the TypeScript: what the settings, run-end, Collection, Profile, trial-record and standings models
  compute.

Still to do here: a pad's button pictures in the prompts.

**Ways in (2026-12-23).** `md-app/web/access-check.cjs` walks these in headless Chrome.
- *Loading:* the menu opens once the card art, the UI art and the fonts are in; the rooms are decoded behind it, a picture
  or so a frame, and a run started sooner waits for them on the loading screen (`App::run_waits`), so play still loads
  nothing. The bench and the room viewer wait as before.
- *Gamepad:* `pad.rs` (gilrs, native and web) reads the pad with the TypeScript's dead zone and repeat; `shell/steer.rs` moves
  the focus, which now stays on its card when others leave the board. The bumpers go between the board and the tools.
- *Chinese:* `md-ui/fonts/noto-sans-sc.otf`, the catalog's characters of Noto Sans CJK SC (OFL), fetched only for Chinese; a
  test names any character the catalog gains, and `subset-zh.sh` cuts it again.
- *Screen readers:* `shell/speak.rs` lists the screen from what md-ui wrote on it (`Ui::said`) and `Shell::hits`; `access.rs`
  gives the list to AccessKit, or on the web to invisible elements over the canvas. A face-down card is only its place.

### 2.5 Audio

- `kira` (MIT/Apache) natively and on the web (it plays through Web Audio there), or `cpal` + our own mixer if
  kira's web start-up is too slow. The rules in AGENTS.md rule 1 hold: the realm's loop or the day's piece on the
  music bus, crossfades between realms, the Fever duck, everything preloaded with the run.
- The day's music (`daily-music-composer.ts`) is pure: it ports to Rust like the rules, with its own parity test
  (same notes for the same install key and date).
- No AI-generated music or sound (owner, 2026-12-18).

**Started (2026-12-21): `rust/md-audio`.**
- `composer.rs` is `daily-music-composer.ts` note for note, on md-core's `rng`. `rust/parity/audio.sh` records 40
  install keys x 25 dates (1000 salts) x 6 pieces from the TS (`rust/parity/record-daily-music.ts`, every number as its IEEE bits)
  and `tests/composer_parity.rs` composes them again: 6000 pieces, 2,557,675 notes, all identical. Its red check
  (`--features break-parity`, one constant off by one ulp) fails it.
- `director.rs` is the music bus with no audio in it, on an explicit clock: the track key (`musicTrackKey`), the day's
  piece ahead of the loop, `master x clamp(music x layer x fever x gap)`, the 1200 ms crossfade between run-family
  tracks (also mid-fade, and back), the Fever duck (0.6 for 900 ms, once per event), the resolution-gap duck, pause /
  suppress / hidden, and "nothing streams" (a key with nothing preloaded is silent and recorded).
  `tests/music_rules.rs` holds AGENTS.md rule 1 on it.
- `mixer.rs` is kira 0.12 on top of it: a music bus and a cue bus, every shipped track and cue (`assets.rs`, read in
  place from `src/renderer/assets/audio`) decoded into memory by `preload`, none after. kira runs without default
  features: no cpal unless the `device` feature is on (tests use kira's `MockBackend`, so no device is opened), no
  symphonia (MPL-2.0); Ogg Vorbis is decoded by lewton (MIT/Apache). kira itself pulls in `triple_buffer` (MPL-2.0).
- `daily_render.rs` and `finish.rs` (2026-12-23) are `dailyMusicRender.ts` and `dailyMusicFinish.ts`: the piece's notes
  to a stereo loop, which `add_daily_piece` plays. `webaudio.rs` holds the nodes they are built from (wavetable
  oscillators, parameter ramps, biquads, the panner, the compressor), written to do what Chrome does. A piece takes
  0.5 to 1.2 s on one core of the busy VM (`opt-level` 3).
- **Proof of the renderer.** `rust/parity/render-audio.mts` runs the TS code in headless Chrome on `OfflineAudioContext`
  (muted, no device) and saves the raw takes and the finished loops. *Identical:* the finish, given Chrome's takes (25
  WAVs byte for byte; the twelve whole loops also as floats before the WAV). *Compared, not identical:* the synthesis. The
  limits (`tests/support/mod.rs`) were committed before the first comparison: residual under -40 dB, loudness within
  0.1 LU, third-octave bands within 0.5 dB (1 dB for quiet ones), 99% of onsets within 2 ms, no step at the seam, length
  exact. Measured on two days' pieces and 13 single voices: residual -67 dB or lower (whole pieces -79 dB or lower), loudness
  within 0.0005 LU, bands within 0.002 dB, every onset found. Two red checks (a filter's Q read wrongly, the
  room's feedback off by 1e-7) fail their tests, and a render late by the compressor's 6 ms or 3% too loud is caught.
  Six more days (36 pieces, 2026-12-23) were run once and pass, the worst residual -78.8 dB. The way onsets are matched
  was changed after the first comparison, not its limits: one rise of 76, right on the detector's threshold, was counted
  in one of two renders that agree to -80 dB. An onset now counts when the other render rises as much (within 0.5 dB)
  within 2 ms; the render 6 ms late still scores 0%. The reference is Playwright's Chromium 143.
- `cues/` (2026-12-23) is the sound effects. `Sfx` (`game_sfx.rs`, `ui_sfx.rs`, `combo_voicing.rs`, `musical_scale.rs`)
  decides what a moment plays on a clock it is told: which recording or tone, pitch, gain, the voice it takes the place
  of, what is queued. `render.rs` makes a voice sound; `realm_bed.rs` is the realm's noise bed, off as in the TS.
- **Proof of the effects.** *Identical:* the decisions. 12,000 calls of 23 kinds (real soak turns, turns made at random,
  every recording in memory, none, and half) are recorded on a stand-in AudioContext, and `Sfx` starts and cuts the same
  27,000 voices with every ramp's value and time the same double; so does the bed over 2,000 calls. The one number held to
  1e-12 instead is the gain a stolen realm voice fades from. *Compared:* the sound, with the music's tolerances: 144
  renders of single cues and 5 beds, residual -59 dB or lower (most synthesised ones under -90 dB), level within 0.004 dB.
- **Two differences from Chrome, on purpose.** Its decoder keeps the padding at a Vorbis file's end, so 37 of the 58
  recordings are up to 20 ms longer there and fade that much later; played at the files' own lengths the cues stay within
  0.03 dB in level and 0.13 dB in any band, but the residual of one fade (the burnout's) is only -31 dB. And a realm
  voice stolen before Chrome has rendered any of it reports a gain of 1, so it fades from full level: a 15 ms pop when
  more than 16 start at one moment. Here it fades from the level it has.
- `adaptive.rs` (2026-12-23) is `resolveAdaptiveMusicState` and `feverDuckEventId`; `game_music` puts them together with
  the settings and the ducks as `App.tsx` does, into the director's input. *Identical* on 1,322 recorded states: every
  view with every run status, and every turn of three real runs. It reads the Fever duck off the run's gameplay journal,
  which md-core does not write; the game reads the turn's own event instead (below).
- The mixer plays what `Sfx` decides on the cue bus (`Mixer::effect`), each voice made while it sounds. The effects' volume
  (`Mixer::set_effects_volume`) is each cue's own level, not a gain on the bus: the TS drops a cue at next to no volume,
  or silences the others with it, so the decision has to see the volume. The recordings are brought to 48 kHz when they
  are loaded.
- **The game plays it (2026-12-23): `md-app/src/sound.rs`.** It owns the mixer; the shell tells it what is pressed and
  calls it once a frame, and `Game` keeps a `Moment` (the command, the run before it, the reducer's events) for each change
  to the run. `cues.rs` says which effect a moment plays, after the TypeScript's callers. One frame is one `effect` call.
  - *Loading:* the loading screen fetches the Ogg files as bytes (`assets::sound_files`; `web/copy-sounds.sh` copies them,
    5.5 MB) beside the GPU step and the art, and decodes them on threads (lewton) or with the browser's `decodeAudioData`.
    A missing sound is logged and the game goes on.
  - *The day's pieces* are made from the moment the menu is up: on threads natively, in two Web Workers on the web
    (`web/day-worker.js`, the same compiled wasm; no cross-origin isolation needed). A run waits for them behind a
    loading picture, 12 s at most.
  - *Slow voices:* `VoiceStream` makes a voice while it sounds: in kira's callback natively (`player.rs`), up to
    250 ms ahead in 50 ms pieces on the web. Starting one is short work.
  - *The web does not use kira's backend.* It mixes on the main thread with two 43 ms buffers, so a long frame is a
    gap in the music. `web_audio.rs` plays loops as `AudioBufferSourceNode`s, which the browser mixes on its own thread.
    `player.rs`'s `Player` is what the two have in common.
  - The audio context is made at the first press; a hidden page pauses the music. Volumes: `sound.set(key, value)` with
    the save's keys (`masterVolume`, `musicVolume`, `sfxVolume`, `dailyMusicEnabled`).
  - *Fever duck:* no journal is needed; the last `board.turn_resolved` event of the reducer is read (`fever_break`).
  - `md-app/tests/sound.rs` plays the real shell on kira's mock backend, and fails if a sound file is not copied.
  - Natively the real device needs `--features device`; without it the game is silent, so no test run makes a sound.
- Not wired: the chain-opportunity beat (it needs the board's trait hints), the intro sting and the copy sound (no such
  screens yet). Still to do: comparing the streamed voices with Chrome's renders again (`rust/parity/audio.sh`), the
  longest frame with sound on the web, the native install key for today's music (`platform::music_key` makes a new one
  each launch), listening to it, and a run of the `device` feature on real hardware (Windows, the tablet). `webaudio.rs` follows
  Chromium's code and carries its BSD notice: `scripts/third-party-notices.mjs` must list it before a Rust build ships.

### 2.6 Saves

- **Keep the current save format.** `SaveData` (`save-data.ts`, `SAVE_SCHEMA_VERSION`) is JSON; `md-platform`
  reads and writes the same JSON with `serde`, through a port of `normalizeUnknownSaveData` (the boundary that
  tolerates old and damaged saves). A player's Steam Cloud save and web save carry over with no migration step.
- A parity test loads every save fixture the TS tests use and checks the normalized result is equal.
- Natively the file lives where Electron's does today, so Steam Cloud's Auto-Cloud rows (`STEAM_CLOUD_SETUP.md`)
  stay valid. On the web, `localStorage`/IndexedDB under the same keys.

**Done (2026-12-21, `rust/md-platform`).**
- `normalize.rs` ports `normalizeUnknownSaveData`, `normalizeUnknownSaveDataOrThrow` (what both TS loaders call) and
  every sub-normalizer it reaches: settings and key bindings, the run summary with its contract flags, the run
  history, the Descent, replay, daily and weekly records, challenges, kits, kit marks, the playtest records and
  answers, cosmetics, relic bans, the unlock tags and the migration gate. It works on `serde_json::Value` line for
  line, so absent, `null` and `false` stay apart and every output object has the TS's key order (including
  `DEFAULT_SETTINGS`' own order on a save that never went through the normalizer).
- `journal_schema.rs` interprets the zod schemas of the gameplay journals with zod 4's semantics (strict objects,
  defaults on absent only, `.int()` as a safe integer, exact tuples, UTF-16 lengths, schema key order).
- `js_date.rs` ports V8's `Date.parse` whole (the ISO form and the legacy fallback that accepts "hello 1"), because a
  run-history row is kept only when its date parses. `js.rs` holds the rest of the JS semantics: one `f64` number
  type, `Math.round`, UTF-16 `length`/`slice`, JS whitespace for `trim` and `\s`, `JSON.stringify`'s text.
- `model.rs` types `SaveData` with serde: every number a `JsNum` (`f64`), optional fields `Option` (absent when
  `None`), absent-or-`null` fields a `Field`, unknown fields in a flattened `rest`, field order the TS's.
- `machine_local.rs` and `platform.rs`: the `SaveStorage` trait; `NativeSaveStore` writes Electron's two files
  (`<app data>/Memory Dungeon/memory-dungeon-save.json` as `{"saveData": ...}` tab-indented without the
  machine-local settings, and `memory-dungeon-machine-local.json`), migrates a pre-SR-A7 file as
  `migrateMachineLocalState` does and quarantines an unreadable file as `save-recovery.ts` does; `WebSaveStore`
  keeps the save under `memory-dungeon-save-data` (unreadable copies under `memory-dungeon-save-data.unreadable.<time>`,
  three kept) over a `KeyValueStorage` trait, with an in-memory store for tests.
- **Proof** (`rust/parity/save-run.sh`): a vitest run of the 23 test files that call the save boundary, with its
  exports wrapped (`save-capture.vitest.config.mts`: both save normalizers, `normalizeSaveData`, the overlay,
  `normalizeUnknownSettings` and its OrThrow, `normalizeRunSummary`), captures every value the tests hand them
  (674 calls, 383 distinct inputs; 63 calls passed `undefined`, recorded once as `null`; settings and run
  summaries are also replayed inside a save). `record-saves.ts` adds the repo's save file and 3,790 generated saves:
  a save that reaches every optional branch, schema versions 0 to 12 and odd ones, one-field damage at every path
  (short, multi-byte, emoji and over-long strings among the damage), over-limit lists, key-binding clashes, JS
  whitespace and UTF-16 edge strings, 131 date strings, day and week keys, 400 saves of random full-precision doubles,
  duplicate keys, and the journals: real entries from a soak run plus **every one of the 29 command and 32 event
  variants** sampled from the zod schemas themselves at their bounds, each field then broken in turn. All 4,174 run
  through the TS. `save-parity` checks, per case, the normalized value (keys in order, numbers as f64), its
  `JSON.stringify` text byte for byte, the OrThrow refusal and its message, the desktop file's text byte for byte, and
  that the TS-written text loads into the typed `SaveData` and writes back the same text. Also 1,071
  `normalizeUnknownSettings` inputs (text and OrThrow), 272 `overlayMachineLocalSettings` cases, 131 `Date.parse`
  values (exact) and the id lists. A red check breaks one constant and expects failures.
- Result: **4,171 of 4,174 cases identical on every check, 0 differ**; settings 1,071/1,071, overlay 272/272, dates
  131/131, catalog equal. Two number details it took to get there: serde_json needs `float_roundtrip` to read every
  double as `JSON.parse` does (without it some 17-digit doubles came back one ulp off), and printing a double takes
  ECMAScript's even digit when two shortest forms tie (`js::number_to_string`).
- The 3 others cannot be represented in Rust and are counted apart, never as matched: a JSON number past f64
  (`1e999`, which `JSON.parse` reads as `Infinity` and serde_json refuses) and two lone UTF-16 surrogates (a `\ud83d`
  escape in the input, and a session id whose `slice(0, 64)` cuts an emoji in half; a playtest note clipped by
  `slice(0, 280)` can do the same). JSON.stringify writes a lone surrogate as a `\udXXX` escape, which serde_json
  refuses outright, so the Rust loaders (`js::parse_json_text`) read each lone surrogate escape as U+FFFD rather than
  setting the whole save aside as unreadable: the save loads, with that half character replaced.
- What the corpus cannot see: inputs were captured as JSON, so a test value holding `NaN`, `Infinity` or a key set
  to `undefined` reached the corpus as `null` or without that key; sub-normalizers that tests call directly but are
  not exported are checked only through the save that reaches them.
- Known limits: `Date.parse` reads an offset-less time as UTC, where JS uses the machine's zone; that changes the
  answer only within a day of the year-275760 edge. The wasm binding of `WebSaveStore` to `window.localStorage`
  is not written yet (section 5). `float_roundtrip` is a feature of the workspace's one serde_json, so a build of the
  whole workspace parses floats that way in md-core and md-parity too (more exact, never less).

### 2.7 Steam and Electron

- The Steam build becomes a native Rust binary (Windows, Linux/Deck; macOS later). `steamworks-rs`
  (MIT/Apache) replaces `steamworks.js` for achievements, leaderboards, cloud and overlay.
- Electron is retired once the native build passes the packaged smoke test (`docs/qa/steam-package-smoke.md`).
  Until then, an intermediate option costs little: Electron can host the wasm build unchanged, since it runs the
  web build today.
- The Android TWA keeps wrapping the web build.
- **Written (2026-12-23), not yet run against a Steam client.** `md-platform/src/steam_rules.rs` holds what the game
  tells Steam (API names, stats, boards and who may rank, rich presence); `steam.rs`, behind the `steam` feature, says it
  through `steamworks-rs`; a build without the feature gets `steam_absent.rs`, the same calls doing nothing. `md-app`
  connects before the window opens (`steam.rs`) and hands the connection to the player's `Keeper`: unlocks as they come
  and the profile's held ones at each start, stats and boards when a run ends, presence and the overlay each frame (the
  overlay puts the run down). The day's and the week's counted attempts post to their own boards, and the place Steam gives is kept in
  the profile. A run with seen-card marks on posts nowhere. Steam
  Cloud needs no code beyond the file's place: a `packaged` build saves in `Memory Dungeon`, the folder it syncs.
- Not ported: Steam's floating keyboard (the Rust game has no text field yet), the demo flavour (it has no content
  lock), and the notice on screen when an unlock did not reach Steam (it is logged). No screen draws a leaderboard yet;
  `Steam::board` has the rows for one.
- **Packaging:** `node rust/package.mjs [linux|windows]` builds the release and lays out the depot folder: binary,
  `assets/`, Steam's library, `THIRD_PARTY_NOTICES.md` (`rust/third-party-notices.mjs`, which refuses a crate whose
  licence is not a free one; `triple_buffer`, MPL-2.0, comes with kira and is let in by name). It uploads nothing.
  Windows is cross-built with mingw. Measured 2026-12-23: 35.5 MB for Linux (needs glibc 2.35), 33.8 MB for Windows
  (never started: Wine here is 32-bit). Steam's library asks for a relaunch even with no Steam installed, so on Linux
  the game first looks for one; Windows is to be checked.

### 2.8 CSP and the web deploy

- Today's CSP has `script-src 'self'` (`content-security-policy.ts`). Instantiating wasm needs
  `'wasm-unsafe-eval'` added to `script-src` (not `'unsafe-eval'`). That is the only CSP change.
- Single-threaded wasm: no COOP/COEP headers, no `SharedArrayBuffer`, nothing changes on Cloudflare. Threads
  stay off unless the owner accepts those headers *(study, owner decision 5)*.
- The wasm is served pre-compressed (brotli) from the same static assets; `WebAssembly.instantiateStreaming`.

## 3. Phases and exit criteria

| Phase | What | Exit criterion |
|---|---|---|
| **1. Rules core** (started) | Port `src/shared` rules to `md-core`, core loop first (board, flips, matches, misses, miss bank, floor clear, store stop), then widen mechanic by mechanic in the order the corpus uses them. | The parity harness (section 4) is green on the whole corpus in both modes: every soak player for 200 seeds to the run's end, and every test-hall walk. Zero `unsupported`. |
| **2. Tools on the Rust core** | wasm bindings for Node; the soak, lab and hall run on `md-core` with the TS run as the oracle beside them; a gate step runs the parity harness. | `yarn soak` and `yarn lab` give identical reports on either core; the gate's parity step is green for a release cycle. |
| **3. Renderer** | First, the empty-window size and start-up of wgpu, Bevy and macroquad on the web and the tablet (section 1.1). Then `md-render` + `md-app`: board, rooms, effects, the pixel style, at today's quality on phone viewports (390x844, 844x390 at DPR 3). | Playtest screenshots side by side with the TS build for every transition in `e2e/playtest.spec.ts`; frame time at least as good as TS at 16, 65 and 1024 pairs on the 3090 and on the tablet. |
| **4. UI, text, audio** | `md-ui`, `md-audio`, the seven locales, AccessKit/DOM mirror, settings. | Every screen reachable, every catalog key shown, screen reader walk-through of a floor, audio rules of AGENTS.md rule 1 tested. |
| **5. Platform** | Saves (same JSON), Steam via steamworks-rs, web storage, CSP. | A save written by the TS build loads in Rust and back; the packaged smoke test passes on the native build; achievements and cloud round-trip on a Steam beta branch. |
| **6. Switch** | Web deploy of the wasm build on the test deployment, then production; Steam beta branch, then default. | A full release cycle on the beta branches with no parity or crash regressions; the owner signs off. Then the TS rules are retired module by module. |

### 3.1 Phase 3 status (2026-12-21): the vertical slice

`rust/md-render` (wgpu) and `rust/md-app` (winit) play a floor driven only by md-core: a run from a seed
(`create_run`), the memorize phase (the host counts `memorizeRemainingMs` down, then sends `Study`; a tap sends it
early), cards turned by mouse or touch (`Flip`, hit-tested on the laid-out card rectangles), matches and misses (the
host counts `resolveRemainingMs`, then sends `Resolve`), the miss bank in the run bar (pips: held of cap, from
`missBank`), sticky fingers' blocked card (amber rim), and the floor clear into the next floor (`Descend`). A refused
action shows "NOT PORTED YET: <feature>" and leaves the run as it was.

- **Board:** one instanced draw (`CardInstance`, 48 bytes, four vertices each, triangle strip), over a 2048 x 2048
  card atlas baked once from the repo's art by `bake-atlas` (`md-render/src/bin`): the painted back, the face frame
  and the 65 face panels the game deals, with 8-texel gutters and a box-filtered mip chain built at load. The panel a
  card shows and where it sits are the TS rules (`weightedFacePanelPool`, `resolveCardIllustrationUrl`,
  `responsiveBoardColumns`, `getTileTransform`'s stagger and jitter), unit-tested against values from Node.
- **HUD:** quads and the public-domain 8x8 font (`font8x8`) in one more instanced draw; no text shaping yet.
- **Loading screen:** the device, then both pipelines built and warmed by an offscreen draw, then the atlas fetched,
  decoded and uploaded; play starts after.
- **Builds:** native (`cargo build --release -p md-app`; Vulkan or GL) and web (`rust/md-app/web/build.sh`:
  `cargo rustc --crate-type cdylib` for wasm32, `wasm-bindgen --target web`, a static `index.html`).
- **Proof of play:** a test player (then `--autoplay=slice`, since 2026-12-23 `--autoplay=tour`, section 2.4) taps through the same hit-test path,
  makes one deliberate miss and plays floor 1 to its clear and into floor 2, printing `SHOT <name>` at six moments;
  `md-app/xvfb-play.sh` (native, Xvfb + `import`) and `md-app/web/headless.cjs` (headless Chrome, Playwright)
  screenshot them. `--require-gpu=3090` refuses any other adapter, software ones included.

**The cards (2026-12-23)** replaced the board draw above. A card is its body and one quad per marking, all in one
instanced draw (`md-render/src/cards`, 76 bytes a quad), uploaded only when it changed. What a card shows is pure
(`md-app/src/cards/look.rs`), read through a port of `player-visible-board.ts` (`visible.rs`), so a back tells nothing
that sets its pair apart. Tests read `contracts.ts`: a new `Tile` or `BoardState` field fails until it has a mark or a
reason. The marks are the TypeScript painters' own drawings, recorded (`bake-marks.mts`) and baked (`bake-cards`).
The board also gives the run the column count it is drawn with, so the rules' neighbours are the ones on screen.

- **Seen** *(the gallery, `?marks=1`, 1280 x 800, WebGL2 / ANGLE D3D12, RTX 3090, beside the TypeScript board)*:
  element backs and rims, charge, mask, opposite, frost, snow, vines, bloom, fuse, rime, seeds, triples, sequences,
  footprint, sticky lock, pin, seen, ward, bounty, anchor, traits, pickups, turncoat, hourglass, wanderer, sleeper, wild,
  edition, lit faces.
- **Compiled and unit-tested in part, not looked at:** the Colossus, the Fold's wall, layers, the Spiral, the Zone's
  blue edge, held seeds (`props.rs`); the lit flip, glides, deal, flinch, waves, bursts and the meteor (`motion.rs`);
  the combo's fire and Fever (`fire.rs`); a phone's size. The frame time has not been measured since.
- **Different on purpose:** a turned Turncoat and Hourglass show their marks, as the TypeScript comments say, though
  its board never draws them; Wanderers and Sleepers wear a small badge, where TypeScript only has the legend.
- **Left:** the previews of what a trait will do, an element cast's flight, hover and focus on a card, the Colossus's
  card of numbers in the HUD, and Settings' switch for seen cards (`?seen=1` until then).

Seen running (seed 1; screenshots in `D:\agent-work\memory-dungeon\2026-12-21-rust-render\`) *(measured)*:

| Run | Adapter | Result |
|---|---|---|
| Web, headless Chrome (`web-slice/`) | wgpu GL backend on WebGL2: ANGLE, D3D12, RTX 3090 (WebGPU was not offered headless) | Floor 1 (4 pairs) cleared with one miss (bank 3 to 2 of 4), into floor 2 (6 pairs, bank 3 of 5) |
| Native, Xvfb (`native-slice/`) | wgpu GL backend on Mesa's d3d12 driver (`GALLIUM_DRIVER=d3d12`): D3D12, RTX 3090 | The same play, step for step, to the same floor-2 state |
| Native, Vulkan through Dozen (`gpu-vulkan`) | none: wgpu reported no Vulkan adapter for the Xvfb window's surface | refused at start (no software fallback) |

Frame cost: `--bench=N` / `?bench=N` deals N pairs with md-core's `createTiles` on floor 1, matches a pair about
every second and reports, per frame at 1280 x 800: the CPU time of the frame's own work (test player and md-core,
instance build and upload, encoding, submit), the part of it spent in the rules, and the time in acquire + present
*(measured, one run each, the VM's load average about 37, all on the RTX 3090; ms)*:

| Board | Path | Work p50 | Work p95 | Rules p50 / p95 / max | Present p50 | Frame interval p50 |
|---|---|---|---|---|---|---|
| 16 pairs (32 cards) | Web, WebGL2 / ANGLE D3D12 | 4.0 | 61.6 | 0.0 / 21 / 178 | 0.3 | 177 |
| 1024 pairs (2048 cards) | Web, WebGL2 / ANGLE D3D12 | 12.4 | 568 | 0.4 / 546 / 877 | 0.4 | 197 |
| 16 pairs | Native, GL / Mesa d3d12 on Xvfb | 30.2 | 177 | 0.02 / 2.4 / 32 | 61.5 | 111 |
| 1024 pairs | Native, GL / Mesa d3d12 on Xvfb | 30.1 | 502 | 0.4 / 481 / 813 | 47.5 | 83 |

What these say, and what they do not:
- **The draw is not the cost.** Going from 32 to 2048 cards moves the median frame work from 4.0 to 12.4 ms on the
  web and not at all natively; the board stays one draw call.
- **The turn was, on big boards; fixed 2026-12-23.** A turn on a 2048-card floor cost 0.5 to 0.9 s there. Profiled
  (callgrind, `cargo run --release -p md-core --example turn_cost`): it was md-core's resolve, not the clone of the run;
  two fifths went on copying every card's untyped fields for each rule's new board, and a third on
  `reconcile_realm_holds`, which searched lists pair by pair. Cards now share those fields until one is written
  (`TileRest`), and the hold check looks up by id and stops at once when nothing is held. On one machine, before and
  after, 2048 cards: a miss 73 to 8-10 ms, a match 45 to 4-6 ms (fastest of 10). The table above is from before.
- **The native path measured here is not a game path.** On Xvfb, Mesa's d3d12 GL driver spends 30 ms in submit and
  about 50 ms in present even for 32 cards, the same at 2048; most likely the frame is read back and copied through
  the X server (not profiled).
  Native numbers need a real display: Windows D3D12/Vulkan or a Linux desktop.
- Headless Chrome on the loaded VM runs rAF at about 5 frames a second, so the interval column is the harness, not
  the game; WebGPU was not offered headless, so the web numbers are wgpu's WebGL2 backend.
- Not the Phase 3 exit's numbers: the TS build was not measured beside it, nor the tablet.

**The painted rooms (2026-12-23).** `md-render/src/rooms`, in two halves kept apart:
- *The simulation* (`frame`, `life`, `weather`, `gold`, `ambient`, `clock`; no GPU): a run's room, its combo depth and a
  clock in, a list of draws out, the same list `composeGameplayScene` makes. All five realms and the three act bosses'
  rooms: base, lights, flipbooks, live warps, life, weather, lightning, the drifting embers, the boss events, the
  crossfade, the miss dim, the frost freeze, peril, and gold that falls, bounces, lies and piles. The only thing an act
  chooses is its boss's room; "depth" is `comboDepth`, as in the TypeScript.
- *The painter* (`pack`, `gpu`, `rooms.wgsl`): blends the sRGB-encoded values in an offscreen picture as the 2D canvas
  does, then lays it on the page under the ink of `.stageBackdrop`. `bake-rooms` packs the repo's own webp files
  unchanged (`rooms.pack`, 4.6 MB). Every pipeline is run once and every room uploaded on the loading screen.
- *Checks* (`rust/parity/rooms.sh`): 720 frames recorded from the TypeScript (8 rooms, 5 depths, 3 tiers, 6 moments)
  compared draw for draw to 1e-7, with a red check, and the tests of AGENTS.md rules 2 to 4 for every room (present,
  more of it deeper, halved on `lean`, none when `still`, what falls lands, gold lands and lies).
- *Seen* on the RTX 3090 (native GL through Mesa d3d12, and WebGL2 in headless Chrome), each realm at depth 0 and 6 and
  the boss rooms, at 1280 x 800 and 390 x 844, beside the TypeScript's own painter at the same moments: mean
  difference 0.7 to 1.5 of 255. Rust is 0.1 to 0.5 brighter in every room, more when deep; why was not isolated. The
  largest is the storm (0.4% of pixels off by 24 or more): the edges of rain strokes, and where two drops cross (Rust
  adds both, the canvas fills one path). Those TypeScript pictures leave the chemistry out. `md-app --room=ember:0,storm+warden:6` shows them (`md-app/src/rooms.rs`); `md-app/rooms-shots.sh` and
  `parity/rooms-shots.mjs` take the pictures.
- *Cost:* 292 MB of textures for all eight rooms, uncompressed; decoding them took about 4.6 s of the web loading
  screen on the loaded VM and 1.4 to 1.8 s natively. On the 16-pair web bench
  (two runs each, load average about 30) the room took the frame's own CPU work from 0.6 and 0.8 ms to 0.8 and 1.1 ms
  at the median, with the frame interval still 16.7 ms. The GPU's time and a phone were not measured.
- *Tested but not looked at:* the crossfade, the boss events, the miss dim, the freeze, peril. *Only compiled:* WebGPU,
  Vulkan, and the halved textures for a device that stops below 4096.
- *Kept from the TypeScript though it looks wrong:* gold already lying in the Drowned Vault when a run is restored is
  drawn standing at the surface, not sunk (`goldCoinDraws` sinks only a coin whose age is finite). Fix it in both.

**Remaining for Phase 3:**
- The rest of the painted rooms (above): the dungeon ring, the shop and the void, the chemistry's tints, what breaking
  cards spill, the ladder's shade and the combo aura over the room; fewer megabytes on a phone;
  a coarse pointer on a wide screen does not pick `lean` yet.
- The card atlas has no transparent corners: over a lit room every card shows on a dark rectangle.
- The pixel-art style (`feat/pixel-art-style`): its shaders to WGSL, the powder sim in Rust, the sprites as assets.
- Card effects: the 3D tilt and flip with lighting (normal and roughness maps), the match pop, shatter, the miss
  flinch, the combo and Fever feedback, particles, the floor-clear and descent transitions.
- Every card face the TS game draws: per-symbol art, suits, traits, mutator marks (frost, vines, masks, sticky,
  spotlight, lantern), the wild card, findables; the dock (tools, powers, store stop) and their targeting.
- Phone viewports (390 x 844, 844 x 390 at DPR 3), the render scale and pixel budget, the `lean` and `still` tiers.
- A compressed atlas (the PNG is 5.5 MB; KTX2/Basis or WebP decoded by the browser) and per-look baking.
- Native frame times on a real display (Windows D3D12/Vulkan, a Linux desktop): Xvfb's copy path dominates here.
- WebGPU in a headed browser and Vulkan/DX12 natively on Windows, measured; start-up on the RT7 tablet.
- The exit's side-by-side screenshots against `e2e/playtest.spec.ts` and frame times against TS at 16, 65 and 1024 pairs.

Phases 3 to 5 can run in parallel once Phase 2 is done; Phase 1 is the long pole, since the rules closure of the
core loop alone is about 300 files and 49k lines of TypeScript *(measured: the import closure of
`gameplay-core.ts`, `game.ts` and `run-store-rules.ts`)*.

**In the game (2026-12-23).** The rooms are drawn behind md-ui's run screen; Reduce Motion holds them still. The cards
are cut to their own rounded outline in the shader, since their art has no transparency. Decoding the eight rooms on the
loading screen brought the web build's start from 1.3 to 4.4 s on the busy VM (one run, with the picture decoders built
for speed; 7 to 8.5 s without). Loading them behind the menu would win that back.

## 4. How parity is proved

**The corpus.** Traces recorded from the TypeScript rules by `rust/parity/record.ts`:
- the soak players (`SOAK_PLAYERS` in `run-soak.ts`: careful, average, sloppy, wild, ...) over a range of seeds,
  each action captured through the soak's `observe` hook as `{action, before, after}`;
- the test-hall walks (`TEST_HALL_ROOMS`, at their own seed and at `TEST_HALL_RESEEDS`).

Each step is turned into an md-core command by reading the before/after states (which card turned, what was
bought), since the soak's action strings do not carry the target.

**Two modes, both reported.**
- **Free run:** md-core creates the run from the seed and plays the whole action list; it stops at the first
  action whose state differs. This is the only mode that proves "same seed, same game" end to end.
- **Step-wise:** md-core is handed the TS state before each action, applies that one action and compares with
  the TS state after it. One gap then does not hide everything behind it, so it gives the per-action and
  per-mechanic table.

**What is compared.** The whole TS run state, minus a short named ignore list (today only the command and event
journals; the timers are compared, since the rules set them). Fields md-core does not model are carried through untouched, so if TS changed one, it shows
up as a difference: nothing passes by not being looked at.

**Fail closed.** An action or a live feature md-core has not ported (a mutator, a relic, a trait, a power) returns
`Unsupported(feature)`. The report counts matched, differed and unsupported separately, per action kind and per
feature, and never counts unsupported as matched.

**The harness goes red.** A test breaks one rule constant on purpose and checks the harness reports the
difference.

One command runs it all: `rust/parity/run.sh` (records the corpus with tsx, then runs `md-parity`).

**Live, on both cores (Phase 2).** `rust/md-wasm` is md-core for JavaScript (a JSON-string boundary:
`createRun`, `apply`; built by `rust/parity/build-wasm.sh`, 2.0 MB, 610 KB gzip). `rust/parity/soak-dual.ts`
plays `soakRun` on the TS rules and every step again on md-core from the same state, checked as it is played:
no trace files, split over processes with `--shard=i/n`. The whole soak at 200 seeds x every player is this
command, not a recording of 400 MB replayed afterwards. The recorded corpus stays for the red check and the
per-mechanic report. Sign-off for Phase 1 (2026-12-21, before the last two weather fixes): careful, sloppy and
banning green on all 200 seeds to the run's end on the final build; the other five were green on the build before
it except for the realm-weather cases those fixes match.

**Commands (Phase 2).** `md-core/src/gameplay_core.rs` is `reduceGameplayCommand`: a command in, the run after it, the
command as the schema read it, the events and whether it was accepted out (`reduceCommand` in md-wasm). It is what the
lab, the renderer and the journal drive. `rust/parity/commands-dual.ts` sends every command type, at cards it may and may
not be aimed at, and malformed commands, to both reducers at the states a soak passes through and before each step of
the test hall's scripts; the events compare whole, their English text included. The event text is English only: other
languages come with md-ui, from the same message catalog. `rust/parity/gate.sh` runs all of the rules' checks in one
command, red checks included; it is not in the repo's own gate, which has no Rust toolchain.

## 5. Parity status

Rules: see [STATUS.md](STATUS.md), regenerated by `rust/parity/run.sh --report`.

Saves (`rust/parity/save-run.sh`, 2026-12-22): **4,171 of 4,174 recorded saves normalize identically** (383 from
the TS tests, 1 save file, 3,787 generated, every journal variant among them; 0 differ; 3 cannot be represented in
Rust: a number past f64 and two lone surrogates, which the loaders read as U+FFFD, section 2.6), and every TS-written
save round-trips through the typed `SaveData` to the same text. `normalizeUnknownSettings` 1,071/1,071,
`overlayMachineLocalSettings` 272/272, `Date.parse` 131/131, the id lists equal, the red check goes red.

Phase 5 still lacks: the CSP change for wasm (section 2.8), and the packaged smoke test and a Steam beta-branch round
trip of achievements and cloud (the phase's exit criteria). Steam (section 2.7) and the save-file guard
(`md-platform/src/save_guard.rs`, `save-file-guard.ts`) are written since 2026-12-23.

Connected to the app (2026-12-23, `md-platform/src/progress.rs`, `md-app/src/keeper.rs`): the profile loads and is
stored natively and in `localStorage`, a run put down waits on the menu under Continue, and what a run writes into the
profile matches `applyResolvedRun` step for step (`rust/parity/progress-dual.mts`). `web/persist-check.cjs` reloads the
web build mid-run.

Starting a run (2026-12-23, `md-platform/src/run_start.rs`, `share_key.rs`, `trials.rs`; `md-app/src/run_setup.rs` for the
screens): the setup sheet's run, a shared table, a pasted key, today's descent, the week's trial and the authored
challenges, and Play again from each, equal to the TypeScript start plan's (`rust/parity/start-dual.mts`). The screens that
ask for them are not built, and the test pace is still refused.

**How a run ends (2026-12-23):** the Warden felled opens a sheet: take the win, which ends the run, or go on into
Endless. `rust/parity/run-end-dual.mts` compares both, the rows-only shuffle, and the Glass Crown and the fusions under
the rules that had them. The store does not sell fusions yet, so only a run that already holds one meets them.

From 2026-12-23 the owner's order is: write the rest first, then one long testing and fixing pass at the end.
Desktop comes first: mobile is dropped for now (phone and touch code only has to keep compiling). The look may become
2.5D where that helps.

## 6. Risks

- **Schedule.** The Steam launch ships the TS game; this plan does not compete with it for the release. The
  rewrite is a long project (the study estimated 40 to 80 person-weeks for a full rewrite).
- **Two implementations while porting.** Every rules change on `main` during the rewrite has to be ported too.
  The parity harness catches what is missed, as long as it records from the current `main`.
- **Floats.** Section 2.2. If a transcendental routine cannot be matched bit for bit, that rule changes in TS
  first, as one rules bump.
- **Accessibility and phones** are the two places a canvas-drawn game regresses most easily; both have exit
  criteria of their own.
