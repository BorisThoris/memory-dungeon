# Steam release plan (2026-11-27)

**Why now.** On 2026-11-17 the owner put Steam out of the production scope (`docs/PRODUCTION_AUDIT_2026-11-18.md`,
P1-9). On 2026-11-27 the owner said "we are now Steam partners", so Steam is back in scope, and this plan
replaces the Steam half of `STEAM_GAME_PLAN_2026-10-22.md`. It is a **delta**: it lists only what is still
open on `main` at `ae77906e`, checked in the code, plus what the market review
(`MARKET_REVIEW_2026-11-27.md`) and the store and traits redesign (`STORE_TRAITS_REDESIGN_2026-11-27.md`)
add. Anything already done is named once, so nobody does it again.

Sources: a read-only code audit of `main`; live Steamworks documentation read on 2026-11-27 (links inline);
the earlier Steam docs (`STEAM_READINESS.md`, `STEAM_CLOUD_SETUP.md`, `STEAM_DEMO_CYCLE.md`,
`qa/steam-package-smoke-checklist.md`). The claims that matter most were re-read in the code; those
are marked **checked**.

## Already in place (do not rebuild)

- steamworks.js 0.4.0 bridge in the main process with a mock fallback (`src/main/steam.ts`, `src/main/ipc.ts`,
  `window.desktop` in `src/preload/index.ts`).
- 49 achievements (31, plus eight on 2026-12-12 and ten on 2026-12-16), unlocked by rules and re-synced at boot (`src/shared/achievements.ts`,
  `src/shared/steam-achievement-api-names.ts`, `store/achievementPersistence.ts`). `yarn steam:partner-config`
  prints the Partner rows. Icon art exists in `project-media/steam/achievements/`.
- Rich presence (`src/shared/rich-presence.ts`, `hooks/useRichPresence.ts`).
- A single-file save with schema version, zod checks, quarantine of unreadable saves, export and import
  (`src/main/saveRepository.ts`, `save-recovery.ts`, `saveTransfer.ts`).
- Controller focus navigation on every screen, a 1280x800 fit contract with a 12 px text floor
  (`e2e/deck-controller-reach.spec.ts`, `e2e/ui-fit-contract.spec.ts`), keyboard rebinding, strong
  accessibility settings.
- A demo content lock (`src/shared/content-lock.ts`) and a wishlist link (`VITE_STEAM_STORE_URL`).
- `scripts/write-steam-appid.mjs` refuses App 480 in packaged builds; no auto-updater (correct for Steam).
- About 620 unit test files and 70 Playwright specs, the soak, the test hall, the gates.

## Owner inputs (nothing below blocks on them, but these decide dates)

