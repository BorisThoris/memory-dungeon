# Memory Dungeon: rules for Claude sessions in this repo

A React + three.js memory-card roguelike (TypeScript, zustand, vitest, Playwright, Vite, Electron).
Rules here are the owner's decisions and the lessons that cost real time. They override defaults.

**Read [`AGENTS.md`](AGENTS.md) first: the core rules for every agent.** The realm's music is the
run's music on the settings' music volume; everything the combo drives climbs with it without end
(`comboDepth`, `comboSoftCap`); a painted room is never still, what falls in it lands, its
weather strikes in the background, and gold lies where it fell.

## Delivery

- Finished work goes to `main`: commit on the working branch, `git fetch` and merge `origin/main`,
  refresh the repo model, re-run the gate, then `git push origin HEAD:main` (and the branch). If the
  push is rejected because main moved (the meta-bot commits often), merge again and retry.
- Never reformat `package.json` or the graph JSON by rewriting the whole file: insert lines. The
  graph (`src/shared/gameplay-interaction-graph-data.json`) is 4-space indented and append-only in
  practice; a diff that is not pure additions is a formatting accident.
- Shell edits that contain backticks, `${}` or quotes: write a `.cjs` script to the scratchpad and
  run it with `node`, rather than a heredoc.

## Before every commit

1. `yarn regen` refreshes every generated file in the right order: the system diagrams (new files or
   import edges change the counts), the mechanics appendix and its snapshot (`-u`), then the repo
   model last (it hashes the others), then `ai:model:check` and `docs:system-diagrams:check`. It skips
   a generator whose inputs did not change since its last run and lists the files it changed. Run it
   bare, not piped through `grep`/`tail`, whose exit code would hide a failure. (The single scripts,
   `docs:system-diagrams`, `docs:mechanics-appendix`, `ai:model`, still work, in that order.)
2. `yarn ship:check` must exit 0: regen, then `typecheck`, every step of `gate:systems` and the whole
   `yarn vitest run`, all at once (`scripts/gate-run.mjs`). It names every failing step and prints
   the tail of its log; the logs are in `.gate-cache/logs/`. `yarn gate:systems` alone runs the gate's
   steps in parallel the same way; `yarn gate:systems:serial` is the old one-after-another chain.
   - A step that went green on exactly the same inputs is skipped (`.gate-cache/`, git-ignored; how a
     skip is decided is in `scripts/gate-cache.mjs`). `GATE_CACHE=0` or `--no-cache` runs everything.
   - Run it in the WSL VM: vitest takes a worker per core there and 2 on Windows; `GATE_JOBS` and
     `VITEST_MAX_WORKERS` lower the budget when the VM is busy.
   - The long sims run as shards: a gate step `node scripts/gate-shards.mjs <n> <command>` runs
     `<command> --shard=i/n` (gate-run queues each as a one-core task) and then `<command> --merge`,
     which folds every shard's items back in order and reports and checks exactly as the unsharded
     command (still runnable bare). A failing sim's report is in the merge's log, a crash in a shard's.
     A script joins by measuring through `measureSharded` (`scripts/gate-shard.ts`); see
     `sim-run-occupancy.ts` for the pattern. Aggregates stay whole: only independent items are split.
   - `yarn typecheck` is tsgo (`@typescript/native-preview`), which reports exactly tsc's errors here at
     a tenth of the time; `yarn typecheck:tsc` (or `TYPECHECK_TSC=1`) is tsc, and a checkout whose
     node_modules lacks tsgo falls back to tsc by itself.
   - The census files (whole-run sims, the soak) and the timing-sensitive ones (`ai-repo-model`,
     `release-checklist`, `gate-changed`, `gameplay-journal-cost`) are vitest's `census` project
     (`vitest.config.mts`): they run after the light files, a core each, five minutes a test. Beside
     the light files on every core they timed out on the VM's load. A new test that plays whole runs
     joins `CENSUS_TEST_FILES`. If one still times out on a loaded machine, re-run it alone first.
