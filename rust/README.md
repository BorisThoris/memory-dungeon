# rust/: the Rust rewrite

The plan is [`docs/rust-rewrite/PLAN.md`](../docs/rust-rewrite/PLAN.md); the latest parity numbers are in
[`docs/rust-rewrite/STATUS.md`](../docs/rust-rewrite/STATUS.md).

| Path | What |
|---|---|
| `md-core/` | The rules, ported from `src/shared`. No I/O, deterministic, builds to wasm32 and native. |
| `md-parity/` | The harness: replays TS-recorded traces through md-core and reports where they agree. |
| `md-render/` | The wgpu renderer: the board as one instanced draw over the card atlas, the HUD quads; `bake-atlas` bakes the atlas from the repo's art. |
| `md-render/src/cards/`, `md-app/src/cards/` | The cards: how they are drawn, and what each shows (pure, tested without a GPU), how it moves, the combo's fire. `bake-marks.mts` records the game's own painters and `bake-cards` packs them. |
| `parity/cards-gallery.mts`, `parity/cards-shots.mjs` | One card per marking and the test hall's rooms as runs, and pictures of them in the TypeScript game. md-app shows them with `?marks=1` and `?hall=<room>&step=<n>` (copy the rooms to `web/assets/hall/`). |
| `md-render/src/rooms/`, `parity/rooms.sh` | The painted rooms: a pure simulation held draw for draw to the TypeScript's, and its painter; `bake-rooms` packs their art. |
| `md-app/` | The game shell (winit loop, scenes, input, sound) over md-core and md-render, native and web (`md-app/web/build.sh`). The native game is silent unless built with `--features device`. |
| `parity/record.ts` | The TS recorder (soak players and test-hall walks), read-only imports of `src/shared`. |
| `md-audio/` | The day's music, composed and rendered to sound, the sound effects (`cues/`), and the mixer on kira. |
| `parity/record-daily-music.ts`, `parity/render-audio.mts`, `parity/audio.sh` | The composer's corpus from TS, the TS sound rendered in headless Chrome (no audio device), and md-audio's checks in one command. |
| `parity/run.sh` | One command: record, replay, and the red check. `--report` writes STATUS.md. |
| `md-wasm/`, `parity/build-wasm.sh` | md-core for JavaScript: `createRun`, `apply`, `reduceCommand` over JSON strings. |
| `parity/soak-dual.ts`, `parity/commands-dual.ts` | The soak and the command reducer on both cores live, TypeScript as the oracle. |
| `parity/gate.sh` | **Every check of the rules in one command.** Run it before committing a change to md-core. |
| `md-ui/` | Menus, HUD and sheets as quads: text, translations, layout, the screens. `bake-ui` and `bake-glyphs.mts` pack its art and fonts. |
| `md-platform/` | Saves and settings: `normalizeUnknownSaveData` ported exactly, `SaveData` typed with serde, the native (Electron's files) and web (`localStorage` keys) storage. |
| `parity/save-run.sh` | The save harness: captures the saves the TS tests use, records them and generated damaged/old saves through the TS (`record-saves.ts`), replays them through md-platform (`save-parity`), and the red check. |

```bash
rust/md-app/web/build.sh          # the web build into md-app/web (pkg/, assets/); serve that folder
(cd rust && CARGO_TARGET_DIR=target/render cargo run --release -p md-app -- --autoplay=tour --require-gpu=3090)
node rust/package.mjs               # the packaged game with Steam (linux or windows): rust/target/package/<platform>/Memory Dungeon
rust/parity/rooms.sh              # the painted rooms: record the TS frames, compare, red check
rust/parity/run.sh                 # record (SEEDS=1-4), replay, red check
rust/parity/run.sh --no-record     # replay the corpus already in rust/target/parity-corpus
rust/parity/run.sh --report        # and write docs/rust-rewrite/STATUS.md
```

A fresh checkout needs `node_modules` (a worktree: `ln -s <main checkout>/node_modules node_modules`). On the shared VM
keep cargo at `-j 4` or less (`JOBS=2`), and check `uptime` first.

## How to port a rule

1. **Port the TS function as it is**, one Rust function per TS function, named after it (`finalizeLevel` ->
   `finalize_level`), with a doc line naming the TS file. Same order of operations, same branches, same constants.
   Do not "improve" a rule while porting it: parity first, then a deliberate change in both.
2. **Fail closed.** Wherever the TS reads something the port does not cover yet (a mutator, a relic hook, a tile
   trait, a realm mechanic), return `unsupported("area.feature")` (a `Result<_, String>` that `?` turns into
   `Refusal::Unsupported`) *before* changing anything. Name features `area.thing` so STATUS.md groups them:
   `mutator.magpie_thief`, `relic.long_look`, `relic_pool.on_miss.scouts_cord`, `trait.heavy`, `realm.weather`.
   A gate is only safe if it is the exact condition under which the TS code would act; when in doubt, refuse.
3. **State.** `RunState`, `Board` and `Tile` (`md-core/src/state.rs`) type the fields ported code uses; every other
   field rides in `rest` untouched. When a ported rule needs a field, either promote it to a typed field or use the
   `rest` helpers (`run.nni("turnsThisFloor")`, `run.set(key, value)`, `tile.truthy("frost")`). Keep absent vs
   `null` vs `false` exactly as the TS writes them: `{...(cond ? { field } : {})}` means *absent* otherwise.
4. **JS numbers.** Everything is `f64`. `runNonNegativeInteger` is `state::nni`. `Math.round` rounds half toward
   +inf (`(x + 0.5).floor()`), not Rust's `round`. `Math.max`/`min` with NaN differ from `f64::max`: guard if NaN
   can occur. No `mul_add`. `**`, `Math.log2`, `Math.exp`, `Math.hypot` are not guaranteed to match: route them
   through one `jsmath` module and test it against Node on the inputs the rules use.
5. **Order.** JS arrays and object keys keep insertion order (integer-like keys first). Use `Vec`, `serde_json::Map`
   (`preserve_order`) or `IndexMap`, never `HashMap`/`HashSet` for anything iterated. Sorts: `sort_by` (stable).
   `Array.prototype.sort` with no comparator sorts as strings.
6. **RNG.** Only through `rng.rs` (`mulberry`, `pick_rng_index`, `shuffle_with_rng`, `hash_string_to_seed`), seeded
   with the same strings as the TS (`format!` the template literal exactly).
7. **Prove it.** `rust/parity/run.sh --no-record` before and after; the action's row must move from unsupported to
   matched, and nothing that matched may start to differ. A difference is a bug in the port until shown otherwise.
