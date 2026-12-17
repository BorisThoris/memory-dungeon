# Steam readiness

Written against the repository, not against a wish list. Every "done" row names the code or the
gate that makes it true; every gap says what is missing rather than when it will land. Update this
file in the same change that moves a row.

The neighbouring documents cover other ground: `STEAM_DEMO_CYCLE.md` is the demo-scoping research
and the demo/full content matrix, `MARKET_SIMILAR_GAMES_RESEARCH.md` the genre comparables. This
file is only about whether the build clears a launch checklist. The open release work is listed in
`product/STEAM_RELEASE_PLAN_2026-11-27.md`.

## Platform surface

| Item | State | Where |
|---|---|---|
| Full controller support | **Done.** A directional focus driver runs every screen from a pad. Directions move the focus ring by geometry rather than tab order; the board region keeps first refusal on a direction and hands it back at its edge, so the ring is never trapped. | `src/shared/gamepad-input.ts`, `src/renderer/input/`, `src/renderer/hooks/useGamepadNavigation.ts`, `e2e/controller-navigation.spec.ts` |
| Steam Deck Verified, headless half | **Passes 2026-12-17.** The whole game walked pad-only at 1280x800 and 1280x720: every control reachable by the d-pad, focus always visible, no text under 9 px, no keyboard words in front of a pad, Steam's keyboard on every text field. What only a Deck can confirm is listed in the checklist. | `docs/steam/steam-deck-verified.md`, `e2e/steam-deck-readiness.spec.ts` |
| Steam Deck resolution | **Verified.** 1280x800 is one of the fit contract's viewports, so all 22 surfaces are held to fitting it with no scrollbar, no sub-12px text, no clipped text and nothing below the fold. | `e2e/ui-fit-contract.spec.ts` |
| Every other resolution | **Verified** at 1440x900, 1024x768, 834x1112, 390x844 and 812x375 by the same contract. | `e2e/ui-fit-contract.spec.ts` |
| Window size and position | **Done.** Restored across launches, clamped back onto a display that still exists, and never stored below the size floor. | `src/main/window-bounds.ts`, `src/main/index.ts` |
| Steam Deck start-up | **Done in code, not tried on a Deck.** Under Steam on a Deck (`utils.isSteamRunningOnSteamDeck()`) the window starts fullscreen at the display's size and stays fullscreen whatever the display-mode setting says (SR-C1). The cost: Settings > Window Mode does nothing on a Deck, Desktop Mode included. The record name field opens Steam's floating keyboard on a Deck or with a pad plugged in (SR-C3). | `src/main/window-bounds.ts`, `src/main/steam.ts`, `src/renderer/components/GlobalRecord.tsx` |
| Window modes | **Partial.** Windowed and fullscreen, switchable from Settings and remembered. There is no separate borderless mode; on Windows and Linux Electron's fullscreen is already borderless, so the gap is a macOS one. | `src/main/ipc.ts`, `src/main/startup-display-mode.ts` |
| Steam achievements | **Done in code.** Thirty-nine (`ACHIEVEMENT_IDS`; eight added 2026-12-12 for the kits, the daily, the ban list and the relics), each mapped to a Partner API Name, and switched off in the demo flavour (baked in at build time, `src/main/build-identity.ts`) on Valve's own recommendation. The Partner-site rows are not entered yet. | `src/shared/achievements.ts`, `src/main/steam.ts` |
| Steam cloud saves | **Ready to switch on.** Auto-Cloud needs no code in the game, so what was missing was a path that will not drift and a decision about what must not sync. `yarn steam:cloud-config` prints the Partner-site rows from the same constant the save is written with; crash logs and the per-machine settings file (`memory-dungeon-machine-local.json`) are explicitly excluded. `VITE_FEATURE_CLOUD_SAVE=1` at packaging time makes the Settings copy match, and should only be set once the rows are actually saved. | `src/shared/save-location.ts`, `scripts/steam-cloud-config.ts` |
| Localization | **Seven languages ship:** `en`, `zh-Hans`, `ru`, `es`, `pt-BR`, `de`, `fr` (`SHIPPING_LOCALES`, catalogs in `src/locales/`). The six translations are machine drafts with no native-speaker review. A test fails on a missing or stale key, and `yarn audit:copy-locality` holds hardcoded component copy at zero. | `src/shared/i18n.ts`, `src/shared/i18n-catalog.test.ts`, `scripts/copy-locality.ts` |
| Rich Presence | **Done in code.** A Descent run publishes `#Status_Run` with its floor, a run past the Warden `#Status_Endless`, anything else `#Status_Menu`. Pushed only when it changes, never awaited, and a no-op outside Steam. The upload-ready localization file is `project-media/steam/rich_presence_english.vdf` (`yarn steam:partner-config --write` rewrites it; a test fails while it is stale); until it is uploaded Steam has nothing to render the tokens with. | `src/shared/rich-presence.ts`, `src/renderer/hooks/useRichPresence.ts`, `scripts/steam-partner-config.ts` |
| Steam stats | **Done in code.** At the end of a recorded run (not test pace, not a shared table) the profile's totals go to three INT stats, raised and never lowered, skipped while undefined, off in the demo: `STAT_RUNS_FINISHED` (runs finished), `STAT_DEEPEST_FLOOR` (deepest floor reached), `STAT_WARDEN_CLEARS` (Warden falls). The owner creates them on the Partner site (Stats & Achievements > Stats: type INT, Set By Client, Increment Only); `yarn steam:partner-config` prints the rows. | `src/shared/steam-stats.ts`, `src/main/steam.ts`, `src/renderer/store/steamRunStats.ts` |
| Crash reporting | **Local.** Uncaught throws, unhandled rejections, renderer deaths and helper-process deaths write a bounded, redacted record beside the save; the ten newest are kept and the next launch reports how many are waiting. Nothing is sent anywhere — there is no backend and transmitting would need consent. | `src/main/crash-log.ts`, `src/main/crash-reporter.ts` |
| Steam leaderboards | **Done in code, not tried on Steam (SR-B5).** Two boards, `LB_BEST_SCORE` (the run's score) and `LB_DEEPEST_FLOOR` (its deepest floor), each Descending and Numeric, the other figure kept as the entry's details. A finished run uploads by itself with KeepBest, once per run, only when it is recorded and clean: not the demo, not test pace, not a shared table, not practice, not assisted, not with the debug tools, not with achievements off. Main checks every flag again and treats a missing one as disqualifying. On the Steam build the menu's records badge shows the board's top five with World and Friends tabs (the player's own row kept on the friends tab), and the results screen asks for no name. The binding is the fork `@pipelab/steamworks.js` 0.12.2 under the name `steamworks.js` (yarn alias), with 0.4.0's `disable-direct-composition` overlay switch kept by hand. A board missing on the Partner site is skipped quietly; `yarn steam:partner-config` prints the rows. | `src/shared/steam-leaderboards.ts`, `src/main/steam-leaderboards.ts`, `src/main/steam.ts`, `src/renderer/components/GlobalRecord.tsx` |
| Global record | **Ships in the browser build.** One public best score with a nickname, submitted only by choice; client-reported. The Steam build shows the Steam boards in its place. | `src/renderer/records/globalRecord.ts`, `leaderboard/`, `LEADERBOARDS_DEFERRAL.md` |
| Privacy policy | **Written** for web, Android and Steam; it reaches players when the site is next deployed. | `public/privacy.html` |
| Store page metadata | **Out of repository.** Tracked on the Partner site. | — |
| Colour-blind safety | **Done for the two palettes that carry rules, plus a non-colour channel for traits.** Each trait draws a distinct mark (shape and count) on its rail, listed in the Codex and spoken in the tile's accessible label. The trait palette and the trait interaction-lane colours are each gated against protanopia, deuteranopia and tritanopia. | `src/shared/color-vision.ts`, `tile-trait-palette.test.ts`, `tileBoardReadability.test.ts` |

## Content

Counts a player can actually reach, not counts declared somewhere:

| Axis | Count | Note |
|---|---|---|
| Modes | 1 | Classic Run; Pass and Play is a shared game of the same rules on one device |
| Mutators | 13 | `MUTATOR_IDS`; the endless cycle is 12 floors |
| Floor archetypes | 17 | `FLOOR_ARCHETYPE_IDS` |
| Achievements | 49 | `ACHIEVEMENT_IDS` |

## Dependency advisories

`yarn gate:security` runs `yarn audit` through `scripts/audit-summary.mjs`. It fails if **any** advisory
reaches a runtime dependency, and separately if the build-only count grows past
`BUILD_ONLY_ADVISORY_BASELINE` (10) in that script, whose comments record why each remaining one is there.
Raising the baseline should be a decision written down there.

Electron is 42.11.16 (`package.json`). It is a devDependency, so its advisories count as build-only even
though it ships in the desktop build.

## What the gates actually prove

- `yarn test:e2e:ui-fit` (`e2e/ui-fit-contract.spec.ts`) — 22 surfaces x 6 viewports. Four failure modes:
  a scrollbar, text under 12px, text cut off behind a clamp or ellipsis, and content laid out past
  the bottom edge.
- `yarn test:e2e:controller` (`e2e/controller-navigation.spec.ts`) — a stubbed pad against the real screens: the focus ring
  walks the menu, A opens what it lands on, the board flips a tile and the ring can leave it again.
- `yarn test:e2e:startup` — cold load to a pressable main menu at the Steam Deck's 1280x800, plus a
  check that nothing threw during startup. Measured against the **dev server**, so the figure is
  several times a packaged build's and is a regression tripwire rather than a shipping load time.
- `yarn gate:gameplay` — includes a 1000-floor endless simulation and the balance profile bounds.
- `src/shared/floor-schedule-reachability.test.ts` and `achievement-reachability.test.ts` — the
  content census: every mutator, floor archetype and featured objective must be reachable,
  and no achievement threshold may exceed the content that exists. Both were written after finding
  real unreachable content, twice each.

**On e2e flakiness.** The Playwright suite is single-worker because each test drives a real WebGL
board, and on a loaded machine individual specs time out during navigation and pass when re-run
alone — observed here on `controller-navigation` and `gameplay-readability`, both green in
isolation. The helpers already retry with 30-second `toPass` budgets, so this is machine load
rather than a product defect, and the timeouts were deliberately **not** raised to suit one
environment. The Playwright config retries twice when `CI` is set, which would hide a flake a local
run shows; the CI workflow (`.github/workflows/ci.yml`) does not run Playwright, so its green says
nothing about these specs.
- `yarn gate:systems` — module graph, dungeon topology, simulation health, a 16-seed x
  1000-floor softlock sweep, and the occupancy census (`yarn gate:occupancy`).
- `yarn gate:occupancy` — plays generated floors and checks that the set of systems which never
  fire, and the set that fire too rarely to learn, is exactly the recorded baseline. It fails in
  both directions: a system that goes quiet is a regression, and one that comes back to life is
  progress nobody wrote down. It exists because a shipped, unit-tested, documented rule (the
  cascade pop) fired on 0% of matches on real floors for six floors, and no other gate could see
  it — reachability is not occupancy.

## Not yet answered

- **Cloud saves.** The configuration is derived and the exclusions are decided, but nobody has
  entered the rows on the Partner site or packaged a build with the flag on, so no save has ever
  actually round-tripped between two machines. That is the step that proves it.
- **Translation review.** The six non-English catalogs need a native speaker before their languages are
  listed on the store.
- **Rich Presence tokens.** The game sends `#Status_Menu`, `#Status_Run` and `#Status_Endless`.
  Those are localization keys; until `project-media/steam/rich_presence_english.vdf` is uploaded on
  the Partner site (Community > Rich Presence), Steam receives them and displays nothing.
- **Steam stats.** `STAT_RUNS_FINISHED`, `STAT_DEEPEST_FLOOR` and `STAT_WARDEN_CLEARS` need creating on
  the Partner site; until then the game skips them.
- **Steam leaderboards.** `LB_BEST_SCORE` and `LB_DEEPEST_FLOOR` need creating on the Partner site
  (Writes left at the default, not Trusted) and publishing. Then, on a Steam build: finish a run and
  see the score on the community page, finish a worse one and see it unchanged, check the World and
  Friends tabs on the menu (a friend with a score needed for the second), and check that names show
  for players who are not friends (a name Steam has not resolved reads "Steam player"). Also check
  the overlay (Shift+Tab) still draws and `restartAppIfNecessary` still relaunches through Steam:
  the binding changed to the fork, and only the Linux build of it was loaded here.
- **The Deck itself.** Fullscreen start-up and the floating keyboard are covered by unit tests with
  the steamworks mocks only; a real Deck run is SR-C4.
- **Crash telemetry.** Records are written locally and never leave the machine, so a crash is
  invisible until a player volunteers the file. Sending them needs a backend and a consent flow.
- **Borderless on macOS.** Electron's `setSimpleFullScreen` is the route; untested here.
- **Legibility of the trait marks at final art scale.** ST-5 (2026-11-30) found the shape-and-count
  marks were not drawn in play at all: they lived on the card back, and since 2026-10-08 a
  face-down card wears no trait (`player-visible-board.ts`), so a face-up trait card showed only a
  coloured border. The mark (dots or bars, one to three) is now drawn on the face, below the art,
  in the trait's colour on a dark plate (`traitMarkLayout.ts`), and the fit contract measures it on
  the Deck's 1280x800 window at floors 4 and 60: the mark spans at least 22 px (0.1 inch on the
  Deck), every glyph is at least 9 px thick and glyphs stand at least 4 px apart. Whether that
  reads at a glance on a real Deck in the hand is still a judgement for the hardware.