3. Player-facing Codex text changed: bump `ENCYCLOPEDIA_VERSION` in `mechanics-encyclopedia.ts`.
   A new `docs/**/*.md` file needs a row in `docs/internal-wiki/DOCS_CATALOG.md`.
4. Do not bump `GAME_RULES_VERSION` for a schedule-only change: it reseeds every baseline.
5. Added or changed English strings (`tr`, `tr.s`, `plural`): run `yarn i18n:fill` from Windows (it
   needs Ollama at 127.0.0.1:11434). It updates `en.json`, drops dead keys and drafts the six other
   catalogs, held to the glossary in `scripts/i18n/glossary.json`. Do not draft the catalogs by hand.
   A draft rejected twice is not written: rerun, fix the glossary entry if it is wrong, or write that
   one key by hand, and the next `fill` adopts it. `yarn i18n:fill:check` (also a vitest test) fails
   on a missing or stale key.

## Testing and bug avoidance (the tooling to use, not just to keep green)

- **Game lab** (`yarn -s lab`, the `game-lab` MCP server in `.mcp.json`, `docs/internal-wiki/GAME_LAB.md`):
  probe what a rule does with it instead of a scratch `tsx` script. Start a run by seed, rules version,
  pace or hall room, act through the game's own commands and hall steps, read the truth and
  player-visible boards, walk a room's script, autoplay floors with a soak player.
- **Test hall** (`src/shared/test-hall-rooms.ts`): one authored room per mechanic with a scripted
  walkthrough the rules must agree with. Dev route `/__hall` (Play, Run all, graph coverage),
  `/?hallRoom=<id>` boots a room, `window.__memoryDungeonE2e.startTestHallRoom(id)` is the seam,
  `yarn test:e2e:hall` loads every room in a browser. **A new or changed mechanic gets a room
  first**; probe the real behaviour with `yarn lab` before writing the expectations,
  and treat a mismatch between the rule text and the probe as a bug to chase (that is how Heavy's
  dead miss penalty was found). A step that cannot be played must fail the room, never no-op.
- **Soak** (`yarn soak [--seeds=200]`, `src/shared/run-soak.ts`): whole runs by four players
  (careful, average, sloppy, and one on the Wild setup who plays the joker), every action checked
  against named invariants, including the board inspector's "a way left to finish" (it caught the
  wild softlock). A new rule about run state gets an invariant there, and a new economy item or
  power gets counted in the report and required by `run-soak.test.ts`.
- **Playtest** (`yarn test:e2e:playtest`, `e2e/playtest.spec.ts`): whole runs from the main menu,
  a careful player through the store stop and a sloppy one to the results screen, no console
  errors allowed, screenshots of every transition in `test-results/playtest/`. Run it and **look at
  the screenshots** after any change a player sees; its first run found three results-screen bugs
  and the store sheet clipping its own descriptions.
- **Test pace** (`src/shared/descent-pace-rules.ts`, `src/renderer/testPace.ts`): on the test deployment
  (`memory-dungeon-test`) and anywhere with `?pace=fast`, a run jumps the Descent's ladder (1, 2, 4, 7, 9, 12,
  13, 18, 24, 25, 32, 40, 41, 50, 60). That reaches every act, the act bosses and the Warden in 15 floors.
  Dread and the miss bank's shelf are kept seed-honest across the jumps; the run counts no records, has no
  share key and wears a TEST tag. Its playtest walks from the menu to the Warden's win
  (`e2e/playtest.spec.ts`, `test-results/playtest/test-pace/`). Use it to look at anything deep.
- **Every tool is usable** (`e2e/tools-usable.spec.ts`): each dock tool pressed and its target picked
  through the board's own pick handler. A tool that acts on a miss (Gambit, Undo) needs the miss to
  wait: `MISS_DECISION_HOLD_MS` holds it while one is in hand, and tapping a missed card goes on.
  Headless WebGL runs at a few frames a second, so time-bound e2e steps stretch the run's
  `resolveDelayMultiplier` rather than trusting wall-clock waits.
