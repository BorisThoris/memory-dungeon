# Performance stack study (2026-12-16)

The owner asked: "We can switch everything to the most performant stack available and do a complete
rewrite. Doing wasm for web deploys in the end." This study measures today's build, names the
bottleneck and compares five candidate stacks. It includes one wasm spike measured side by side with
today's build. It recommends a path, and the owner decides.

**Short answer.** The bottleneck is not the language and not React:
- Shader programs are linked on first use in the middle of play.
- Card art is painted with 2D canvas on the main thread when a card changes.
- A few rules functions do quadratic work on big boards.

A Rust/wasm board and a TypeScript board doing the same job ran at the same speed, under 0.3 ms of
script per frame at 1024 pairs. The recommendation is candidate (a), keep TypeScript and fix the
measured hotspots, together with (e), an imperative instanced board renderer in TypeScript. A rewrite
would cost 10 to 40 times more and fix nothing these measurements found. If the owner still wants
wasm, the phased plan below moves the rules core first, behind a differential test against the
TypeScript rules.

## 1. How it was measured

- **Browser:** headless Chromium (Playwright 1.57's headless shell) in the WSL VM, run through `gpuq`,
  with `$(gpu-chromium-flags)` and `GALLIUM_DRIVER=d3d12`. Every run first read the WebGL renderer
  string and refused to measure unless it named the RTX 3090:
  `ANGLE (Microsoft Corporation, D3D12 (NVIDIA GeForce RTX 3090), OpenGL ES 3.1)`.
- **Frame time:** the rAF interval with `--disable-frame-rate-limit --disable-gpu-vsync`, so the number
  is what a frame costs, not the 16.7 ms vsync interval.
  - A probe page that only clears the canvas ran at p50 0.7 ms (shell) and 0.5 ms (new headless) this
    way. With the limit on it ran at 16.7 ms.
  - The game was measured in the same mode as the spike.
- **Build:** a production `vite build` made with `VITE_PERF_SEAM=1 VITE_SOURCEMAP=1`, written to
  `dist-e2e-perf`, served by `vite preview` on private port 5377.
  - The seam (`src/renderer/dev/perfSeam.ts`) is imported only behind that flag, so a shipping build
    does not contain it.
  - The seam deals a floor of any depth through the game's own `advanceToNextLevel`, without a miss
    bank, so the harness can miss freely. The harness then plays it with the store's own `pressTile`.
  - Settings: `graphicsQuality: high` (what the device classifier gives an RTX 3090), reduced motion
    **off**, 1280 x 800 (the Steam Deck's panel).
- **Harness:** `spikes/perf-study/measure.mjs`. Each board size gets three 5 s phases:
  1. idle;
  2. flips: one miss turn after another;
  3. cascade: one match after another, so the chain climbs and the pop fires.
  Runs were interleaved (`game, wasm, ts, three` in an order that rotates every run). Every sample
  records the load average it ran under.
- **Profiles:** CDP `Profiler` at 200 µs sampling. Every sample was mapped through the build's source
  maps to its original file (`spikes/perf-study/profileBuckets.mjs`). Hot native calls were traced
  back to the app code that called them (`callersOf.mjs`).
- **Rules in Node:** `spikes/perf-study/rules-bench.ts`, `board-digest.ts`.
- **Raw data:** `/mnt/d/agent-work/memory-dungeon/2026-12-16-perf-study/`. That holds the JSON results,
  `.cpuprofile` files, screenshots of every board, `summary.md`, `chunks.txt`, `board-digests.txt`
  and `determinism.txt`.

**The machine was not quiet.** The VM was restarted externally every 10 to 30 minutes during the study.
Its load average was 20 to 35 during the browser runs (16 cores, with CI and about 25 agent sessions
sharing them) and 40 to 60 during the Node rules benchmarks.
- Absolute milliseconds are therefore inflated, and the p95 and max columns are noisy.
- The conclusions rest on the medians across runs, on comparisons inside one interleaved run, and on
  the profiles' shares of main-thread time. The profiles are proportions and hold up better under load.

**Which board sizes matter.** The Descent is forty floors (rules 93). Its boards are 4 to 24 pairs
(`pair-curve.ts`). Bigger boards appear only past floor 60, in endless:

| Pairs | Floor |
|---|---|
| 64 | ~103 |
| 256 | ~163 |
| 1024 | ~222 |
| 4096 (the cap) | ~282 |

Most players will only ever see 24 pairs or fewer. So the 16-pair numbers matter most for the
product, and the 1024-pair numbers matter for the "it scales without end" promise.

## 2. Today's build: the numbers

### 2.1 Bundle

From `chunks.txt`, the JS in `assets/`:

| Chunk | Raw | gzip -9 | brotli |
|---|---|---|---|
| mainAfterLocale (app + rules) | 2279 KB | 796 KB | 665 KB |
| vendor-pixi | 832 KB | 240 KB | 192 KB |
| vendor-three | 708 KB | 183 KB | 148 KB |
| ScreenCalloutQueue | 313 KB | 99 KB | 83 KB |
| GameScreen | 193 KB | 66 KB | 56 KB |
| vendor-r3f | 165 KB | 53 KB | 46 KB |
| **all JS** | **4514 KB** | **1447 KB** | **1200 KB** |

Non-JS assets come to 29.4 MB: art, audio, fonts and textures. A cold boot decodes about 25.8 MB over
269 requests, because the run's assets are preloaded at boot (`preloadRunAssets.ts`). JS is about
4 MB of that. **The download is dominated by art and audio, not code.** A wasm rewrite would leave the
29 MB of assets as they are.

### 2.2 Cold load

Cold load is a fresh browser context with nothing cached, measured from navigation to an enabled
main-menu Play button.

| Run | DOMContentLoaded | First contentful paint | Menu interactive | Load average |
|---|---|---|---|---|
| 1 (first after a VM reboot, cold disk) | 13.4 s | 7.0 s | 71.6 s | 37 |
| 2 | 2.4 s | 2.0 s | 14.0 s | 35 |
| 3 | 0.66 s | 0.24 s | 32.4 s | 26 |

Three cold runs on a VM restarted minutes before, at load 26 to 37, ranged from 14 to 72 s. One run
made 109 requests against the others' 269. Treat the menu time as unreliable here; it needs a quiet
machine. What the runs agree on: the shell paints within 0.2 to 2 s, and then the menu waits on the run-asset preload: 25.8 MB decoded,
plus the day's music rendered at boot (`dailyMusicRender.ts`). That wait is where the seconds go. It is
an asset and pipeline question, and the language of the rules has no part in it.

### 2.3 Frame time by board size

Frame time is the rAF interval in ms, uncapped, given as p50 / p95 / max. The rows are three runs:
`game-r1`, then `inter#1` and `inter#2`, which were interleaved with the spike. The full table is in
`summary.md`.

| Pairs | Idle | Flips (misses) | Cascade (matches) |
|---|---|---|---|
| 16 | 75 / 244 / 289; 52 / 122 / 197; 23 / 47 / 95 | 48 / 183 / 479; 35 / 129 / 253; 27 / 76 / 193 | 348 / 3298 / 3298; 47 / 186 / 266; 29 / 96 / 187 |
| 65 | 4.2 / 17 / 64; 3.8 / 16 / 58; 3.2 / 15 / 66 | 2.7 / 9499 / 9499; 3.1 / 5234 / 5234; 5.0 / 22 / 2459 | 6.2 / 117 / 1257; 130 / 345 / 2208; 143 / 372 / 1179 |
| 323 | 18 / 374 / 2519; 14 / 47 / 395; 32 / 113 / 922 | 82 / 3313 / 3313; 115 / 3203 / 3203; 179 / 7564 / 7564 | 288 / 1687 / 1687; 158 / 231 / 469; 184 / 361 / 618 |
| 1013 | 1.6 / 6.4 / 76; 9.0 / 71 / 2196; 4.9 / 29 / 5002 | 1.5 / 3391 / 5256; 10 / 8870 / 8870; 7.9 / 23363 / 23363 | 302 / 2190 / 2190; 169 / 434 / 2226; 515 / 8462 / 8462 |
| 4054 | 79 / 5062 / 5062 | 15 / 18101 / 18101 | 4162 / 4332 / 4332 |

How to read this:

- **The turn is the problem, at every size.**
  - At 65 pairs and up, an idle board renders in 2 to 10 ms.
  - The first turns of a board stall for **2 to 23 seconds** (the flips p95 and max column).
  - A match turn keeps frames at 130 to 500 ms p50 while its effects play.
  - At 16 pairs the cascade p50 is 29 to 348 ms.
  - The random-pair driver reached Clean on every board but never Fever: it does not play the board
    the way a chain is built, and the game's own resolve delay (`MATCH_DELAY_MS`, 850 ms) caps turns
    too.
  - **Fever was measured on the cascade-clump fixture** (`playable-path-fixtures.ts`: Clean, Sharp,
    then Fever on the third match), loaded through the seam and played in order (`v2.json`). It ran
    at 150 ms p50, 401 ms p95 and 884 ms max, with Fever in 16 of the 22 tier samples.
- **A small board idles worse than a big one.**
  - The first runs measured 23 to 75 ms at 16 pairs, but they overlapped the boot's preload: 16 pairs
    was the first board loaded.
  - The `v2` run waited for the menu to finish booting, then measured 16, 65 and 16 pairs again. Both
    16-pair boards idled at **30.5 and 31.6 ms p50** (about 30 fps uncapped on an RTX 3090). The 65-pair
    board between them idled at 7.2 ms.
  - Boards of up to 48 tiles render every card as a detailed card (`tileBoardCardWindow.ts`,
    `ORIGINAL_BOARD_LIMIT`), each with its own glow, rim and back-ink materials.
  - Bigger boards cap detailed cards at 24 and draw the rest as 64-card atlas pages in one draw call
    each.
  - The profile of the 16-pair cascade puts three.js itself at 22% of main-thread time, the board
    renderer code at 19%, and `uniformMatrix4fv` at 6%: per-object overhead.
- **What an idle frame does.** These are idle-phase profiles: `v2-*` after the boot settled, and
  `idleprof-*`. The main thread was 95 to 99% busy even with no input.
  - At 16 pairs, after the boot, on both boards:
    - three.js's own render loop takes **40%**.
    - Native GL time takes 17 to 18%, and `uniformMatrix4fv` 6%.
    - `texSubImage2D` takes 5 to 6%; the 28% the first idle profile showed was the boot's uploads. Of
      that, the board's texture warm-up (`tileTextureWarmup.ts`) still spent 0.4 s of 5 s ten
      seconds after the board appeared.
    - The cost is per object: every card is its own detailed mesh, with glow, rim and back materials.
  - At 323 pairs:
    - Native GL time takes 46%.
    - `uniformMatrix4fv` takes 13% (three's per-object `setProgram`) and three.js 17%: per-draw-call
      overhead of a scene made of many objects.
    - Painting the room (`scenePaint.ts`, `drawImage`) takes 8 to 13%.
  - Neither profile has a React or zustand share worth naming at idle.
- **Memory is not a problem.** The JS heap was 32 to 65 MB at every size, about 1,500 to 2,500 DOM
  nodes, and about 1,000 to 2,000 listeners.
- **Below 1024 pairs the board is not frame-bound at idle.** Idle frames of 1.6 to 4 ms, uncapped,
  are already far inside a 16.7 ms budget.

### 2.4 Where the main thread goes

The cascade phase, as a share of busy main-thread time. The main thread was 95 to 99% busy during
every game cascade.

| Bucket | 16 pairs | 65 pairs | 1013 pairs |
|---|---|---|---|
| Shader programs linked on first use (`getProgramInfoLog` + `getShaderInfoLog`) | 36% (r1), ~0% (inter) | 28% | 26 to 31% |
| Native `(program)` time: GL calls, the GPU process, compositing | 17 to 19% | 12% | 6 to 12% |
| 2D canvas `drawImage` (card art pages, scene painting) | 4% | 13% | 11 to 16% |
| three.js | 7 to 22% | 3% | 1% |
| Board renderer code (`TileBoard*`, `cardDeparture*`, `DistantCards`) | 10 to 19% | 11% | 10% |
| Rules (`src/shared`) | 3 to 5% | 6% | 23 to 26% |
| React (react-dom + scheduler) | 2.5% | 6% | 1.3 to 1.6% |
| @react-three/fiber | 3.4 to 3.6% | under 1% | 0.5% |
| zustand | 0.4% | under 0.5% | 0.1% |
| Garbage collection | 1.4% | 1% | 1.4 to 2.5% |

What the hot entries are, traced back to their callers:

- **`getProgramInfoLog`, 1.8 s of every 5 s cascade window, at every size.**
  - Every sample comes from three.js's `WebGLProgram.getUniforms` -> `onFirstUse`. The first draw with
    a new program runs `checkShaderErrors` (on by default in three). That reads the info log and
    blocks the main thread until the GPU process has linked the program.
  - The board's warm-up (`TileBoardScene.tsx`, `gl.compile(scene, camera)`, `shaderFirstUse.ts`)
    compiles only the materials in the scene when it mounts. The departure, element-effect, shard and
    particle materials that a match creates (`cardDepartureWorld.ts`, `cardElementFx.ts`,
    `cardShardSystem.ts`, ...) are linked when they are first drawn, which is in the middle of the turn.
  - It recurs on every new board in a page. The 1013-pair board was the fourth that page loaded, and
    the second 16-pair board of `v2` still spent 14.6% of its cascade there.
  - **The flips phase pins it.** In `v2`, the first miss on the 65-pair board produced a 7.8 s frame.
    71% of that window was `getProgramInfoLog`, and another 5.6% was `getShaderInfoLog`. On the
    16-pair boards the flips had no such stall.
  - **The board already tries to prevent this.** `TileBoardScene.tsx` compiles the scene, the card
    backs, the element effects, the departures and the face overlays when a board mounts. Then
    `shaderFirstUse.ts` waits for each program to be linked and reads it off the frame. That wait
    gives up after `SHADER_FIRST_USE_MAX_LOOKS` = 300 looks of 16 ms, about 4.8 s.
  - **Why it still happens is not yet proven.** Two candidates fit the data:
    - On this driver, at this load, programs are not linked within the 4.8 s cap.
    - The materials drawn in play produce different programs (defines, a different material instance
      or cache key) from the ones warmed.
  - The first step of the fix is to log which programs are first used during a turn.
  - **This is the multi-second turn stall.**
- **`drawImage`, about 0.9 s of the 5 s window at 1013 pairs.**
  - `distantCardPage.ts` repaints a 64-card atlas page on the main thread with 2D canvas, through
    `tileTextures.ts`, whenever a card on it changes. Then it re-uploads the page (`texSubImage2D`).
  - `scenePaint.ts` (through `SceneCanvas.tsx`) paints the room every frame.
- **Rules at 1013 pairs:**
  - `playable-onboarding.ts` takes 14% of the busy time on its own. `firstUnmatchedPair` and
    `isSafeOnboardingTile` scan the whole board with a `find` inside a loop on every render. That is
    O(n²) for a tutorial that is not running.
  - `realm-hold-policy.ts` takes 3%.
- **React and zustand are not the bottleneck anywhere:** 1.3 to 6% for React and under 0.5% for zustand.
  Moving the board off React gains at most a few percent of main-thread time. Moving the board off
  three.js's per-object scene (the 16-pair case) gains more.

### 2.5 The rules in Node

Measured in Node with no renderer, at load 40 to 60, so the times are inflated about 2 to 3 times.
Medians are over up to 12 turns. Build is the floor transition, `advanceToNextLevel`; resolve is
`resolveBoardTurn`.

| Pairs | Build | Resolve p50 | Resolve max |
|---|---|---|---|
| 22 | 100 ms | 6.8 ms | 117 ms |
| 63 | 51 ms | 15.7 ms | 77 ms |
| 253 | 211 ms | 18.2 ms | 39 ms |
| 1013 | 0.9 to 1.3 s | 40 to 44 ms | 136 to 142 ms |
| 2027 | 6.2 to 7.4 s | 64 to 94 ms | 345 to 536 ms |
| 4054 | 38.4 s | 245 ms | 923 ms |

- **Building a floor is quadratic.** It takes 5 to 6 times as long per doubling of the board above
  1000 pairs. In the browser the 4054-pair floor took 8.7 s to deal, and the 1013-pair floor took
  0.7 to 4.9 s.
- **The two hotspots:**
  - `tile-trait-rules.ts` `assignTileTraitsToGeneratedBoard` runs a `tiles.filter` inside a filter
    over every pair key.
  - `tile-suit-rules.ts` `dealTilesInClumps` runs a flood fill (`runSizeAt`) for every open cell,
    inside a filter, for every oversized run.
- **Resolving a turn grows about linearly** (`realm-weather-rules.ts` `resolveRealmTurn`,
  `reconcileRealmHolds`).
- **The scratch fix keeps every board identical.** `spikes/perf-study/scratch-rules-on.patch`
  replaces the first hotspot with a count map and the second with run sizes labelled once per swap.
  - It is not committed: rules changes go through their own review.
  - Every dealt board stayed bit for bit identical. The SHA-256 of the board was equal at floors 16,
    103, 163, 222 and 252 on seeds 4242 and 7 (`board-digests.txt`).
  - One clear win: floor 222 on seed 4242 dropped from 3.9 s to 0.29 s.
  - The other pairs were too noisy at load 55 to rank. Floor 252 still took 2 to 5 s, and floor 282 was
    not tried. The patch removes the two quadratic scans the profile named. Whether other quadratic
    work remains at 2,000+ pairs is not yet measured.
  - **The quadratic part is an algorithm, not a language cost. It is fixable in TypeScript without a
    rules bump.**

## 3. The spike: a 1024-pair board in Rust/wasm, beside the same board in TypeScript

`spikes/wasm-board/` holds the spike. It is not wired into the app. `build.sh` builds it, and
`check-determinism.ts` checks it.

- **The board:** 1024 pairs on a 64 x 32 grid, suits dealt in 8 x 8 clumps.
- **The play:**
  - A scripted turn every 12 ticks, with a flip animation.
  - Misses in the "flips" phase.
  - Matches in the "cascade" phase, and a pop that spreads through touching same-suit face-down cards
    and their partners: 6 cells, or 16 at Fever.
  - Fever from the third match in a row, which adds a glow pulse on every card and 3 times the
    particles: 12 or 36 per popped card, up to 16,384 live particles.
  - A cleared board is dealt again so the work never runs out.
  - The harness's spike runs climbed to combos of 26 to 127, so Fever was held for most of every
    cascade window.
- **Fixed step:** one tick per frame, so every variant does the same work per frame.
- **Rendering:** two instanced WebGL2 draws per frame (cards from a 1025-cell card atlas, and the
  particles), the same GLSL for all three variants (`shaders/`), on a 1280 x 800 canvas at DPR 1.
- **The three variants:**
  - `wasm`: simulation and renderer in Rust (`rust/src/sim.rs`, `lib.rs`; `web-sys` WebGL2;
    wasm-bindgen 0.2.129).
  - `ts`: the same simulation (`web/sim.ts`) and the same GL calls in TypeScript.
  - `three`: the TypeScript simulation drawn through three.js's `InstancedBufferGeometry` and
    `RawShaderMaterial`, with no React.
- **What it leaves out, compared with the game:** the painted room, HUD, card art detail, the element
  departures, shards, sound, the DOM accessibility mirror, and every rule beyond flip, match and pop.
  It is a ceiling for the board, not a port.

**Determinism.** The Rust and TS simulations reached the same integer checksum (card states, faces,
pops, turns, combo) at every checkpoint, from 120 to 12,120 ticks, across all three phases
(`determinism.txt`). The spike's Mulberry32 equals `src/shared/rng.ts`'s `createMulberry32` for the
first 1000 draws. The rule this shows: integer state and the game's own RNG can replay bit for bit
across languages. Floats that feed a decision have to be computed the same way, as f64, then stored
as f32, as the spike does.

**Results.** Interleaved with the game, two runs each. The first spike round (`spike-a`) ran at load
25 to 35. Its `three` rows are void: that variant drew nothing until `position` was given to three,
and the fixed variant was measured in `inter`.

| Variant | First frame, navigation to drawn frame | Frame p50 / p95, cascade at Fever | Script per frame p50 / p95, cascade | Main thread busy |
|---|---|---|---|---|
| wasm | 333 to 415 ms (608 to 1613 in spike-a) | 0.8 / 6.1, 1.0 / 10.1 | 0.2 / 2.8, 0.2 / 4.7 | 59% |
| ts | 223 to 407 ms | 0.8 / 5.4, 1.0 / 12.5 | 0.2 / 1.4, 0.2 / 9.5 | 46% |
| three | 259 to 497 ms | 0.8 / 5.8, 1.1 / 13.3 | 0.2 / 1.0, 0.3 / 8.2 | 55% |
| game, 1013 pairs (same runs) | menu 14 to 32 s, then the board | 169 / 434, 515 / 8462 | (not separable) | 99% |

- **The three variants cannot be told apart.**
  - All of them hold 0.8 to 1.1 ms p50 frames at 1024 pairs with 2,000-plus particles. That is
    above 1,000 fps uncapped against the game's 2 to 6 fps during a cascade.
  - Their main-thread profile is GPU upload (`bufferSubData`, 19 to 37%) and native GL time. The
    simulation itself is under 1% in every variant.
  - Crossing from wasm to JS cost 0.9%.
- **On the Mali-G57 tablet (section 9),** wasm's simulation was about 1.5 times cheaper than
  TypeScript's per frame. That is the only place the language showed, and it was well inside the frame
  budget either way.
- **In Node,** 6000 Fever ticks took 536 to 743 ms in TS and 416 to 879 ms in wasm across four runs:
  equal within the load noise.
- **Sizes:**
  - wasm module: 78 KB (45 KB after `wasm-opt -O3`, but Ubuntu's binaryen 108 breaks wasm-bindgen
    0.2.129's externref table, so the measured build is the unoptimised 78 KB), plus 9 KB of JS glue.
  - TS variant: 4 KB of JS.
  - `three` variant: 510 KB of JS, because the whole of three.js is bundled. The game already ships it.

**What the spike shows.** The spike's cascade frames are two orders of magnitude cheaper than the
game's at 1024 pairs (0.8 to 1.1 ms p50 against 169 to 515 ms). The spike leaves a great deal out, so
that ratio is a ceiling, not a forecast. What makes the difference is the **architecture**:
- no program linked mid-turn;
- no 2D canvas painting per card change;
- one instanced draw for the whole board;
- a flat typed-array state.

The language does not account for it. TypeScript on V8 does the same work in the same time as Rust on
wasm. The leanest form of that architecture is available in TypeScript, and even through three.js.

## 4. Constraints, checked in the code

1. **Seeded replay, bit for bit.**
   - The RNG is Mulberry32 with integer `Math.imul` (`rng.ts`) and ports exactly; the spike proves it.
   - The risk is floating point in decisions. Rules call transcendental math in about ten places, and
     the results feed a `round`, `floor` or `<=`:
     - `pairsForFloor` `2 ** ((floor - 60) / 30)` (`pair-curve.ts`);
     - `endless-rent-rules.ts` `**`;
     - `floor-mutator-schedule.ts` `2 **`;
     - `dread-rules.ts` `**` and `Math.log2`;
     - `dread-composition-rules.ts` `Math.log2`;
     - `element-group-rules.ts` `Math.log2`;
     - `meteor-rules.ts` `Math.hypot(...) <= radius`, which decides which pairs a meteor takes;
     - `combo-heat-rules.ts` `log2` and `exp` (presentation, but through the combo).
   - V8's `Math.pow`, `log2`, `exp` and `hypot` are not guaranteed to match Rust's libm in the last
     ulp. A port must either call the host's `Math` through `js-sys` (slow in Node and the web, and
     not possible natively) or carry its own correctly rounded routines and re-derive every baseline.
   - There are also 66 `.sort(` calls in `src/shared`. Any comparator with ties depends on the
     engine's stable sort, which Rust's `sort_by` also guarantees. `Map` and `Set` insertion order
     must become `IndexMap` or ordered vectors.
   - **Any port is a rules bump unless a differential test proves every seeded board and every turn
     equal.**
2. **Accessibility.**
   - The board has a DOM mirror (`tileBoardDomAccessibility.ts`, `tileBoardDomSurfaceModel.ts`) and
     DOM screens with text scaling (`uiScale`). Keyboard focus lives in `src/renderer/keyboard`, and
     gamepad navigation in `useGamepadNavigation.ts` over the DOM.
   - Any stack keeps a DOM layer for these: (a), (b), the spike and (e) all do.
   - A canvas-only engine, as in (c) and (d), has to rebuild them.
   - Not checked for this study: the current screen-reader support of Bevy and Godot 4 (both have
     AccessKit work under way). Verify it before choosing either.
3. **Tooling in TypeScript.**
   - 681 test files and 4,662 `it`/`test` calls; the soak (`run-soak.ts`), the test hall
     (`test-hall-rooms.ts`), the game lab MCP, the gate (`scripts/gate-run.mjs`), the mechanic
     blocks (`src/mechanics`, 11.3k lines) and the i18n pipeline.
   - All of these import the rules as TS modules: 55.6k lines in `src/shared`.
   - With rules in Rust, each tool needs a wasm binding (it runs in Node). The TS tests either keep a
     TS oracle, which means two implementations, or are ported.
4. **Targets.**
   - Static Cloudflare hosting (`wrangler.toml`: assets only, with no `_headers` file today).
   - wasm threads need `SharedArrayBuffer`, which needs COOP/COEP headers. Those take a `_headers`
     file, and they break any cross-origin embed that is not CORP-tagged. Nothing in the code uses
     `SharedArrayBuffer` today.
   - Single-threaded wasm needs no headers. A Web Worker running the TS rules needs none either.
   - Electron (Steam, Linux, Deck) and the Android TWA (`docs/GOOGLE_PLAY.md`) run the web build as it
     is.

## 5. Candidates

Effort is in rough person-weeks for an agent team, including keeping the gate green.

| | (a) Keep TS, fix the hotspots | (b) Rules core in Rust -> wasm, UI stays DOM | (c) Rust + wgpu/Bevy, full rewrite, wasm web build | (d) Godot 4 or another engine with web export | (e) TS imperative instanced board renderer (plus a rules Web Worker) |
|---|---|---|---|---|---|
| Expected gain against the measured bottleneck | **Targets it directly** (the shader fix is inferred from the call stacks, not yet tried). Make the existing prewarm cover what play actually draws: 26 to 71% of turn time and the multi-second stalls. Turn off `checkShaderErrors` in production. Atlas-cached card art: 11 to 16%. O(n) onboarding: 14% at 1k pairs. O(n) deal: build 3.9 to 0.3 s. | About 0 at 16 to 65 pairs (rules are 3 to 6%). At 1k pairs the 23 to 26% rules share is mostly the quadratic code (a) fixes; wasm itself measured no faster than V8. | Fixes the stall only if pipelines are also precompiled, the same work as (a), and in a new engine. The spike's board speed is reachable in TS. | As (c), plus the engine's own web runtime | The spike's ~1 ms board at 1024 pairs (two orders of magnitude at 1k pairs, as a ceiling). At 16 pairs it removes the per-object three.js cost (40% of an idle frame) and the per-card materials. |
| Cost (person-weeks) | **1 to 3** | 12 to 20, plus a permanent differential harness | 40 to 80 (78k renderer lines, every AGENTS.md room rule rebuilt) | 40 to 80, plus a GDScript or C# rules port (whether Godot 4's C# exports to the web is unverified here) | 3 to 6 |
| Risk to determinism | None (the scratch patch kept boards bit for bit) | High: about 10 float sites, sort and Map order. A rules bump unless the differential test is perfect | High (as b) | Highest: GDScript floats and RNG | None (renderer only) |
| Accessibility | Kept | Kept | Rebuilt or lost | Partly rebuilt | Kept (the DOM mirror stays) |
| Tooling (soak, hall, lab, gate, vitest) | Kept | Bindings for everything; TS oracle or port | Rebuilt | Rebuilt | Kept |
| Bundle | Same (1.2 MB brotli JS; assets 29 MB) | +80 to 300 KB wasm | Bevy or wgpu wasm builds are typically several MB before assets (not measured here) | Godot's web runtime is tens of MB uncompressed (not measured here) | Smaller (could drop R3F's 46 KB brotli for the board) |
| Startup | Same; menu time is the asset preload | + wasm compile (spike: +100 to 200 ms for 78 KB) | Engine boot + wasm compile | Engine boot, typically seconds | Same |

## 6. Recommendation

**(a) now, then (e), and no rewrite.** Each step is measured with this harness before and after.

1. **Shaders (days):**
   - First, log which programs are first used during a turn (three's `renderer.info.programs` before
     and after it). Then make the existing prewarm cover them. Either raise or replace the 4.8 s give-up
     in `shaderFirstUse.ts`, or warm the exact material instances play uses, through
     `renderer.compileAsync`.
   - Try `renderer.debug.checkShaderErrors = false` in production. Measure it: it removes the
     info-log read, but the first uniform lookup may still wait for the link.
   - Share one material per effect kind (`customProgramCacheKey`) instead of new programs per card.
   - Gate: a turn on a fresh board shows no `getProgramInfoLog` in the profile.
2. **Card art (days):**
   - Cache the painted card faces in a persistent atlas and update instance attributes, instead of
     repainting 64-card pages with `drawImage` and `texSubImage2D` per change.
   - Let the board's texture warm-up finish under the loading veil: it was still uploading 10 s after
     a 16-pair board appeared.
3. **Rules hotspots (days):**
   - Land the scratch patch (`spikes/perf-study/scratch-rules-on.patch`) behind a board-digest test
     over a seed and floor matrix, so the bit-for-bit guarantee is tested on every commit.
   - Make `playable-onboarding.ts` O(n), and skip it entirely when onboarding is dismissed.
   - Profile `resolveRealmTurn` and `reconcileRealmHolds` for linear full-board copies.
4. **(e) the board renderer (weeks):** draw cards, backs and marks as one instanced mesh (the spike's
   `threeRenderer.ts` is the pattern, and three.js is already shipped). Keep the 24 detailed cards
   and the departure effects as they are. Keep React for the HUD and the DOM mirror, which is where
   accessibility lives.
5. **Optional:** run `resolveBoardTurn` in a Web Worker for the 1k+ pair floors, so a slow turn never
   blocks a frame. This needs no COOP/COEP (plain `postMessage`), and the TS rules stay the only
   implementation.

**If the owner still wants wasm ("doing wasm for web deploys in the end"),** here is the plan that keeps
determinism and the gate:

1. **Phase 0 (before any port):** make the TS rules float-safe. Replace the about ten transcendental
   decision sites with integer or table math, and make the sort comparators total. That is one rules
   bump, taken once, deliberately.
2. **Phase 1:** a Rust crate for the pure core: the RNG, board dealing, turn resolution and the
   chain/pop. Build it to wasm for Node and the browser.
   - A differential gate step plays N seeds by M floors through both implementations and compares
     board digests (like `board-digest.ts`) after every turn.
   - TS stays the oracle, and the soak, hall, lab and vitest keep running on TS.
3. **Phase 2:** switch the shipped game to call the wasm core through a thin adapter with the TS shape,
   once the differential step has been green for a release.
4. **Phase 3:** move tools to the wasm core one by one: soak, then lab, then hall. Retire TS rule
   modules only when nothing imports them.
5. **Renderer:** do (e) in TS. Do not move rendering to wasm: the spike shows no gain from it.
6. **Never** run threads on the web unless the owner accepts COOP/COEP headers on Cloudflare (a
   `_headers` file) and what they break.

## 7. Owner decisions

1. **Rewrite or not.** The measurements say the stall is the shader link and canvas painting, not the
   language. Do you accept "(a) + (e), no rewrite" (about 4 to 9 person-weeks), or do you want the
   wasm rules plan of section 6 anyway (12 to 20 person-weeks plus a permanent differential harness)?
2. **Rules bump for float safety.** If wasm rules ever happen, Phase 0 changes about ten decision
   sites, which reseeds every baseline once. Yes or no, and when?
3. **Landing the deal optimisation.** Land the O(n) deal and trait assignment (bit-for-bit identical,
   no bump) with a board-digest test? Measured once, it took floor 222 from 3.9 s to 0.3 s. Its effect
   at 2,000 to 4,000 pairs still has to be measured on a quiet machine.
4. **Deep floors.** Floors past about 160 (256+ pairs) are where every cost here explodes. Is 4096 pairs
   still the cap you want (`LATE_PAIRS_MAX`), or would 1024 do?
5. **COOP/COEP.** Allow cross-origin isolation headers on the Cloudflare deploy (needed only for wasm
   threads or `SharedArrayBuffer`)? It is not needed for anything recommended here.
6. **Startup.** The menu waits on a 25.8 MB preload and the day's music render: 14 to 32 s cold on a
   loaded VM, while the shell paints in 0.2 to 2 s. Keep "nothing streams in play" as it is, or
   preload only the menu's assets first and the run's behind the menu?

## 8. Not measured, and why

- **The RT7 tablet:** only partly measured (section 9). The device's foreground was taken back during
  the game runs.
- **Fever at large sizes in today's build:** Fever was measured only on the 12-pair cascade-clump
  fixture. The random driver never built a chain on the dealt boards.
- **wgpu or Bevy, and Godot:** not built. Their sizes and boot times in the table are labelled as not
  measured. The spike measured the floor any of them could reach, and TS matched it.
- **A Performance-panel trace of GPU-process time:** CPU profiles of the renderer main thread only.

## 9. Tablet (RT7 Titan, Chrome over adb)

**The setup.**
- Chrome 159 on Android 10, with `ANGLE (ARM, Mali-G57 MC3, OpenGL ES 3.2)`. The game's classifier
  put it on the `medium` tier.
- `navigator.gpu` gave no adapter, so there is **no WebGPU on this device**. A wgpu build would run on
  its WebGL2 backend here.
- Connection: `adb reverse` for ports 5377 and 5378, and `adb forward` to `chrome_devtools_remote`.
  Script: `spikes/perf-study/tablet.mjs`.
- No device settings were changed. The foreground app before the run (Slack's sign-in) was recorded
  and was in front again afterwards. The study's tabs were closed, the origin's service worker and
  storage were cleared, and the forwards were removed.

**The spike, at 1024 pairs.** Frames are vsync-paced here: Chrome's limit stays on.

| Variant | First frame | Idle frames | Fever cascade frames | Script per frame p50 / p95, idle | Script per frame p50 / p95, cascade |
|---|---|---|---|---|---|
| wasm | 459 ms | 16.9 / 17.0 ms (59.4 fps) | 16.9 / 16.9 ms | 0.4 / 0.9 ms | 0.9 / 1.8 ms |
| ts | 347 ms | 16.9 / 16.9 ms (59.6 fps) | 16.9 / 16.9 ms | 0.5 / 1.3 ms | 1.4 / 4.9 ms |
| three | 452 ms | 16.9 / 16.9 ms (59.6 fps) | 16.9 / 17.0 ms | 1.3 / 2.4 ms | 3.8 / 7.0 ms |

All three hold 60 fps at Fever with 2,448 live particles. On this phone-class CPU, wasm's simulation
is measurably cheaper than TypeScript's: 0.9 against 1.4 ms p50 in the cascade. Both are a small
fraction of the 16.7 ms budget. three.js costs about 2.5 ms more per frame than raw WebGL2.

**Today's game, 16 pairs.**
- Idle: 33.7 ms p50, 354 ms p95 (12 fps).
- Cascade: 337 ms p50, with a 4.7 s stall; 2 turns in 5 s.
- The 65-pair run never finished. Partway through, the tablet's foreground switched back to the Slack
  sign-in. Nothing in this study's script opens Slack; the cause is unknown, and the device is shared
  with CI. With Chrome in the background its rAF stopped. The run was abandoned and the device restored.
- The phone shows the same shape as the desktop: the board idles slowly and turns stall for seconds,
  while the 1024-pair spike runs at 60 fps on the same device.

## 10. Fixes applied (2026-12-16, evening)

Only fixes a rules rewrite would also keep: the renderer and per-render work. Floor building
(`tile-trait-rules.ts`, `tile-suit-rules.ts`) and the 4096-pair cap are untouched.

**What the stalls were.** The harness now traces every shader program in the page
(`spikes/perf-study/shaderTrace.mjs`): which phase linked it, which phase first read it, how long the
read blocked, and which board object draws it. Every program read during play had also been
**linked** during play. None was a warmed program read late, so the 4.8 s give-up was not the cause.
They were materials the warm-up never saw:
- **The shard material** (`cardShardSystem.ts`). It has no warm copy. Each break makes its own, and it
  is drawn in two passes, so it has two programs. A board's first break linked them: 0.5 to 4.4 s.
- **A detailed card's materials** on boards over 48 cards. At the fitted zoom such a board mounts
  with no detailed card, because only flipped cards are drawn in detail. So the warm-up compiled
  none of them. The first flip linked eight programs: 0.7 to 4.6 s, the "first miss" stall. When the
  flipped cards went back down, their materials were disposed and three freed the programs. The next
  flip could link them again.
- **The atlas page material** at 1013 pairs. When the window's card count crossed a page-size step,
  every page was rebuilt. The old pages were disposed first, which freed the program, and the new
  pages linked it again mid-match: 1.1 to 1.9 s.

**The fixes.**
- Kept warm copies, compiled with the board and never disposed:
  - `prewarmCardShardShaders`;
  - `prewarmDistantCardPageShaders`;
  - `cardProgramKeeper.ts`: one face-down card of the board, drawn by the real `TileBezel` inside an
    invisible group. It is not pickable and is in no frame or pick registry. It exists only on boards
    over 48 cards.
- `shaderFirstUse.ts`:
  - It now finishes every program a material holds, both passes of a double-sided transparent one.
    Before, it finished only `currentProgram`.
  - It waits up to 30 s instead of 4.8 s, and stops at once on a lost context.
  - `compileAsync` is not used. In three r183 it is `compile` plus an `isReady` poll, with no bound and
    no uniform read. The existing `compile` plus off-frame finish already does that, and also does the read.
- `renderer.debug.checkShaderErrors` is now on only in dev, in the e2e build, and in a perf-seam build
  given a localStorage key (`shaderErrorChecks.ts`). It is set on both canvases.
- `playable-onboarding.ts`:
  - `firstUnmatchedPair` is one pass over the board.
  - `getPlayableOnboardingStep` returns before searching when no step could show. That covers a
    dismissed tutorial, a run not in play, floors past 2, and two pairs matched.
  - An oracle test keeps the old search and compares it with the new one on 2400 generated boards
    (`playable-onboarding-oracle.test.ts`). It fails on each of three mistakes planted on purpose.

**Before and after.**
- How it was run:
  - Today's build (`base`, HEAD 500274ef) against the fixed build (`after`), production perf-seam
    builds on private ports. Runs were interleaved: two rounds at load 13 to 30, then two more on the
    final build at load 8 to 13.
  - Each round was `LEVELS=16,103,222 PROFILE_FLIPS=1 PROFILE_LEVELS=103,222`.
  - "Shader wait" is the total time program reads blocked in the idle, flips and cascade phases.
  - The tables below are the final build's two rounds. The earlier rounds agree.
  - Raw data: `/mnt/d/agent-work/memory-dungeon/2026-12-16-perf-fixes/` (`ab*.json`, the
    `*-summary.md` files, profiles).

| Pairs | | Shader wait in play | Programs first read in play | Flips max frame | Cascade max frame | Link-wait share of busy time, flips / cascade |
|---|---|---|---|---|---|---|
| 65 | base | 2209, 1914 ms | 10, 17 | 920, 400 ms | 675, 1168 ms | 23.6 / 18.3%, 10.8 / 34.8% |
| 65 | after | 0, 0 | 0, 0 | 79, 69 ms | 269, 338 ms | 0 / 0 |
| 1013 | base | 7065, 5532 ms | 8, 9 | 3241, 2400 ms | 3947, 2182 ms | 68.4 / 58.2%, 51.1 / 44.7% |
| 1013 | after | 0, 0 | 0, 0 | 1320, 1328 ms | 1950, 1790 ms | 0 / 0 |

- **Onboarding.** In the 1013-pair cascade profiles, `playable-onboarding.ts` took 9.3, 12.8, 11.7
  and 5.3% of busy time on `base`. It took 0.00% in all six `after` profiles. The rules' share of the
  1013-pair cascade fell from 23.9% to 8 to 10%.
- **16 pairs.**
  - Neither A/B round broke a card at 16 pairs, so both builds show no wait there.
  - In two diagnostic runs, `base` linked the shard program mid-cascade: 970 ms and 2214 ms.
  - One run of the first fixed build read no program late.
- **The study's gate is met.** It asks that a turn on a fresh board show no `getProgramInfoLog` in
  the profile. That held with three's checks turned back on too (the `checks` variant: a link-wait
  share of 0 in both rounds).
- **`checkShaderErrors`.** With the warm-up fixed, checks on and off made no measurable difference in
  play: both read no program during play. It stays off in shipped builds as a guard. A program the
  warm-up still misses then costs only its uniform lookup, not three log reads.
- **What the 1013-pair turns spend now:**
  - Cascade: 2D canvas `drawImage` takes 60 to 69% of busy time (§6 step 2, card art).
  - Flips: native GL calls (`bindVertexArray`, `uniformMatrix4fv`, `clear`).
- **The board's load did not grow measurably.** At 16 pairs the warm-up now links 21 to 22 programs
  instead of 20. Program reads blocked for 1.0 to 3.0 s while the board loaded, against 0.9 to 2.6 s on
  `base`, which is within the noise. This happens under the loading veil.

**Not verified.**
- The RT7 tablet.
- Fever at large sizes.
- 4096 pairs.
- A 16-pair break in an interleaved A/B.
- The e2e suites. Only `e2e/original-cards-meteor.spec.ts` was run, which includes the large board with
  bounded detail, zoom and pan. It passed.

### Card art: each distant card's look painted once (2026-12-17, §6 step 2)

**What the time was.** The 1013-pair cascade spent 81 to 87% of its busy time in `drawImage`, all of it in the
distant cards' atlas pages (`distantCardPage.ts`; the profile's callers, `callersOf.mjs`). Two things multiplied:
- A slot was painted from the full-size art: the element's back plate with its carved rune (320 x 467), the
  equipped back, or the static face. That art is a GPU canvas and the slot a CPU one (`willReadFrequently`), so
  every paint read the art back from the GPU: about 2.5 ms a card here (measured in isolation: 2000 paints of a
  16 x 24 slot took 5.2 to 9.5 s; copying a ready slot 2000 times took 74 ms).
- A turn hands the board new tile objects for every card, and a page repainted every slot whose tile object
  changed. So every turn repainted all 2026 cards: one 4 to 6 s frame a turn, 3 turns in the 5 s phase.

**The fix** (`distantCardLooks.ts`, renderer only; the rules are untouched):
- A look is named by everything `paintDistantCard` reads for it (`distantCardLookKey`): the slot size, the art
  revision, the base texture (an element's back, the equipped back, the static face; a newly equipped back is a
  new texture), the pickup's shape and the status mark. A face-up look is the card's own (its overlay reads the
  whole tile), named by the tile object.
- Each look is painted once, by the same `paintDistantCard` on a canvas of the slot's size, and pages copy it
  1:1. A face-up look's base (the static face) is scaled once per slot size and copied under its overlay.
- A page keeps the name of the look in each slot and copies only when that name changes, so a turn copies the
  slots that really changed, not the board.
- Budget: 24 MiB of CPU canvases, least recently used evicted first. A page holds its own copy, so an evicted
  look is only painted again. In every run below the cache held at most 124 looks, 1.8 MB, and evicted nothing.

**Same pixels.**
- Every look against the old paint, in the browser: 1200 cases (no element and the four elements; no pickup and
  the three pickups; no mark, frost, vines in bloom, a fuse and seeds; face up and down; locked or not; slot
  sizes 16, 32 and 64). 1200 of 1200 identical, maximum difference 0.
- The atlas pages themselves, `base` against `after`, at 65 and 1013 pairs after the board mounts and after six
  deterministic misses and six matches. Every page whose 64 cards were in the same state on both builds was
  identical: 35 of 35 after mounting and 15 more after the turns. The other pages' cards were in different
  states, because the two runs' timing diverged, so they were not comparable.
- The detailed cards, the element backs' ink shader, the equipped back's glow and turning ring, the combo glow
  and the pickup marks on detailed cards are drawn by code this change does not touch. The card-backs e2e walk
  was run on both builds and its board screenshots compared by eye: the cards match. The rooms behind them
  differ (each run picks its own room), so the screenshots differ pixel for pixel.

**Before and after** (desktop, RTX 3090):
- How it was run:
  - `base` is HEAD 4a9033ce. Production perf-seam builds on private ports,
    `LEVELS=103,222 PROFILE_FLIPS=1 PROFILE_LEVELS=103,222`, interleaved, the order reversed every other round.
  - Four rounds against the first fixed build (the look cache only), at load 21 to 40 (a ship gate was
    running). Then two rounds against the final build (the cache plus the kept slots), at load 15 to 30.
  - The table is the final build's two rounds. Raw data and the profiles:
    `/mnt/d/agent-work/memory-dungeon/2026-12-16-perf-art-cache/` (`ab2-*` final, `ab-*` first build;
    `ab2-summary.md`, `ab-summary.md`).

| Pairs | | Flips max frame | Cascade p95 / max frame | Cascade turns in 5 s | Card-art `drawImage`, share of cascade busy time |
|---|---|---|---|---|---|
| 65 | base | 242, 359 ms | 649 / 2642, 425 / 3649 ms | 20, 18 | about 4% (300 to 380 ms) |
| 65 | after | 146, 245 ms | 322 / 504, 1454 / 1454 ms | 28, 15 | 2 to 4% (100 to 210 ms, the face-up looks) |
| 1013 | base | 557, 3139 ms | 6096 / 6096, 6091 / 6091 ms | 3, 3 | 87.2, 83.4% |
| 1013 | after | 186, 197 ms | 701 / 1003, 1639 / 1639 ms | 15, 12 | about 1% (70 to 90 ms) |

- The first build's four rounds agree at 1013 pairs: cascade max 4.4 to 6.6 s on `base` against 0.7 to 2.4 s,
  flips max 3.3 to 4.7 s against 0.2 to 0.3 s. That build still copied every slot each turn. Its page uploads
  showed up as `texSubImage2D`, 13 to 43% of the cascade, which the kept slots removed (15% in the final
  rounds, see below).
- **What the 1013-pair cascade spends now:**
  - `texSubImage2D`, about 15% of busy time. It is not the card pages: a trace of every upload in a settled
    board's cascade (16 turns) put them at 14 ms. The rest is first uploads of the detailed cards' textures and
    the departure effects' canvases.
  - The room scene's own painting (`scenePaint.ts:204`): 6 to 18% of busy time as `drawImage`.
  - The 65-pair cascade spent 45% in `texSubImage2D` on `base` too, so this is the next item for §6 step 2's
    second bullet (finish the board's texture warm-up under the loading veil), not something this change added.
- **Steady frames.** Flips p50 at 1013 pairs was 34 and 44 ms after, 40 and 42 ms on `base`: GL-bound
  (`uniformMatrix4fv`, `drawElements`), as §10 found, and unchanged. In the first build's rounds `after` showed
  42 to 48 ms against 7 to 16 ms, but there `base`'s phase was one 3 to 5 s frame and fast frames around it. An
  isolated flip probe on a settled board gave 7.4 ms (`after`) and 10.2 ms (`base`).

**Memory** (`spikes/perf-study/memTrace.mjs`: every WebGL texture at 4 bytes a texel plus a third for mips,
every live 2D canvas after a forced GC, the GPU and renderer processes' RSS; final build's two rounds):

| Pairs | When | GL textures, MB | Live 2D canvases, MB | Look cache | GPU process RSS, MB |
|---|---|---|---|---|---|
| 65 | after the idle phase | base 64.9, after 64.9 | base 54.4, after 53.5 | 4 looks, 0.1 MB | base 418 to 420, after 414 to 418 |
| 65 | after the cascade | base 103, after 102 to 114 | base 75.3, after 76.3 to 94.5 | 40 to 68 looks, 0.9 to 1.6 MB | base 459 to 463, after 456 to 464 |
| 1013 | after the idle phase | base 71.9, after 71.7 to 71.9 | base 62.9, after 65.3 to 71.6 | 44 to 72 looks, 0.9 to 1.6 MB | base 472 to 473, after 465 to 475 |
| 1013 | after the cascade | base 77.9, after 112.5 to 128.3 | base 63.1, after 95.1 to 110.7 | 88 to 124 looks, 1.1 to 1.8 MB | base 464 to 479, after 466 to 474 |

- The cache itself is at most 1.8 MB. The GL texture memory of a mounted board is the same, and the GPU
  process's RSS is the same within the noise.
- After the 1013-pair cascade, `after` holds about 35 to 50 MB more in textures and 30 to 45 MB more in canvases.
  `after` played 12 to 15 turns in the phase and `base` 3, so 10 to 12 more pairs were face up and left: their
  detailed faces and the departure effects' canvases (351 x 512 each). That is an inference from the turn
  counts. It was not measured at an equal number of turns.
- The first two rounds' texture figures counted a mip chain again on every regeneration. `memTrace.mjs` was fixed,
  and only rounds 3 and later are quoted.

**The RT7 tablet** (Chrome on Android 10, Mali-G57, `medium` tier, vsync-paced, `spikes/perf-study/tablet.mjs`
with `SPIKES=` and `GAME_URL`):
- 65 pairs, two interleaved rounds:
  - Cascade p50: 287 and 270 ms (`after`) against 371 and 388 ms (`base`).
  - Max frame: 4417 and 674 ms against 3978 and 1062 ms.
  - Turns: 13 and 15 against 15 and 13.
  - A small board, and its stalls are elsewhere.
- 1013 pairs, two interleaved rounds:
  - Cascade p50: 270 and 236 ms (`after`) against 1939 and 2175 ms (`base`).
  - Turns in 5 s: 8 and 7 against 2 and 3.
  - Max frame: 3.6 s in both builds.
  - After the change, the remaining multi-second frames on the tablet are not the card art. They were not
    profiled.
- The device:
  - Its own Slack (Intune) sign-in came to the front during the first attempt and stopped Chrome's frames, as in
    §9. That run was abandoned (`tablet-aborted-base-1.*`).
  - The script now brings Chrome back to the front before each run. The foreground app (that sign-in) and the
    media volume (0) were recorded before and were the same after.
  - The test origins' storage was cleared, and the adb forwards were removed. No settings, accounts or apps were
    changed.

**Checks run.**
- `yarn typecheck`, and eslint on the changed files.
- `distantCardLooks.test.ts`, `distantCardPage.test.ts` and `tileTextures.test.ts`.
- e2e: `e2e/card-backs.spec.ts`, `e2e/original-cards-meteor.spec.ts` (both tests) and
  `e2e/asset-streaming.spec.ts`, on the first build and again on the final one. 4 of 4 passed each time
  (private port, `gpuq`, one worker).
- The atlas comparison was run again on the final build: 35 of 35 pages identical after mounting, and 15 of 15
  comparable pages identical after the turns.

**Not verified.**
- 4096 pairs.
- Fever at large sizes.
- A preview or peek with every distant card face up. Those looks were covered only by the 1200-case comparison.
- A GPU-memory figure on the tablet.

### Texture uploads, and the tablet's multi-second frames (2026-12-17, §6 step 2)

**How the uploads were found.** `spikes/perf-study/uploadTrace.mjs` (`UPLOAD_TRACE=1` in `measure.mjs`, `TRACE=1` in
`tablet.mjs`) wraps every `texImage2D`, `texSubImage2D`, `texStorage2D` and `generateMipmap`. For each call it records the
phase, the time the call blocked, the size, the GL texture it went into, the source object, where the source canvas
was created (the render loop's own stack names only three.js), and who freed a texture that had taken a large upload.
`uploadSummary.mjs` prints it by phase and caller.

**What play uploaded mid-turn, and the fixes** (renderer only; the same textures and pixels, only the uploads move or go):
- **Every texture, again, on each sampling sync.** `setTileTextureSamplingQuality` marked every cached face, the panel
  maps and the two painted normal maps for upload on every call, whether or not their sampling changed. It runs on each
  floor's warm-up and whenever an image lands (`textureRevision`). The 816 x 1290 face normal map alone took 0.9 s in
  one flip at 65 pairs. Now a texture is marked only when its mips or filters change, and a changed anisotropy marks
  its own (`applyAnisotropyToCachedTileTextures`), which the forced upload used to carry.
- **The face, again, for every departure.** The match effects (`cardElementFx.ts`, `cardShardSystem.ts`) took the
  card's matched face with `clone()`. In three r183 `Texture.copy` sets `needsUpdate`, which bumps the shared
  source's version, so every texture on that canvas uploaded it again: 25 to 130 ms a card on the desktop.
  `shareTileTexture` makes the copy and keeps the source's version, so three reuses the upload already made. On a
  16-pair board, whose faces the warm-up has already uploaded, that was every departure.
- **The panel normal and displacement maps** were marked again by every detailed card as it mounted. Now only when made.
- **The painted rasters on boards over 48 cards.** No card is drawn in detail on such a board until the first flip, so
  the face and back normal maps, the face and back glows and the medallion (816 x 1290 to 1052 x 1536 images) uploaded
  in that flip's frame. The board's warm-up (`tileTextureWarmup.ts`, `sharedTextures`) now uploads them for every size.
- **Not changed, and why:**
  - A face drawn for the first time rasterizes on its upload: the illustration is decoded at its drawn size. That cost
    8 to 15 ms for the first variant of a card and 2 to 4 ms for the next (a dev-build probe on the 3090). In play it
    lands in the flip that first shows the card. The harness presses both cards of a match in the same tick, so on
    boards over 48 cards it lands in the departure instead, which is why the 65-pair cascade still shows 25 to 130 ms
    uploads per departure in both builds. Drawing every face ahead is what boards up to 48 cards do; at 65 pairs and
    beyond it would hold about 0.7 MB per face and variant.
  - The room's painting (`scenePaint.ts`) is a 2D canvas painted every frame, not a WebGL texture: no upload of it shows
    in any trace. Its `drawImage` cost is the room being alive (AGENTS.md rule 3), not an upload.
  - A card back unlocked mid-run goes on at once when the player never picked one (`deriveCosmeticStates`). That switch
    frees the old back's textures, a mounted card re-uploads the freed one once, and the new back's art uploads on its
    first flip (0.1 to 1.7 s, one time). The deep floors the seam deals unlock a back, so `measure.mjs` now pins the
    classic back to keep this one-off out of a floor's numbers.
  - The board's warm-up still runs into the first seconds after the seam deals a floor: the seam has no loading screen
    to wait under. In a run the loading screen waits for it (`setBoardWarmupPending`).

**The tablet's 3.6 s frames: the day's music, finished on the main thread.** `tablet.mjs` now records a CPU profile
of each board's mount, idle and cascade (`PROFILE=1`). On `base`, `dailyMusicRender.ts` took 59 to 74% of the main
thread's busy time in the 65-pair idle and cascade. The longest busy stretch was 3.1 s, 2.4 s of it the room
(`loopReverb`), then the levelling and the WAV encoding. The day's six pieces are rendered offline at boot
(`prepareDailyMusic`), but each piece's two channels were then folded, roomed, levelled and encoded in one
synchronous call on the main thread. On the Mali tablet that is seconds per piece, six pieces. `tablet.mjs` loads a
floor without waiting for the boot, so it measured those frames. A player who presses Play before the boot finishes
gets them in the first floors; one who waits gets them on the menu.
- **The fix:** the finishing code moved to `dailyMusicFinish.ts` and runs in a module worker
  (`dailyMusicFinish.worker.ts`; the CSP already allows `worker-src 'self' blob:`). Where a worker cannot start, it
  runs in the page as before. A worker that never answers leaves its realm on the recorded loop after 120 s.
- The room's loop is written out per delay line instead of looping over objects. It is bit for bit the old output: an
  oracle test keeps the old loop and compares every sample (`dailyMusicRender.test.ts`; a planted off-by-one fails it).
- Checked in headless Chromium: six workers start, six WAVs come back, no page errors. The offline render itself is
  not deterministic from run to run in Chromium (two `base` boots with the same player key gave different WAV hashes),
  so whole-file hashes cannot compare the builds. The oracle test is the identity check.
- **What remains on the tablet:** at 65 pairs a 2.9 to 3.7 s frame still appears once, 5 to 6 s after the seam deals
  the floor, in both builds. The profiles that caught it show no music. They show the board mounting: 2.5 s of the room
  painting, the shader finish and the realm marks' uploads. In a run this happens under the loading screen. The
  harness's 6 s wait is shorter than the tablet's mount, so the frame falls into the measured idle phase. It was not
  fixed. Other long frames came from the device's own Slack (Intune) sign-in taking the foreground. `tablet.mjs` now
  brings Chrome back before each phase, watches every 2 s during a phase, and records when the foreground was lost
  (`stolenAt`).

**Before and after.**
- How it was run:
  - `base` is HEAD aa16f8e9; `after` is the uploads fix plus the music worker (a0ea4a00). Production perf-seam builds on
    private ports (5642, 5853).
  - Desktop: `LEVELS=16,103,222`, two interleaved rounds with the order reversed in the second, `UPLOAD_TRACE=1`, the
    classic back pinned. The load was 20 to 39: the VM was restarted mid-task and every session came back at once.
    Frame maxima are noisy at that load; the upload totals are counts and hold up better.
  - Tablet: `tablet.mjs`, `LEVELS=103,222`, `base, after, after, base`.
  - Raw data: `/mnt/d/agent-work/memory-dungeon/2026-12-17-perf-uploads/` (`ab4-*` desktop, `tab3-*` tablet,
    `tdiag*` the traced and profiled tablet runs, `diag-*` the first traces, `ab-*` and `ab3-*` earlier rounds at load
    17 to 32 without the pinned back).

Desktop, RTX 3090 (texture uploads per phase: calls / blocking ms (longest call)):

| Pairs | | Uploads in flips | Uploads in cascade | Cascade p50 / max frame | Cascade turns in 5 s |
|---|---|---|---|---|---|
| 16 | base | 20 / 80 (79), 152 / 464 (82) | 92 / 411 (222), 93 / 339 (227) | 270 / 823, 244 / 680 ms | 13, 14 |
| 16 | after | 30 / 4 (3), 131 / 343 (29) | 14 / 2 (1), 42 / 8 (4) | 26 / 583, 345 / 3212 ms | 5, 7 |
| 65 | base | 48 / 25 (4), 48 / 23 (4) | 231 / 2245 (998), 100 / 11029 (5841) | 153 / 1145, 201 / 3099 ms | 17, 8 |
| 65 | after | 57 / 42 (9), 44 / 49 (17) | 208 / 1466 (156), 110 / 3926 (3610) | 235 / 1550, 255 / 4176 ms | 19, 9 |
| 1013 | base | 52 / 29 (9), 56 / 27 (5) | 440 / 4370 (4088), 440 / 342 (247) | 183 / 5936, 191 / 1203 ms | 12, 12 |
| 1013 | after | 48 / 21 (4), 52 / 97 (21) | 492 / 896 (311), 228 / 71 (17) | 5 / 819, 293 / 979 ms | 13, 9 |

- **16 pairs:** the departures' re-uploads are gone: 2 and 8 ms of uploads in the cascade, against 411 and 339 ms
  (22 re-uploads of faces the warm-up had already uploaded). The face glow no longer uploads in the first flip. The
  16-pair cascade turn counts are not comparable: the 16-pair board's warm-up was still running into the measured
  phases in both builds (no loading screen in the seam), and `after` round 2 ran at load 35.
- **65 and 1013 pairs:** what is left in the cascade is the first raster of faces never drawn before (above), whose
  cost swings from 2 to 130 ms a call with the machine's load in both builds. The rasters' re-uploads in flips (0.4 to
  1.2 s at 65 pairs in the earlier `ab-*` rounds, before the back was pinned) do not occur in `after`.
- Frame times at this load do not separate the builds; the earlier `ab-*` and `ab3-*` rounds agree.

RT7 tablet (Mali-G57, `medium`, vsync-paced; two rounds each, interleaved):

| Pairs | | Idle max frame | Cascade p50 / max frame | Cascade turns in 5 s | Frames over 1 s, mount to cascade |
|---|---|---|---|---|---|
| 65 | base | 3607, 3169 ms | 354 / 4299, 303 / 3186 ms | 5, 11 | 2, 2 |
| 65 | after | 3708, 2916 ms | 202 / 607, 253 / 507 ms | 19, 19 | 1, 1 (the board's mount) |
| 1013 | base | 51, 51 ms | 202 / 489, 202 / 523 ms | 24, 24 | 4, 3 (in the mount phase) |
| 1013 | after | 51, 67 ms | 202 / 506, 202 / 641 ms | 25, 24 | 0, 0 |

- The cascade's worst frame at 65 pairs fell from 3.2 to 4.3 s to 0.5 to 0.6 s, and the turns from 5 to 11 to 19.
- At 1013 pairs `base`'s multi-second frames now fall in the mount phase, because the music finishes earlier in a
  short run than it did in §10's runs (which measured 3.5 to 3.7 s cascade maxima there). `after` has none.
- In the traced and profiled runs (`tdiag-*`), `after`'s idle and cascade profiles show no main-thread busy stretch
  over 0.55 s, and the day's music shows only its scheduling (tens of ms).
- The device: the foreground app before the runs was the Slack (Intune) sign-in and the media volume 0. Both were the
  same afterwards. The sign-in had restarted itself during the session (a new task id). Once, Chrome was left in front
  and the cleanup's back key went to the launcher; the sign-in came back to the front by itself. `tablet-ab.sh` now
  presses back only when Chrome is in front. The origins' storage was cleared, the adb forwards were removed, and no
  settings, accounts or apps were changed.

**Checks run.**
- `yarn typecheck`; eslint on the changed files.
- vitest: `tileTextures.test.ts` (three new tests, each failing with its fix undone), `dailyMusicRender.test.ts`
  (the oracle and the finishing), `cardDepartureResources.test.ts` (the effect's overlay shares the canvas without
  marking it changed), `cardElementFx.test.ts`, `distantCardLooks.test.ts`, `cardFaceDetail.test.ts`,
  `preloadStartupAssets.test.ts`, and the scene tests.
