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
  parity/       the TS recorder (tsx scripts that import src/shared read-only and write traces).
  -- later --
  md-render/    wgpu renderer: board (instanced), rooms (layers, life, weather), effects, the pixel style.
  md-ui/        menus, HUD, sheets: layout + cosmic-text, AccessKit tree.
  md-audio/     music and cues.
  md-platform/  saves, settings, Steam, web storage; one trait, a native and a web impl.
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

### 2.5 Audio

- `kira` (MIT/Apache) natively and on the web (it plays through Web Audio there), or `cpal` + our own mixer if
  kira's web start-up is too slow. The rules in AGENTS.md rule 1 hold: the realm's loop or the day's piece on the
  music bus, crossfades between realms, the Fever duck, everything preloaded with the run.
- The day's music (`daily-music-composer.ts`) is pure: it ports to Rust like the rules, with its own parity test
  (same notes for the same install key and date).
- No AI-generated music or sound (owner, 2026-12-18).

### 2.6 Saves

- **Keep the current save format.** `SaveData` (`save-data.ts`, `SAVE_SCHEMA_VERSION`) is JSON; `md-platform`
  reads and writes the same JSON with `serde`, through a port of `normalizeUnknownSaveData` (the boundary that
  tolerates old and damaged saves). A player's Steam Cloud save and web save carry over with no migration step.
- A parity test loads every save fixture the TS tests use and checks the normalized result is equal.
- Natively the file lives where Electron's does today, so Steam Cloud's Auto-Cloud rows (`STEAM_CLOUD_SETUP.md`)
  stay valid. On the web, `localStorage`/IndexedDB under the same keys.

### 2.7 Steam and Electron

- The Steam build becomes a native Rust binary (Windows, Linux/Deck; macOS later). `steamworks-rs`
  (MIT/Apache) replaces `steamworks.js` for achievements, leaderboards, cloud and overlay.
- Electron is retired once the native build passes the packaged smoke test (`docs/qa/steam-package-smoke.md`).
  Until then, an intermediate option costs little: Electron can host the wasm build unchanged, since it runs the
  web build today.
- The Android TWA keeps wrapping the web build.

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
- **Proof of play:** a test player (`--autoplay=slice`, `?autoplay=slice`) taps through the same hit-test path,
  makes one deliberate miss and plays floor 1 to its clear and into floor 2, printing `SHOT <name>` at six moments;
  `md-app/xvfb-play.sh` (native, Xvfb + `import`) and `md-app/web/headless.cjs` (headless Chrome, Playwright)
  screenshot them. `--require-gpu=3090` refuses any other adapter, software ones included.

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
- **The turn is, on big boards.** A turn on a 2048-card floor costs 0.5 to 0.9 s (the p95 and max above are the
  frames that apply one). "Rules" is the test player's tap, `md_core::apply` and md-app's re-read of the run
  (card views, HUD, layout) together; they were not timed apart. Suspected: md-core cloning and walking the whole
  run, JSON-backed `rest` maps included, on each action (not profiled). Split and profile it before 1024-pair
  floors can meet the exit criterion.
- **The native path measured here is not a game path.** On Xvfb, Mesa's d3d12 GL driver spends 30 ms in submit and
  about 50 ms in present even for 32 cards, the same at 2048; most likely the frame is read back and copied through
  the X server (not profiled).
  Native numbers need a real display: Windows D3D12/Vulkan or a Linux desktop.
- Headless Chrome on the loaded VM runs rAF at about 5 frames a second, so the interval column is the harness, not
  the game; WebGPU was not offered headless, so the web numbers are wgpu's WebGL2 backend.
- Not the Phase 3 exit's numbers: the TS build was not measured beside it, nor the tablet.

**Remaining for Phase 3:**
- The painted rooms: the realm layers, their life and weather, gold that lands and lies (AGENTS.md rules 2 to 4),
  with their tests ported; the act backdrops.
- The pixel-art style (`feat/pixel-art-style`): its shaders to WGSL, the powder sim in Rust, the sprites as assets.
- Card effects: the 3D tilt and flip with lighting (normal and roughness maps), the match pop, shatter, the miss
  flinch, the combo and Fever feedback, particles, the floor-clear and descent transitions.
- Every card face the TS game draws: per-symbol art, suits, traits, mutator marks (frost, vines, masks, sticky,
  spotlight, lantern), the wild card, findables; the dock (tools, powers, store stop) and their targeting.
- Phone viewports (390 x 844, 844 x 390 at DPR 3), the render scale and pixel budget, the `lean` and `still` tiers.
- A compressed atlas (the PNG is 5.5 MB; KTX2/Basis or WebP decoded by the browser) and per-look baking.
- The turn cost on big boards (above): 0.5 to 0.9 s on a 2048-card floor, md-core's apply and the host's re-read
  not yet timed apart.
- Native frame times on a real display (Windows D3D12/Vulkan, a Linux desktop): Xvfb's copy path dominates here.
- WebGPU in a headed browser and Vulkan/DX12 natively on Windows, measured; start-up on the RT7 tablet.
- The exit's side-by-side screenshots against `e2e/playtest.spec.ts` and frame times against TS at 16, 65 and 1024 pairs.

Phases 3 to 5 can run in parallel once Phase 2 is done; Phase 1 is the long pole, since the rules closure of the
core loop alone is about 300 files and 49k lines of TypeScript *(measured: the import closure of
`gameplay-core.ts`, `game.ts` and `run-store-rules.ts`)*.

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

## 5. Parity status

See [STATUS.md](STATUS.md), regenerated by `rust/parity/run.sh --report`.

## 6. Risks

- **Schedule.** The Steam launch ships the TS game; this plan does not compete with it for the release. The
  rewrite is a long project (the study estimated 40 to 80 person-weeks for a full rewrite).
- **Two implementations while porting.** Every rules change on `main` during the rewrite has to be ported too.
  The parity harness catches what is missed, as long as it records from the current `main`.
- **Floats.** Section 2.2. If a transcendental routine cannot be matched bit for bit, that rule changes in TS
  first, as one rules bump.
- **Accessibility and phones** are the two places a canvas-drawn game regresses most easily; both have exit
  criteria of their own.