- **Nothing streams in play** (`src/renderer/assets/preloadRunAssets.ts`, `e2e/asset-streaming.spec.ts`):
  card art, tiles, scene art, every sound, the music and every font face load at boot and the run's
  loading screen waits on them. A new asset a run uses must join that preload, or the e2e test that
  holds asset requests to zero fails. Its window opens when the loading screen lets the board mount
  (`noteRunBoardReleased`). On a loaded machine a step can hit its 12 s cap (`runAssetRelease`,
  logged as `run-asset cap`). The test then excuses only what that step's queue had not yet brought
  in, each file once.
- **How to add a mechanic now: a mechanic block** ([`MECHANIC_BLOCKS.md`](docs/internal-wiki/MECHANIC_BLOCKS.md)).
  1. `yarn new:mechanic <family>.<name> [--mutator <MutatorId>]` writes `src/mechanics/<name>/mechanic.ts`
     and `hall.ts`.
  2. Write the rules in `src/shared` as before; a new mutator id still goes in `contracts.ts`.
  3. Fill in every `TODO(scaffold)` in the block. One file holds the graph node and every edge touching it,
     the ledger entry, the census counters or the exemption, the hall rooms, the Codex copy (`tr.s`
     literals) and any soak invariants (`soak.ts`). Then write the hall room, which fails until written.
  4. `yarn mechanics:sync` writes the node and edges into the graph JSON (in place, or appended) and
     regenerates the indexes. Run `yarn i18n:extract` for new copy.
  5. `yarn mechanics:check` lists in plain words whatever still disagrees.

  Do not hand-edit a block mechanic's node or edges in the JSON, or the generated `src/mechanics/*index.ts`:
  sync overwrites them. To change a block mechanic, edit its block, then sync and check.
  **Every mechanic in the graph is a block** (95 since 2026-12-03); there is no legacy checklist left.
  The legacy files still hold what several mechanics share, and a block points at it: shared hall rooms
  stay in `test-hall-rooms.ts` (the block lists them by id in `hall.rooms`), shared or templated Codex
  topics stay in the encyclopedia (`codex.see`), soak invariants stay in `run-soak.ts`, and the
  `assemble*` slots keep the ledger and census order. `mechanic-accountability.test.ts` counts blocks.
  What `mechanics:check` still enforces: ledger `present` tokens that exist in source; a census counter
  or an argued exemption (over 40 characters, ending with a full stop); every `writes` read by some node;
  player-visible writes joined to `feedback.gameplay_hud` by a `displays` edge. Every hall room names at
  least one node (tested); the hall's coverage panel lists the mechanics still without a room - shrink it.
- **Every mechanic checked at least twice.** Each hall room is walked at its own seed and again at
  `TEST_HALL_RESEEDS`; a room whose script reads a random draw says why in `seedPinned`. The hall
  test fails a graph mechanic with fewer than two walks unless `TEST_HALL_CHECKED_ELSEWHERE` names
  where it is checked. `yarn sim:endless` plays every mutator, archetype, floor tag, trait and
  pickup on at least two floors, topping up from later seeds, and `--deep-floors` cherry-picks one
  floor per late board size (768 to 4096 pairs) instead of simulating a thousand floors.
- Shared rule code picks random indexes with `pickRngIndex` (`rng.ts`), never `Math.floor(rng() * n)`.
- A new `src/shared` module that ships nowhere needs a runtime importer or a named exemption in
  `scripts/shared-reach.ts`; one reached only by tests needs a script (`audit:test-only-modules`).
- A new package script that is a gate must be run by a composite gate or declared in
  `STANDALONE_GATES` (`scripts/gate-reachability.ts`).

## Driving the app

- Playwright's config serves on 5173. Headless probing: `page.evaluate` with
  `(await import('/src/renderer/store/useAppStore.ts')).useAppStore`, pass real functions (the CSP
  forbids `new Function`), give a cold Vite load `goto` timeouts of 180s. Restart the dev server
  after editing source: HMR serves a second store instance.