| # | Decision | Default this plan assumes |
|---|---|---|
| O1 | Steam Direct app fee for Memory Dungeon: $100 per app. **2026-12-18: paid; the Memory Dungeon app exists, app id 5862720** ([landing](https://partner.steamgames.com/apps/landing/5862720)). The earlier note that the account's credit went to VoiceDrift had no source (no VoiceDrift app id is recorded anywhere) and is withdrawn; check Steamworks for an unused app credit. The waiting period before release counts from when the fee was paid. ([appfee](https://partner.steamgames.com/doc/gettingstarted/appfee)) | Paid this week |
| O2 | Target: February 2027 Next Fest (register by **Sun 10 Jan 2027, 23:59 PST**; Fest 22 Feb - 1 Mar) or June 2027 (14-21 June) ([feb_2027](https://partner.steamgames.com/doc/marketing/upcoming_events/nextfest/feb_2027)) | **Decided 2026-12-18: release as soon as possible, no Next Fest** (the February Fest was cancelled; June would push the release past 21 June). Timeline in `docs/steam/steam-launch-plan.md` > Launch timeline: target Thu 28 Jan 2027. |
| O3 | Price | $9.99 (the October plan's number), 10-15% launch discount |
| O4 | Demo as its own free app | Yes, for Next Fest |
| O5 | The custom global record on desktop: keep, replace with Steam leaderboards, or hide on Steam | Replace with Steam leaderboards on Steam; keep on web |
| O6 | Languages at launch: 7 machine-drafted locales, no native review (`docs/LOCALIZATION_PLAN.md`) | Ship English plus the locales that get a native pass; list only those on the store |
| O7 | The store and traits redesign shape (see its own doc) | Recommended option there |
| O8 | Who owns a Steam Deck for the hardware check | Unknown; the Kinhank and RT7 cannot stand in for a Deck |

## Workstream A: release blockers in code (P0)

| ID | What | Evidence | Done when |
|---|---|---|---|
| SR-A1 | **The demo build unlocks Steam achievements.** The main process reads `process.env.MEMORY_DUNGEON_BUILD_FLAVOUR` at run time (`src/main/index.ts:196`); `tsup.config.ts` has no `define`, so a demo started from Steam has the variable unset and runs as `full`. **Checked.** | `src/main/index.ts:196`, `tsup.config.ts`, `package.json` `package:win:demo` | The flavour is baked in at build time (tsup `define` or a generated constant); a unit test fails if a demo bundle reports `full`. **Done 2026-12-06 (5be036e0):** tsup `define`s the flavour and app id (`src/main/build-identity.ts`); `build-identity.test.ts` bundles a demo with esbuild and fails if it reports `full`. |
| SR-A2 | **The Steam overlay likely does not render.** `electronEnableSteamOverlay()` appends `in-process-gpu` and `disable-direct-composition`, but it runs inside `createSteamAdapter`, after `app.whenReady()`. GPU switches added after ready have no effect. **Checked** (the call site). | `src/main/steam.ts:47`, `src/main/index.ts:195` | The switches are appended at the top of the main module before `whenReady`; Shift+Tab opens the overlay in a packaged build started from Steam. **Code done 2026-12-06 (5be036e0):** `prepareSteamBeforeReady` (`src/main/steam.ts`) appends the switches before the instance lock and `whenReady`, packaged builds with a baked app id only. Shift+Tab in a packaged build started from Steam still needs a manual check. |
| SR-A3 | `restartAppIfNecessary` is never called, so the exe runs outside Steam. ([drm](https://partner.steamgames.com/doc/features/drm)) | `src/main/steam.ts` | Called before init in Steam builds only; `steam_appid.txt` stays out of the depot. **Done 2026-12-06 (5be036e0):** `restartAppIfNecessary` runs first in `prepareSteamBeforeReady` (a copy relaunching through Steam exits before the lock); the `steam_appid.txt` `extraFiles` entry is gone and a test keeps it out. The id is baked at build time instead. Not yet checked against a real depot. |
| SR-A4 | **No pause on alt-tab or the overlay** (P1-9, deferred on 2026-11-17). `putTheRunDown` fires only on `visibilitychange`/`pagehide`. Timers keep running behind the overlay. | `store/useAppStore.ts:1039-1058` | Window blur and the overlay-activated callback put the run down; an e2e or main-process test covers blur. **Blur done 2026-12-06 (5be036e0):** `installRunPutDownTriggers` adds window `blur`; store test and `e2e/pause-on-blur.spec.ts`. The overlay callback is blocked: steamworks.js 0.4.0 has no `GameOverlayActivated`, so the overlay pauses only where it takes window focus (manual check on Steam). |
| SR-A5 | **Done 2026-12-06:** `yarn steam` (`scripts/steam-depot.mjs`) writes the notices, builds the `dir` target, checks it (exe, app.asar contents, `steam_api64.dll`, notices, no web-only media) and stages content plus `app_build.vdf`/`depot_build.vdf` under `D:agent-workmemory-dungeonsteam-stage<full|demo>`, ids from `STEAM_APP_ID`/`STEAM_DEPOT_ID` or placeholders, `steam_appid.txt` left out; `yarn steam:upload` runs steamcmd from env (the owner's login). Was: **No SteamPipe pipeline.** Only an NSIS installer target; no `app_build.vdf`, depots or steamcmd scripts. | `package.json` `build` block | `yarn steam` builds the `dir` target, checks it and stages content plus `app_build.vdf` under `D:\agent-work\memory-dungeon\steam`; `yarn steam:upload` runs steamcmd from env. Copy the VoiceDrift pattern (`E:\Repos\voxshift`, `npm run steam`), which is live on Steam. |
| SR-A6 | The demo ledger advertises removed modes ("Daily Challenge, Puzzle sets and Meditation"). | `src/shared/contracts.ts:216-225` (`FULL_GAME_LEDGER`), `docs/REMOVED_MODES.md` | The ledger lists only what the full game has; a test ties it to `run-mode-catalog.ts`. **Done 2026-12-06:** `FULL_GAME_LEDGER` (`src/shared/content-lock.ts`, not `contracts.ts`) names Pass and Play, the mutators past Act I, and achievements with the collection; `content-lock.test.ts` fails if a full-game mode the demo lacks is missing or a removed mode is named. **Translated 2026-12-07:** the lock now holds ledger ids (`FullGameLedgerId`, so `content-lock.ts` stays a leaf) and `src/renderer/copy/fullGameLedgerCopy.ts` maps each to a `tr.s` line at render time, so the lines go through the seven catalogs; the SR-A6 test checks every non-demo mode has a `mode.<id>` line naming its catalog title. **Extended 2026-12-12:** four lines more (every starting kit, the whole relic shelf, the ban list, Today's descent; achievements now name leaderboards), each tied by the test to a lock field that is really locked (`docs/STEAM_DEMO_CYCLE.md` §7). The same pass removed the last code left by the four removed modes (dead copy keys, the meditation mutator-row helper, puzzle types, the `#Status_Daily`/`#Status_Puzzle` rich-presence tokens, stale e2e paths). |
| SR-A7 | **Done 2026-12-06:** window placement, display mode, graphics tier and UI scale live in `memory-dungeon-machine-local.json` (`MACHINE_STORE_NAME`, listed in `STEAM_CLOUD_EXCLUSIONS`); the synced save is written without them, and a one-time migration moves existing values (`migrateMachineLocalState`, `saveRepository.test.ts`). Was: Cloud would sync machine-specific state: `windowState`, display mode, graphics tier and UI scale live in the synced save. A Deck and a desktop would fight over them. | `src/main/saveRepository.ts`, `save-data.ts:35` | Per-machine settings move to a second, unsynced file; Auto-Cloud covers only the profile save. |
| SR-A8 | **Done 2026-12-06:** `build.files` excludes `dist/trailers`, `dist/artwork` and `dist/wip-assets` (vite already pruned `wip-assets`); the web deploy and the portfolio's reel URL are untouched; `yarn steam` fails if app.asar holds any of them. Was: `public/wip-assets` (5.5 MB) and `public/trailers/reel.mp4` (7.2 MB) ship inside every build. | `public/` | Excluded from the desktop bundle, or moved out of `public/`. |

## Workstream B: Steamworks configuration (owner on the Partner site, an agent prepares every row)

| ID | What | Notes |
|---|---|---|
| SR-B1 | Enter 31 achievement rows and icons. | The icons in `project-media/steam/achievements/` are **64x64**; Steam's achievement icon spec is commonly 256x256 JPG, but the subagent did **not** verify that (check [achievements](https://partner.steamgames.com/doc/features/achievements)). Re-render at the documented size. **Icons done 2026-12-07:** Steam's guide asks 256x256 (PNG preferred, JPG accepted, 64x64 minimum); `project-media/steam/achievements/` now holds `<API name>_ACHIEVED.jpg` and `<API name>_UNACHIEVED.jpg` at 256x256 for all 31, Steam's bulk-upload names, cut by `scripts/card-pipeline/steam-achievement-icons.py` from the 2026-10-24 Z-Image takes (AI-generated: disclose in SR-B6). **API names fixed 2026-12-07** (before any row was entered, so free): the two score names now state their thresholds. In-game id `ACH_SCORE_THOUSAND` ("Gold Mind", 10,000 points) is Steam API name `ACH_SCORE_TEN_THOUSAND`; in-game id `ACH_SCORE_TEN_THOUSAND` ("Vault Mind", 100,000 points) is `ACH_SCORE_HUNDRED_THOUSAND` (note the reuse: the old 100,000 name now names the 10,000 achievement). Likewise in-game id `ACH_CHUNK_SIX` ("Fourfold", four pairs from one break since the pop was capped, `CHUNK_SIX_PAIRS = 4`) is Steam API name `ACH_CHUNK_FOUR`. The in-game ids, save data and player-facing names are unchanged; only `steam-achievement-api-names.ts`, the icon files (git mv), the icon manifest (`steamApiName`) and `achievements.md` moved. `steam-partner-config.test.ts` now reads the number words of every API name and asks the real unlock evaluator that the number unlocks it and one less does not, so a name and its rule cannot drift again; it also holds the icon manifest's `steamApiName` and the icon files to the API names. The count is 31 everywhere (`STEAM_READINESS.md` fixed in SR-D3; `RELEASE_CHECKLIST.md` names no count; the store page's "32" was a grep artifact, corrected). **Owner:** enter the 31 rows on the Partner site from `project-media/steam/achievements/achievements.md` (or `yarn steam:partner-config`) and bulk-upload the 62 icons from the same folder; their file names assign them. The folder now holds 78 icons and `achievements.md` 39 rows: the other eight are SR-B1b's. |
| SR-B1b | **Owner: enter eight more achievement rows (added 2026-12-12, 39 in all).** | The Partner site needs one row and two icons each, API name = id: `ACH_KIT_KEEPER` (Packed for the Halls), `ACH_KIT_EVERY` (Every Satchel), `ACH_DAILY_CLEAR` (Today's Mark), `ACH_DAILY_WARDEN` (The Day's Warden), `ACH_BANNED_WARDEN` (Barred Path), `ACH_FULL_HANDS` (Full Hands), `ACH_RELIC_CHORUS` (Three Voices), `ACH_PENDULUM_FULL` (Fourth Swing). Descriptions: `yarn steam:partner-config` or `project-media/steam/achievements/achievements.md`; icons `<API name>_ACHIEVED.jpg` / `_UNACHIEVED.jpg` (256x256) in the same folder. Until a row exists Steam refuses the unlock (`achievement.activate` returns false, `steam.ts`); the save keeps it and the boot re-sync (`achievementPersistence.ts`) sends it again once the row is there. Why these eight: `ACHIEVEMENTS_VARIETY_2026-12-12.md`. |
| SR-B1c | **Owner: enter ten more achievement rows (added 2026-12-16, 49 in all).** | One row and two icons each, API name = id: `ACH_KEEPER_NO_MISS` (Clean Halls), `ACH_CARTOGRAPHER_NO_MISS` (True Chart), `ACH_WARDEN_NO_MISS` (Unblinking), `ACH_CHAIN_THIRTY` (Thirty Links), `ACH_THREE_MUTATORS_NO_MISS` (Unshaken), `ACH_PAR_FIFTEEN_UNDER` (Fifteen Under), `ACH_ZONE_FOUR_PERFECT` (Whole Zone), `ACH_CONFLUENCE_NO_MISS` (Two Skies), `ACH_REALM_DEPTH_TEN` (Ten Deep), `ACH_FLOOR_GOLD_HUNDRED` (Hundredfold Clear). Every number in these names is the rule's threshold (held by `steam-partner-config.test.ts`). Descriptions: `yarn steam:partner-config` or `project-media/steam/achievements/achievements.md`; icons `<API name>_ACHIEVED.jpg` / `_UNACHIEVED.jpg` (256x256, AI-generated, local Z-Image-Turbo) in the same folder. Why these ten: `ACHIEVEMENTS_MASTERY_2026-12-16.md`. |
| SR-B2 | Rich presence localization file with `#Status_Menu`, `#Status_Run`, `#Status_Endless`. | Without it Steam shows nothing. **Code done 2026-12-06:** the upload-ready file is `project-media/steam/rich_presence_english.vdf` (written by `yarn steam:partner-config --write`, held to the tokens by `steam-partner-config.test.ts`). Presence used to send `#Status_Endless` for every run (the one mode is `endless` internally); a Descent run now sends `#Status_Run` ("In the Descent — floor N") and only a run past the Warden `#Status_Endless`. Owner: upload the file under Community > Rich Presence. |
| SR-B3 | Auto-Cloud: root `WinAppDataRoaming`, subfolder `Memory Dungeon`, file `memory-dungeon-save.json`, quotas. Round-trip a save on two machines (one under Proton). | Lands after SR-A7. ([cloud](https://partner.steamgames.com/doc/features/cloud)) |
| SR-B4 | Stats: none are sent today. Add the few that a Steam profile and later trading cards read (runs, floors, Warden falls). | Optional for review; cheap. **Code done 2026-12-06:** at a recorded run's end the profile totals go to `STAT_RUNS_FINISHED`, `STAT_DEEPEST_FLOOR`, `STAT_WARDEN_CLEARS` (`src/shared/steam-stats.ts`; main raises, never lowers, skips a stat Steam does not know, sends nothing from the demo). Owner: create the three as INT, Set By Client, Increment Only (`yarn steam:partner-config` prints the rows; also in `STEAM_READINESS.md`). |
| SR-B5 | **Steam leaderboards** for the seeded/shared run and best score, replacing the custom worker on Steam (O5). steamworks.js 0.4.0 (last npm release 2024-08-06) has no leaderboards; the fork `@pipelab/steamworks.js` 0.12.2 (2026-06-02) adds `findOrCreateLeaderboard`/`uploadScore`/`downloadScores`, or use the koffi flat API as Ringer 3D did (mind its manual-dispatch trap, memory `ringer3d-steam-build`). | Scores are still client-reported on Steam too; that is normal for the genre. **Done in code 2026-12-08:** the fork, installed under the name `steamworks.js` (yarn alias), so imports, mocks and packaging paths are unchanged; the overlay keeps 0.4.0's `disable-direct-composition` switch, which the fork dropped. Boards `LB_BEST_SCORE` and `LB_DEEPEST_FLOOR` (`src/shared/steam-leaderboards.ts`; a daily board would be one more row there), uploaded once per recorded clean run, shown with World and Friends tabs in the menu's records badge on the Steam build; the browser keeps the Cloudflare record. Owner: create and publish the two boards (`yarn steam:partner-config`), then the checks in `docs/STEAM_READINESS.md` > Not yet answered. |
| SR-B6 | Content survey including the **AI disclosure**: pre-generated art (Z-Image/SDXL pipeline), ACE-Step music and machine-drafted translations must be disclosed. ([contentsurvey](https://partner.steamgames.com/doc/gettingstarted/contentsurvey)) | Owner signs off the wording. **Drafted 2026-12-07:** [`STEAM_CONTENT_SURVEY_2026-12-07.md`](STEAM_CONTENT_SURVEY_2026-12-07.md) has every survey answer, the store-page AI statement ready to paste and the evidence for each asset. Nothing is submitted. Two items to settle before signing: the Ballance reference audio behind the cues and the run and menu loops (`scripts/audio-pipeline/RIGHTS.md`), and the About screen crediting Z-Image for the SDXL card faces. |
| SR-B7 | Store and library art: header 920x430, small 462x174, main 1232x706, vertical 748x896, library capsule 600x900, hero 3840x1240 (safe 860x380), logo PNG; at least 5 gameplay screenshots at 1920x1080. ([standard](https://partner.steamgames.com/doc/store/assets/standard), [library](https://partner.steamgames.com/doc/store/assets/libraryassets)) | No text but the title on capsules. Screenshots from the playtest/test-pace captures, not the menu (the current `project-media` shots are menu-only and carry the Reduce Motion banner). **Capture tool 2026-12-16:** `e2e/steam-store-shots.spec.ts` plays a real Classic run at 1920x1080 on the GPU, Reduce Motion off, no TEST tag, and photographs study, turns, clears, the store and the doors into `STORE_SHOTS_OUT` (skipped without it; how to run in its header). Proven on two floors (10 frames in 3 minutes, `D:\agent-work\memory-dungeon\2026-12-16-store-shots\t1`). Still open: a long take, picking five or more, and the capsules. |

## Workstream C: Steam Deck and input (P1)

| ID | What | Evidence |
|---|---|---|
| SR-C1 | Start fullscreen at the display's size on the Deck (`utils.isSteamRunningOnSteamDeck()`); today the default window is 1600x960, windowed. | `src/main/window-bounds.ts`, `save-data.ts:35`. **Code done 2026-12-06:** `resolveStartupWindow` opens a Deck fullscreen at the primary display's bounds, ignoring stored placement; saving settings keeps it fullscreen (`resolveEffectiveDisplayMode`, `ipc.ts`) without rewriting the stored mode. Cost: Settings > Window Mode does nothing on a Deck, Desktop Mode included (hide or relabel it there if that matters). Unit-tested with the steamworks mocks; a real Deck is SR-C4. |
| SR-C2 | **Done 2026-12-06.** Controller glyphs: prompts follow the last input. After a pad press (`useGamepadNavigation` sets `lastInputDevice.ts` with `data-gamepad-active`) the Controls list, the pause line and the dock titles show original inline-SVG glyphs (`GamepadGlyph.tsx`: A/B/X/Y, bumpers, Menu, View, d-pad, left stick); a real key or pointer press turns them back into keys. Nothing is fetched, so the boot preload needs no entry. The Deck face (L1/R1 bumpers) shows only for a raw Deck pad id; under Steam Input the Deck presents an Xbox-layout pad and gets Xbox glyphs (same face buttons and Menu/View). Tests: `lastInputDevice.test.tsx`, `GamepadGlyph.test.tsx`, `e2e/controller-glyphs.spec.ts` at 1280x800. ([compat](https://partner.steamgames.com/doc/steamdeck/compat)) | Not done: armed-tool lines still say "press Escape to cancel" (B does that); the Steam Input glyph API (`GetGlyphForActionOrigin`) is not used, so Deck detection by pad id is unverified against review. |
| SR-C3 | The on-screen keyboard (`showFloatingGamepadTextInput`) for the record name input. | `GlobalRecord.tsx:75`. **Code done 2026-12-06:** focusing or clicking the name field asks main (`showGamepadKeyboard`) for Steam's single-line floating keyboard placed clear of the field, on a Deck or with a pad plugged in; a no-op in the browser and without Steam. Not yet seen on a Deck (SR-C4). |
| SR-C4 | Proton run of the packaged Windows build, then a real Deck (O8). Ship Windows only; skip a native Linux Electron build. | **Headless half done 2026-12-17:** Valve's criteria as a checklist in [`docs/steam/steam-deck-verified.md`](../steam/steam-deck-verified.md); `e2e/steam-deck-readiness.spec.ts` walks the whole game pad-only at 1280x800 and 1280x720 and audits every screen. Left for the Deck: Proton start-up, 30 fps on the default tier, Steam Input glyphs, the floating keyboard typing into each field, legibility in the hand, suspend and resume. |
| SR-C5 | Readability at 7 inches: the dock shows **12 tools** by floor 7 (shuffle, swap, row, pin, peek, meteor, bomb, ignite, carve, hold, undo, fit), and the trait marks are small rails. `STEAM_READINESS.md` already lists trait legibility as needing real hardware. | Capture 2026-11-27, floor 7 at test pace **Checked 2026-12-07:** the bar for 1280x800 at ~215 ppi is text at least 12 CSS px (`scripts/min-type-size.ts`, over Valve's 9 px), trait marks at least 22 px long, 9 px per glyph and 4 px apart at floor 60 (`traitMarkLayout.ts`, held by `e2e/ui-fit-contract.spec.ts`'s `steamdeck` window), and dock targets 56x44 CSS px (`.tool`). All 13 dock labels fit 56 px in English; measured from Lora's metrics, seven translations ran wider and split mid-word, so five got shorter synonyms (de Schmelze, Zünden; es Cambio; pt-BR Tormenta; ru Плавка). pt-BR "Embaralhar" still wraps (the glossary fixes the word), fr "Coup d'œil" breaks at its space. A real Deck look stays with SR-C4. |

## Workstream D: quality and release engineering (P1)

| ID | What |
|---|---|
| SR-D1 | **Done 2026-12-06:** `.github/workflows/ci.yml` runs `ai:model:check`, then `typecheck`, `gate:systems` and the whole `vitest run` (one `gate-run`) on every push to `main`, on its own WSL x64 runner `DESKTOP-L88DO2P-wsl-x64-md` (the BBeats runners are registered to BBeats only; same script, Nice 10, owner's OK 2026-12-06). 6 workers, one run at a time (a newer push replaces a queued run, a running one finishes), meta-bot and docs-only pushes skipped, `node_modules` kept between runs. The job re-hashes the meta-bot's files (`public/og-image.jpg`) in its own copy of the repo model, so the bot moving `main` cannot fail it. First green run: 47597021634 (`be350c39`), about 7.5 min of gate after install. |
| SR-D2 | **Done 2026-12-06:** `yarn qa:steam-smoke` in the WSL VM (`scripts/qa-steam-smoke.sh` builds the Linux `dir` target and runs `scripts/qa-steam-smoke.mjs` under `gpuq xvfb-run`, audio muted) plays the packaged build to floor 2 on a throwaway profile and checks the save, the crash log, a clean quit and Continue after a restart; passes and timings in [`docs/qa/steam-package-smoke.md`](../qa/steam-package-smoke.md) (first pass: loading screen 62 s on the VM at load 50). The Windows exe's smoke test stays manual until a Windows runner with its own display and audio exists. Was: A packaged smoke test in the isolated window station (the `scripts/qa-steam-shell.mjs` pattern from Ringer 3D): the `dir` build starts, a run reaches floor 2, the save is written, the crash log is empty. Record each pass in `docs/qa/steam-package-smoke.md`. Time the "Dealing the board" loading screen on a cold start: it waits for every asset (`preloadRunAssets.ts`), and on 2026-11-27 four of five playtest runs on the VM's dev server timed out on it at 30 s (`startClassicFromMenu`). The 2026-11-18 audit blamed a dev-server stall for the same kind of hang; the packaged build on a Deck-class machine has not been timed. |
| SR-D3 | **Done 2026-12-06.** Reconcile the stale docs in one pass: `STEAM_READINESS.md` (17 achievements, "no second language", Electron 41), `RELEASE_CHECKLIST.md` (20 achievements, "languages undecided"), `LEADERBOARDS_DEFERRAL.md` (deferred, though a global record ships), `STEAM_DEMO_CYCLE.md` §3.1 ("main does not compile"; check it). |
| SR-D4 | **Done 2026-12-06:** `parseSaveExport` resets imported `debugFlags` to the defaults unless the build is a dev build (`keepDebugFlags`, `saveTransfer.test.ts`); the comment sits beside it. Was: `Settings.debugFlags` (board reveal) can be set by an imported save: strip it on import in release builds. `?combo2=1` and `?pace=fast` reach only the web build (`app://` never sees them): fine, but say so in a comment. |
| SR-D5 | **Done 2026-12-06:** [`STEAM_ROLLBACK.md`](STEAM_ROLLBACK.md). A release rollback recipe: Steam branch `beta` for each candidate, `default` only after the smoke test; keep the previous build id to set live again. |

## Workstream E: legal and content (P1)

| ID | What |
|---|---|
| SR-E1 | **Done 2026-12-06:** `THIRD_PARTY_NOTICES.md` (written by `yarn notices`, `scripts/third-party-notices.mjs`, every production package's licence text plus fonts, CC0 sounds, ACE-Step MIT, Electron/Chromium, Steamworks SDK) ships beside the exe; the unused CC-BY template is deleted. A `THIRD_PARTY_NOTICES` file in the build: fonts (OFL), Kenney (CC0), ACE-Step (MIT, `third_party/ACE-Step-1.5/LICENSE`), Electron/Chromium notices; fill `scripts/audio-pipeline/samples/ATTRIBUTION.template.txt` or delete it. Settings > About already credits some of these (`copy/aboutCopy.ts`). |
| SR-E2 | **Done 2026-12-06** (live once the site is deployed). `privacy.html` covers the Steam build: what the global record or Steam leaderboards send, local crash logs, Steam Cloud. |
| SR-E3 | Native review of each locale listed on the store (O6); the store page lists only reviewed languages, since review checks every listed language. |
| SR-E4 | No cognitive-benefit claims anywhere (the Lumosity FTC case, noted in `MARKET_SIMILAR_GAMES_RESEARCH.md`). The tagline "Test your mind" is fine; "train your memory" is not. **Done:** `health-claims-audit.test.ts` scans every shipped string for a cognitive or medical benefit claim; the store page copy (SR-B7) still needs the same read by hand. |

## Workstream F: store page, demo and marketing (owner plus agents)

- **Coming Soon page as early as possible.** Valve says wishlists gathered early convert like late ones; the
  page must be public at least two weeks before release, and its review takes 3-5 business days
  ([releasing](https://partner.steamgames.com/doc/store/releasing), [coming_soon](https://partner.steamgames.com/doc/store/coming_soon)).
- **Trailer**: gameplay first (Steam cuts microtrailers from the first trailer), H.264/AAC, 1080p, 30 or
  60 fps ([trailer](https://partner.steamgames.com/doc/store/trailer)). Show the cascade, a Fever combo, a
  store build snowballing, the Colossus and the Warden. The repo's trailer pipeline (`yarn trailers`) and the
  test-pace playtest already reach every act.
- **Demo**: its own free app, reviewed separately; the one-time wishlist email goes out within two weeks of its
  first release ([demos](https://partner.steamgames.com/doc/store/application/demos)). The content lock exists;
  SR-A1 and SR-A6 must land first.
  **Lock audited 2026-12-12** against the December features (`docs/STEAM_DEMO_CYCLE.md` §7): one starting kit open
  (the Seer's Satchel) and the rest labelled for the full game; nine of the 28 shelf relics held back as the run's ban
  list; the ban list and Today's descent closed and shown as teasers; no Steam board read or written and no web record
  claimed from the demo; a build refuses a demo carrying another app id than `STEAM_DEMO_APP_ID`. The SR-A6 ledger
  lists each of these. `yarn test:e2e:demo-flavour` walks the demo in a browser.
- **Benchmarks** (sourced): the median February 2026 Next Fest demo gained about 200 wishlists and the top 5%
  about 7,000 ([GameDiscoverCo](https://newsletter.gamediscover.co/p/who-won-february-2026s-steam-next)); the
  median demo-player-to-wishlist rate was 19.3% ([Zukowski survey, June 2026](https://howtomarketagame.com/?p=6442)).
  The "7,000 wishlists to reach Popular Upcoming" rule of thumb is unverified.
- **Store copy**: lead with what no competitor has: a memory game whose matches set off cascades and whose
  build snowballs (see `MARKET_REVIEW_2026-11-27.md`, positioning).

## Workstream G: the game itself, before launch (P0 for reviews)

From the market review and the store and traits redesign:

1. **Store and traits** (`STORE_TRAITS_REDESIGN_2026-11-27.md`): the owner's named weak point, and the
   one most often named by players of comparable games.
2. **Readability of the systems already in the game**: by floor 7 the board shows a goal chain, the Dread tier,
   a boss banner, a new-mechanic banner, the combo ladder, weather, counters on cards and 12 tools. The soak
   counts about 40 named systems. The `back-to-the-base` dogmas (one number, one meaning; systems read as one
   game) apply again before launch: decide which systems a first run meets, and in what order.
3. **The first session** (the October plan's open item, still open): a cold player causes a cascade in the
   first 90 seconds and wants run two.
4. **The end of a run says it twice**: the run-end cinematic offers Play again, Rematch, Main menu and Results,
   then the results screen offers Play again, Rematch and Main menu again (playtest screenshots 2026-11-27).
   One of the two should carry the choices.

## Timeline (superseded 2026-12-18)

The owner chose to release as soon as possible without Next Fest; the current timeline is in
`docs/steam/steam-launch-plan.md` > Launch timeline (target Thu 28 Jan 2027). The February plan below is kept for the record.

### The February plan (no longer followed)

| Week | Dates | Work |
|---|---|---|
| 0 | 27 Nov - 4 Dec | O1 fee paid. SR-A1, A2, A3, A6 (small code fixes). Start capsule art and screenshots. Content survey draft. Store/traits decision (O7). |
| 1 | 7 - 11 Dec | Submit the store page for review **by Thu 10 Dec** (holiday staffing at Valve is unverified, so do not slip). SR-A5 SteamPipe, SR-D1 CI. |
| 2-3 | 14 - 24 Dec | Coming Soon live. Trailer v1. Demo app created. SR-A4, A7, B1-B3 on the Partner site. Store/traits redesign build starts. |
| 4-6 | 28 Dec - 15 Jan | Register for Next Fest **by 10 Jan** (go/no-go). Deck work (C1-C5), leaderboards (B5), smoke test (D2). Store/traits redesign behind a rules flag, soak and gates green. |
| 7 | 18 Jan | Submit the demo build and page for the Press Preview. |
| 8-11 | 19 Jan - 19 Feb | Demo released before 11 Feb; press and streamer emails from about 28 Jan. Native locale review. |
| 12-13 | 22 Feb - 1 Mar | Next Fest: stream, patch the demo daily, read every review and Discord post. |
| 14-19 | Mar - mid Apr | Fix what the Fest found; submit the full build by about 22 Mar; launch discount set; release about **Thu 15 Apr 2027** (clear of the Spring Sale, 18-25 Mar). |

Avoid launching into the Winter Sale (17 Dec - 4 Jan) and the Spring Sale.