- The desktop Browser pane: `requestAnimationFrame` does not fire and a hidden pane is 0x0; front the
  tab and `resize_window` before measuring. If it will not navigate, fall back to headless Playwright.
- `e2e/gameplay-hud-layout.spec.ts` and `e2e/long-run-feedback-hud.spec.ts` read par and the mutators
  in the run-details disclosure since the slim run bar (2026-10-06); they pass at every size again.
- A fresh worktree needs `node_modules` junctioned to the main checkout's; if it looks half
  installed, another session is running `yarn install` - wait, do not reinstall over it.

## Game design decisions (the owner's, do not re-litigate)

- **Runs are punishing, and an average run reaches the Warden.** The miss bank (`miss-bank.ts`): 3 to
  open, +1 per floor clear and, from rules 73, +1 more per 7 pairs the floor holds; +1 per fifth link
  of a chain; each grant good for 3 floors; cap 4, +1 per 6 pairs on the floor (+1 with Deep
  Pockets). A miss costs what the turn charged in tries (two on a Heavy card); a miss on an empty
  bank ends the run. The owner's bar (2026-10-21, `gate:warden-reach`): at 15% misses half of runs
  reach floor 60; 20% and worse still end early. Tune survival against that gate, not against an
  older "a bad floor is never punishing" thesis or the earlier tighter bank.
- **The store is a stop**, opened on the floor-clear beat every third floor
  (`STORE_STOP_EVERY_FLOORS`), continued with Descend. It sells misses, peeks, shuffles, bombs and
  four relics (Deep Pockets, Gilded Chain, Long Look, Tallow Candle). Not a pause-menu screen, not a door.
- **Bombs** are aimed at the one face-up card, take its pair with no turn, miss or score, and never
  take the floor's last pair.
- **Mutators iterate during play** on a clock the player winds (turns, misses, matches) and show on
  the board; static generation swaps were rejected. The live ones: restless floor (floor 8, every
  third turn), skittish cards (floor 11, on a miss the two cards seen flinch one step), lantern
  light (floor 10, a match lights up to three neighbours until the next flip), plus the magpie,
  sticky fingers, spotlight and n-back. Build a new one the way these were: a rules module, a seam
  hook, a run counter, words for what the board cannot show, the full graph/census/ledger
  checklist, a hall room, and a look at it in the browser.
- Before tuning the pop, measure the matched vs popped share of a floor, not pairs per match.
- Only `classic` and `pass_and_play` ship; do not restore removed modes or their art.

## Local models (see the global CLAUDE.md for the full inventory)

This PC's RTX 3090 runs them offline; prefer them to paid APIs and to inventing content by hand,
and say which one was used.

- Summaries of files, logs and diffs, per-item batch work, first drafts, and **composition as data**
  (a test hall room layout, a palette, copy variants): the `local-llm` MCP (`delegate`,
  `delegate_batch`). Its output is untrusted: validate it and run the tests.
- Music and sound: **no AI generation** (owner, 2026-12-18). The ACE-Step pipeline is removed; the shipped
  tracks are kept as assets. New cues are CC0 recordings or procedural.
- Art: Z-Image-Turbo or SDXL; TTS: Kokoro; 3D: Hunyuan3D. Art rules: positive-only prompts,
  relightable layers, and no backdrops on the ink-and-paper screens (Collection, Codex, Profile,
  Inventory, Settings).
- **Weights live in one place; never download a second copy.** Ollama's only store is
  `E:\ollama\models` (`qwen3.8:27b-mtp-q4_K_M`, its 32K alias `qwen3.8:27b-capped`, `qwen3-coder:30b`);
  Hugging Face weights are in `D:\hf-cache`. The global CLAUDE.md's "Where the model weights live" lists
  the rest and says when a re-pull is right (only if `E:\ollama\models\blobs` is itself empty).
- `yarn i18n:fill` from the VM: Ollama listens only on Windows' 127.0.0.1, so run a relay that replays
  requests through Windows' `node.exe` and point `I18N_LLM_BASE_URL` at it (2026-12-08 used
  `http://127.0.0.1:11535/v1`).
