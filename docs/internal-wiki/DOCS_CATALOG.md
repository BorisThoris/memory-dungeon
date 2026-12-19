# Documentation catalog (markdown index)

**Purpose:** Every `.md` under `docs/` is listed so nothing is “orphaned” from the internal wiki. **One-line summaries** are for navigation; authoritative detail stays in each file.

**Count:** **295** markdown files under `docs/` (2026-04-25; exact count drifts as files are added; re-count when the catalog is audited — PowerShell: `(Get-ChildItem -Path docs -Recurse -Filter *.md).Count`).

---

## Portal

| File | Summary |
|------|---------|
| [README.md](../README.md) | Entry to `docs/`; points at internal wiki |
| [internal-wiki/README.md](./README.md) | Wiki home: quick links + concern map |

---

## `docs/` root (topic memos)

| File | Summary |
|------|---------|
| [BALANCE_NOTES.md](../BALANCE_NOTES.md) | Numeric balance notes |
| [BLUEPRINT_FRAMEWORK.md](../BLUEPRINT_FRAMEWORK.md) | Dev import graph + glossary blueprint codegen (`yarn graph:project`, `yarn blueprint:codegen`) |
| [COLLECTIBLE_SYSTEM.md](../COLLECTIBLE_SYSTEM.md) | Collectibles design |
| [GOOGLE_PLAY.md](../GOOGLE_PLAY.md) | Google Play: the TWA shell, its ids, the upload key, the AAB build and what a personal account allows |
| [STEAM_CLOUD_SETUP.md](../STEAM_CLOUD_SETUP.md) | The owner's three steps to turn on Steam Cloud: the Auto-Cloud rows, the packaging flag, one round trip (2026-11-14) |
| [MARKET_FLOW_REVIEW.md](../MARKET_FLOW_REVIEW.md) | Every player flow of the leading roguelikes against Memory Dungeon's, with what was added, kept different, or left to the owner (2026-11-14) |
| [MARKET_FLOW_REVIEW_WIDER.md](../MARKET_FLOW_REVIEW_WIDER.md) | The same review widened past roguelikes: mobile puzzle, card and brain-training leaders, flow by flow, with the gaps it found and what was built for them (2026-11-16) |
| [PRODUCTION_AUDIT_2026-11-18.md](../PRODUCTION_AUDIT_2026-11-18.md) | An independent production audit read from the source, not the reviews: twelve findings and what happened to each (fixed, owner-decided, deferred, open) (2026-11-18) |
| [LOCALIZATION_PLAN.md](../LOCALIZATION_PLAN.md) | The seven launch languages: how copy is keyed and translated (`tr`, `plural`), how the locale is kept out of the rules, the catalogs, fonts, and the checks that hold it (2026-11-16) |
| [DOC_CHECKBOX_INVENTORY.md](../DOC_CHECKBOX_INVENTORY.md) | Doc checkbox audit counts (maintenance) |
| [FINDABLES.md](../FINDABLES.md) | Findables mechanic |
| [GAMEPLAY_SYSTEMS_ANALYSIS.md](../GAMEPLAY_SYSTEMS_ANALYSIS.md) | **Desktop** systems map: who owns what |
| [GAME_FORGIVENESS_CODE_AUDIT.md](../GAME_FORGIVENESS_CODE_AUDIT.md) | Forgiveness: code audit |
| [GAME_FORGIVENESS_DEEP_DIVE.md](../GAME_FORGIVENESS_DEEP_DIVE.md) | Forgiveness: design deep dive |
| [GAME_MECHANICS_IDEAS.md](../GAME_MECHANICS_IDEAS.md) | Mechanics idea backlog |
| [GAME_MECHANICS_IDEAS_TASKS.md](../GAME_MECHANICS_IDEAS_TASKS.md) | Task breakdown for ideas |
| [GAME_MECHANICS_PLAN.md](../GAME_MECHANICS_PLAN.md) | Planning / roadmap notes |
| [HOOK_AND_DEPTH_TASKS.md](../HOOK_AND_DEPTH_TASKS.md) | Hook + depth backlog |
| [IDEAS_AUDITS.md](../IDEAS_AUDITS.md) | Idea audits |
| [LEADERBOARDS_DEFERRAL.md](../LEADERBOARDS_DEFERRAL.md) | The shipped global record, and why ranked leaderboards are deferred |
| [MARKET_SIMILAR_GAMES_RESEARCH.md](../MARKET_SIMILAR_GAMES_RESEARCH.md) | Market / comps research |
| [MEMORY_DUNGEON_PROJECT_REPORT.md](../MEMORY_DUNGEON_PROJECT_REPORT.md) | Current project report for the Windows-first Electron desktop game |
| [MUTATORS.md](../MUTATORS.md) | Mutator reference checklist |
| [REALMS.md](../REALMS.md) | Realms (weather on a turn clock), omen reactions and the travel doors |
| [REMOVED_POWERS.md](../REMOVED_POWERS.md) | Why Destroy and Stray left the game (Gen 200) |
| [PICTURE_SUPERIORITY_CHECKLIST.md](../PICTURE_SUPERIORITY_CHECKLIST.md) | Picture-superiority UX checklist |
| [PUZZLE_CONTRIBUTING.md](../PUZZLE_CONTRIBUTING.md) | Contributing puzzles |
| [SYMBOL_GUIDELINES.md](../SYMBOL_GUIDELINES.md) | Symbol art / semantics guidelines |
| [VIEWPORT_FIT_UI.md](../VIEWPORT_FIT_UI.md) | Viewport fit / shell behavior |
| [AUDIO_ASSET_INVENTORY.md](../AUDIO_ASSET_INVENTORY.md) | Shipped WAV roles, ACE batch, references, procedural fallbacks |
| [AUDIO_INTERACTION_MATRIX.md](../AUDIO_INTERACTION_MATRIX.md) | Per-screen SFX map (reuse / new / silent) |
| [AUDIO_INTEGRATION.md](../AUDIO_INTEGRATION.md) | Web Audio procedural **gameplay SFX** wiring (`gameSfx.ts`, store hooks) |
| [gameplay/RUN_SESSION_DEBUG.md](../gameplay/RUN_SESSION_DEBUG.md) | Timer ownership and debugging run session |

---

## `docs/gameplay/`

| File | Summary |
|------|---------|
| [README.md](../gameplay/README.md) | Epic index + maintenance rules |
| [GAMEPLAY_MECHANICS_CATALOG.md](../gameplay/GAMEPLAY_MECHANICS_CATALOG.md) | **Master** mechanics matrix + contract appendices |
| [GAMEPLAY_MECHANICS_CATALOG.auto-appendix.md](../gameplay/GAMEPLAY_MECHANICS_CATALOG.auto-appendix.md) | Machine snapshot (`yarn docs:mechanics-appendix`) — versions + catalog counts |
| [GAMEPLAY_POLISH_AND_GAPS.md](../gameplay/GAMEPLAY_POLISH_AND_GAPS.md) | Consolidated polish, partial implementations, UX/doc risks |
| [epic-core-memory-loop.md](../gameplay/epic-core-memory-loop.md) | Flips, match flow, gambit, wild/decoy |
| [epic-run-session-flow.md](../gameplay/epic-run-session-flow.md) | Memorize/play/resolve, pause, advance |
| [combo-feedback-reference.md](../gameplay/combo-feedback-reference.md) | The escalating combo feedback loop and the arcade pool tables it is modelled on |
| [epic-board-rendering-assists.md](../gameplay/epic-board-rendering-assists.md) | Board, findables, hints, WebGL |
| [epic-mutators.md](../gameplay/epic-mutators.md) | Mutator IDs, endless schedule |
| [epic-scoring-objectives.md](../gameplay/epic-scoring-objectives.md) | Scoring, objectives, penalties |
| [epic-lives-and-pressure.md](../gameplay/epic-lives-and-pressure.md) | Lives, guard, timer, parasite |
| [epic-powers-and-interactions.md](../gameplay/epic-powers-and-interactions.md) | Powers, toolbar, tile actions |
| [epic-modes-and-runs.md](../gameplay/epic-modes-and-runs.md) | Classic Run setup, Pass and Play, import/export |
| [epic-meta-progression.md](../gameplay/epic-meta-progression.md) | Achievements, telemetry, saves |
| [epic-contracts-challenge-runs.md](../gameplay/epic-contracts-challenge-runs.md) | Scholar / pin vow contracts |
| [epic-content-symbols-and-generation.md](../gameplay/epic-content-symbols-and-generation.md) | Symbols, generation |
| [epic-presentation-motion-fx.md](../gameplay/epic-presentation-motion-fx.md) | Motion, shuffle, reduce motion |
| [epic-onboarding-codex-copy.md](../gameplay/epic-onboarding-codex-copy.md) | FTUE, Codex, copy |
| [epic-audio-feedback.md](../gameplay/epic-audio-feedback.md) | Audio vs settings |
| [epic-readonly-meta-ui.md](../gameplay/epic-readonly-meta-ui.md) | Codex, collection, inventory (read-only) |
| [epic-choose-your-path.md](../gameplay/epic-choose-your-path.md) | Choose Your Path shell: layout/zoom, drag-first carousel, magnifier search, a11y, QA matrix |

---

## `docs/gameplay-depth/`

| File | Summary |
|------|---------|
| [README.md](../gameplay-depth/README.md) | Depth series intro |
| [01-floor-identity-and-archetypes.md](../gameplay-depth/01-floor-identity-and-archetypes.md) | Floor identity |
| [02-helper-tiers-and-cognitive-jobs.md](../gameplay-depth/02-helper-tiers-and-cognitive-jobs.md) | Helpers / cognitive load |
| [03-mutators-as-spine-relics-as-build.md](../gameplay-depth/03-mutators-as-spine-relics-as-build.md) | Mutators vs relics framing |
| [04-secondary-objectives.md](../gameplay-depth/04-secondary-objectives.md) | Secondary objectives |
| [05-app-specific-idea-backlog.md](../gameplay-depth/05-app-specific-idea-backlog.md) | App-specific backlog |

---

## `docs/gameplay-tasks/` (GP backlog)

| File | Summary |
|------|---------|
| [README.md](../gameplay-tasks/README.md) | GP task index |
| [GP_AUDIT_ROLLUP.md](../gameplay-tasks/GP_AUDIT_ROLLUP.md) | GP tasks vs shipped code audit matrix |
| [ENCYCLOPEDIA_FOLLOWUP_TASKS.md](../gameplay-tasks/ENCYCLOPEDIA_FOLLOWUP_TASKS.md) | Codex & mechanics encyclopedia follow-up |
| [GP-FINDABLES.md](../gameplay-tasks/GP-FINDABLES.md) | Findables tasks |
| [GP-FLOOR-SCHEDULE.md](../gameplay-tasks/GP-FLOOR-SCHEDULE.md) | Floor schedule tasks |
| [GP-HELPERS.md](../gameplay-tasks/GP-HELPERS.md) | Helpers tasks |
| [GP-MODES.md](../gameplay-tasks/GP-MODES.md) | Modes tasks |
| [GP-RELICS-CONTRACTS.md](../gameplay-tasks/GP-RELICS-CONTRACTS.md) | Relics / contracts tasks |
| [GP-SECONDARY-OBJECTIVES.md](../gameplay-tasks/GP-SECONDARY-OBJECTIVES.md) | Secondary objectives tasks |

---

## `docs/new_design/` (redesign package)

| File | Summary |
|------|---------|
| [README.md](../new_design/README.md) | New design package index |
| [ASSET_AND_ART_PIPELINE.md](../new_design/ASSET_AND_ART_PIPELINE.md) | Asset pipeline |
| [CARD_TEXTURE_AI_BRIEF.md](../new_design/CARD_TEXTURE_AI_BRIEF.md) | Card texture AI brief |
| [COMPONENT_CATALOG.md](../new_design/COMPONENT_CATALOG.md) | UI component catalog |
| [CURRENT_VS_TARGET_GAP_ANALYSIS.md](../new_design/CURRENT_VS_TARGET_GAP_ANALYSIS.md) | Gap analysis |
| [DROP_IN_ASSET_CHECKLIST.md](../new_design/DROP_IN_ASSET_CHECKLIST.md) | Drop-in asset checklist |
| [FX_REDUCE_MOTION_MATRIX.md](../new_design/FX_REDUCE_MOTION_MATRIX.md) | FX × reduce motion |
| [HOVER_DOM_WEBGL_TOKENS.md](../new_design/HOVER_DOM_WEBGL_TOKENS.md) | Hover tokens DOM vs WebGL |
| [I18N_FOUNDATION.md](../new_design/I18N_FOUNDATION.md) | i18n foundation |
| [IMPLEMENTATION_SEQUENCE.md](../new_design/IMPLEMENTATION_SEQUENCE.md) | Implementation order |
| [MOTION_AND_STATE_SPEC.md](../new_design/MOTION_AND_STATE_SPEC.md) | Motion + state |
| [NAVIGATION_MODEL.md](../new_design/NAVIGATION_MODEL.md) | Navigation model |
| [PERFORMANCE_BUDGET.md](../new_design/PERFORMANCE_BUDGET.md) | Performance budget |
| [REFERENCE_IMAGE_AUDIT.md](../new_design/REFERENCE_IMAGE_AUDIT.md) | Reference image audit |
| [REFERENCE_VS_SCENARIOS.md](../new_design/REFERENCE_VS_SCENARIOS.md) | Reference vs scenarios |
| [SCREEN_SPEC_GAMEPLAY.md](../new_design/SCREEN_SPEC_GAMEPLAY.md) | Gameplay screen spec |
| [SCREEN_SPEC_MAIN_MENU.md](../new_design/SCREEN_SPEC_MAIN_MENU.md) | Main menu spec |
| [SCREEN_SPEC_MODE_SELECTION.md](../new_design/SCREEN_SPEC_MODE_SELECTION.md) | Mode selection spec |
| [SCREEN_SPEC_SETTINGS.md](../new_design/SCREEN_SPEC_SETTINGS.md) | Settings spec |
| [SETTINGS_REFERENCE_CONTROLS_MATRIX.md](../new_design/SETTINGS_REFERENCE_CONTROLS_MATRIX.md) | Settings controls matrix |
| [VISUAL_REVIEW.md](../new_design/VISUAL_REVIEW.md) | Visual review |
| [VISUAL_SYSTEM_SPEC.md](../new_design/VISUAL_SYSTEM_SPEC.md) | Visual system |

### `docs/new_design/TASKS/`

| File | Summary |
|------|---------|
| [README.md](../new_design/TASKS/README.md) | TASK index + completion tracking |
| [PLAYING_ENDPRODUCT/README.md](../new_design/TASKS/PLAYING_ENDPRODUCT/README.md) | `PLAY-*` gameplay endproduct backlog (pack; `01`–`07` area files) |
| [TASKS_PLAYING_ENDPRODUCT.md](../new_design/TASKS/TASKS_PLAYING_ENDPRODUCT.md) | Thin landing → `PLAYING_ENDPRODUCT/` |
| [TASK-009-final-menu-and-gameplay-illustrations.md](../new_design/TASKS/TASK-009-final-menu-and-gameplay-illustrations.md) | Illustrations (deferred assets) |
| [TASK-010-final-logo-and-emblem-lockup.md](../new_design/TASKS/TASK-010-final-logo-and-emblem-lockup.md) | Logo lockup (deferred assets) |
| [TASK-018-mode-select-card-illustrations.md](../new_design/TASKS/TASK-018-mode-select-card-illustrations.md) | Mode card art (deferred optional) |
| [TASKS_A11Y_I18N_E2E.md](../new_design/TASKS/TASKS_A11Y_I18N_E2E.md) | Cross-cutting a11y / i18n / e2e |
| [TASKS_ARCHIVE_PARITY.md](../new_design/TASKS/TASKS_ARCHIVE_PARITY.md) | Archive parity |
| [TASKS_ASSETS_QA.md](../new_design/TASKS/TASKS_ASSETS_QA.md) | Assets QA |
| [TASKS_CARDS_VFX_PARITY.md](../new_design/TASKS/TASKS_CARDS_VFX_PARITY.md) | Cards VFX parity |
| [TASKS_COMPLETION_LOG.md](../new_design/TASKS/TASKS_COMPLETION_LOG.md) | Completion log |
| [TASKS_CROSSCUTTING.md](../new_design/TASKS/TASKS_CROSSCUTTING.md) | Crosscutting tasks |
| [ULTRA_REFINE_OPEN_QUEUE.md](../new_design/TASKS/ULTRA_REFINE_OPEN_QUEUE.md) | Open P0/P1 ultra-refine queue + PLAY-010 commands |
| [TASKS_DESIGN_SYSTEM.md](../new_design/TASKS/TASKS_DESIGN_SYSTEM.md) | Design system |
| [TASKS_HUD_PARITY.md](../new_design/TASKS/TASKS_HUD_PARITY.md) | HUD parity |
| [TASKS_META_AND_SHELL.md](../new_design/TASKS/TASKS_META_AND_SHELL.md) | Meta + shell |
| [TASKS_NAVIGATION_STATE.md](../new_design/TASKS/TASKS_NAVIGATION_STATE.md) | Navigation state |
| [TASKS_OVERLAYS_FTUE.md](../new_design/TASKS/TASKS_OVERLAYS_FTUE.md) | Overlays / FTUE |
| [TASKS_PERFORMANCE_GRAPHICS.md](../new_design/TASKS/TASKS_PERFORMANCE_GRAPHICS.md) | Performance / graphics |
| [TASKS_PLAYING_ENDPRODUCT.md](../new_design/TASKS/TASKS_PLAYING_ENDPRODUCT.md) | Playing vs end product |
| [TASKS_SIDEBAR_PARITY.md](../new_design/TASKS/TASKS_SIDEBAR_PARITY.md) | Sidebar parity |
| [TASKS_TILE_BOARD_WEBGL_FX_V2.md](../new_design/TASKS/TASKS_TILE_BOARD_WEBGL_FX_V2.md) | Tile board WebGL FX v2 |

---

## `docs/visualization-work/`

| File | Summary |
|------|---------|
| [README.md](../visualization-work/README.md) | Procedural illustration backlog portal + dev gallery URL (`fx=proceduralGallery`) |
| [INDEX.md](../visualization-work/INDEX.md) | VIZ-001–006 task index |
| [TASKS.md](../visualization-work/TASKS.md) | Rollup linking individual `VIZ-NNN` files |
| [ARCHITECTURE.md](../visualization-work/ARCHITECTURE.md) | Canvas procedural pipeline + cache/version knobs |
| [TAXONOMY.md](../visualization-work/TAXONOMY.md) | Regression pairKey buckets + hash stress shapes |
| [EXPLICIT_50_AGENTS.md](../visualization-work/EXPLICIT_50_AGENTS.md) | Fifty scoped parallel-agent prompts mapped to VIZ phases |
| [VIZ-001.md](../visualization-work/VIZ-001.md) … [VIZ-006.md](../visualization-work/VIZ-006.md) | Individual phased tasks |

---

## `docs/reference-comparison/`

| File | Summary |
|------|---------|
| [CURRENT_VS_ENDPRODUCT.md](../reference-comparison/CURRENT_VS_ENDPRODUCT.md) | Current vs end-product comparison |
| [TILE_BOARD_WEBGL_FX_V2_AUDIT.md](../reference-comparison/TILE_BOARD_WEBGL_FX_V2_AUDIT.md) | WebGL FX v2 audit |

---

## `docs/research/`

| File | Summary |
|------|---------|
| [RESEARCH_LOG.md](../research/RESEARCH_LOG.md) | Dated research log |

---

## `docs/balance/`

| File | Summary |
|------|---------|
| [2026-09-25-balance-report.md](../balance/2026-09-25-balance-report.md) | Measured balance after Heavy x2, lantern/skittish floors, store stops: deaths per floor, Heavy share, store, gold, relics; options, not applied |

---

## `docs/UI_TASKS/`

| File | Summary |
|------|---------|
| [README.md](../UI_TASKS/README.md) | Mobile UI task index |
| [TASK-001-mobile-onboarding-content.md](../UI_TASKS/TASK-001-mobile-onboarding-content.md) | Onboarding content |
| [TASK-002-mobile-overlays-legibility.md](../UI_TASKS/TASK-002-mobile-overlays-legibility.md) | Overlays legibility |
| [TASK-003-mobile-settings-footer-actions.md](../UI_TASKS/TASK-003-mobile-settings-footer-actions.md) | Settings footer |
| [TASK-004-mobile-settings-copy.md](../UI_TASKS/TASK-004-mobile-settings-copy.md) | Settings copy |
| [TASK-005-mobile-landscape-coverage.md](../UI_TASKS/TASK-005-mobile-landscape-coverage.md) | Landscape coverage |

---

## `docs/visual-capture/`

| File | Summary |
|------|---------|
| [README.md](../visual-capture/README.md) | Capture workflow + AUDIT checklist completion policy |
| [INVENTORY.md](../visual-capture/INVENTORY.md) | Generated inventory |
| [improvement-workqueue/README.md](../visual-capture/improvement-workqueue/README.md) | UI improvement workqueue index |
| [improvement-workqueue/INDEX.md](../visual-capture/improvement-workqueue/INDEX.md) | Workqueue item index |
| [improvement-workqueue/UI-001.md](../visual-capture/improvement-workqueue/UI-001.md) … [UI-003.md](../visual-capture/improvement-workqueue/UI-003.md) | Tracked UI follow-ups |
| `*/landscape/AUDIT.md`, `*/portrait/AUDIT.md` | Per-device/orientation audit notes (desktop-1280, desktop-1440, ipad-11, iphone-14-pro, iphone-se, laptop-1366, phone-large, pixel-7) |

---

## `docs/wip-assets/`

| File | Summary |
|------|---------|
| [README.md](../wip-assets/README.md) | WIP asset buckets and policy |

---

## `docs/product/`

| File | Summary |
|------|---------|
| [COMPLETE_PRODUCT_DEFINITION_OF_DONE.md](../product/COMPLETE_PRODUCT_DEFINITION_OF_DONE.md) | REG-068 complete-product DoD, scope bar, phase gates, and per-slice verification checklist |
| [../qa/steam-package-smoke.md](../qa/steam-package-smoke.md) | SR-D2 packaged smoke test: `yarn qa:steam-smoke` plays the Linux `dir` build to floor 2 in the WSL VM (Xvfb, audio muted); the Windows exe stays manual; what a pass checks, and every pass with its timings |
| [STEAM_ROLLBACK.md](../product/STEAM_ROLLBACK.md) | SR-D5 release and rollback recipe: `yarn steam` stage, upload to a `beta` branch per candidate, smoke-test, promote to `default`, keep the previous build id to set live again |
| [PERFORMANCE_STACK_STUDY_2026-12-16.md](../product/PERFORMANCE_STACK_STUDY_2026-12-16.md) | Measured today's build on the RTX 3090 (frame time by board size, profiles, rules cost) against a Rust/wasm and TS 1024-pair board spike; the bottleneck (shader link on first use, canvas card painting, quadratic deal) and the stack recommendation with owner decisions (2026-12-16) |

---

## `docs/rust-rewrite/`

| File | Summary |
|------|---------|
| [PLAN.md](../rust-rewrite/PLAN.md) | The Rust rewrite (owner's call, 2026-12-20): wgpu + winit chosen over Bevy and macroquad, how UI, i18n, audio, saves, Steam and the CSP work, phases with exit criteria, and how parity with the TS rules is proved |
| [STATUS.md](../rust-rewrite/STATUS.md) | The parity harness's latest numbers: per action kind and per mechanic, what `md-core` matches, differs on or has not ported yet |

---

## `docs/refinement-tasks/` (REF backlog)

| File | Summary |
|------|---------|
| [README.md](../refinement-tasks/README.md) | Triage index + process (links [INDEX.md](../refinement-tasks/INDEX.md)) |
| [INDEX.md](../refinement-tasks/INDEX.md) | Master list of `REF-###.md` task files |
| [COMPLETION.md](../refinement-tasks/COMPLETION.md) | Backlog completion log |
| [EXPLICIT_50_AGENTS.md](../refinement-tasks/EXPLICIT_50_AGENTS.md) | 50-scoped agent prompt pack |
| [EXPLICIT_100_AGENTS.md](../refinement-tasks/EXPLICIT_100_AGENTS.md) | 100-scoped agent prompt pack |
| `REF-*.md` (individual tasks) | One file per refinement item — see [INDEX.md](../refinement-tasks/INDEX.md) (105 markdown files in this tree) |

---

## `docs/epics/`

| File | Summary |
|------|---------|
| [relic-draft-fluid-system/README.md](../epics/relic-draft-fluid-system/README.md) | Relic draft fluid system epic index |
| [relic-draft-fluid-system/01-visual-language.md](../epics/relic-draft-fluid-system/01-visual-language.md) | Visual language |
| [relic-draft-fluid-system/02-state-machine.md](../epics/relic-draft-fluid-system/02-state-machine.md) | State machine |
| [relic-draft-fluid-system/03-bonus-sources.md](../epics/relic-draft-fluid-system/03-bonus-sources.md) | Bonus sources |
| [relic-draft-fluid-system/04-pickup-matrix.md](../epics/relic-draft-fluid-system/04-pickup-matrix.md) | Pickup matrix |
| [relic-draft-fluid-system/05-ui-ultra-refinement.md](../epics/relic-draft-fluid-system/05-ui-ultra-refinement.md) | UI ultra-refinement |
| [relic-draft-fluid-system/tasks/README.md](../epics/relic-draft-fluid-system/tasks/README.md) | RDUI task index |
| [relic-draft-fluid-system/tasks/RDUI-001.md](../epics/relic-draft-fluid-system/tasks/RDUI-001.md) … [RDUI-008.md](../epics/relic-draft-fluid-system/tasks/RDUI-008.md) | Relic draft UI task slices |
| [relic-draft-fluid-system/tasks/EXPLICIT_50_RDUI_AGENTS.md](../epics/relic-draft-fluid-system/tasks/EXPLICIT_50_RDUI_AGENTS.md) | 50-scoped parallel-agent prompts (RDUI) |

---

## `docs/ui-design-reference/` (non-markdown)

| Note | Summary |
|------|---------|
| Binary / image reference stills | No `.md` index in this folder — capture workflows use [visual-capture/README.md](../visual-capture/README.md) and [ui-design-reference](../ui-design-reference/) as asset output; not line-indexed like markdown elsewhere in [COVERAGE.md](./COVERAGE.md). |

---

## `docs/internal-wiki/`

| File | Summary |
|------|---------|
| [README.md](./README.md) | Wiki home |
| [multiple-agents.md](./multiple-agents.md) | Parallel agent workflow |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Layer diagram + entry points |
| [SOURCE_MAP.md](./SOURCE_MAP.md) | `src/` module map; [renderer dev sandbox](SOURCE_MAP.md#renderer-dev-sandbox) (`src/renderer/dev/`) |
| [TOOLING.md](./TOOLING.md) | Scripts and tooling |
| [GAME_LAB.md](./GAME_LAB.md) | The game lab (`yarn lab`, the `game-lab` MCP server): start a run by seed or from a test-hall room, act through the game's own entry points, read the board and run back as JSON |
| [MECHANIC_BLOCKS.md](./MECHANIC_BLOCKS.md) | Mechanic blocks: one `src/mechanics/<name>/mechanic.ts` per mechanic feeds the graph, ledger, census, hall, Codex and soak (`yarn new:mechanic`, `mechanics:sync`, `mechanics:check`, `mechanics:migrate`) |
| [E2E_AND_QA.md](./E2E_AND_QA.md) | Playwright spec matrix |
| [DOCS_CATALOG.md](./DOCS_CATALOG.md) | This file |
| [LEGACY_AND_CAVEATS.md](./LEGACY_AND_CAVEATS.md) | Legacy + doc caveats |
| [COVERAGE.md](./COVERAGE.md) | Coverage methodology |
| [AUTHORED_ASSETS_PLAN_2026-12-16.md](./AUTHORED_ASSETS_PLAN_2026-12-16.md) | Authored-assets plan: every art and sound filler a player still meets, ranked by visibility, the house prompt scaffold per family, owner conflicts, and generation batches with ready-to-run Z-Image manifests and ACE-Step jobs (2026-12-16) |
| [APP_ANALYSIS.md](./APP_ANALYSIS.md) | Living app analysis: stamps, authority chain, multi-pass rollup findings, parity notes; dated filenames stub-link here |
| [APP_ANALYSIS_SNAPSHOT_2026-04-17.md](./APP_ANALYSIS_SNAPSHOT_2026-04-17.md) | Redirect stub → [APP_ANALYSIS.md](./APP_ANALYSIS.md) |
| [APP_ANALYSIS_TURBO_2026-04-18.md](./APP_ANALYSIS_TURBO_2026-04-18.md) | Redirect stub → [APP_ANALYSIS.md](./APP_ANALYSIS.md) |

---

## Renderer source doc (outside `docs/`)

| File | Summary |
|------|---------|
| [ASSET_SOURCES.md](../../src/renderer/assets/ASSET_SOURCES.md) | Authored vs generated assets |


## October 2026 Steam product audit

| File | Summary |
| --- | --- |
| [product/STEAM_PRODUCT_AUDIT_2026-10-22.md](../product/STEAM_PRODUCT_AUDIT_2026-10-22.md) | Current-code findings, backlog reconciliation and Steam product risks |
| [product/STEAM_GAME_PLAN_2026-10-22.md](../product/STEAM_GAME_PLAN_2026-10-22.md) | Outcome-gated plan for hook, builds, replay and Steam launch |
| [product/TASK_RECONCILIATION_2026-10-22.md](../product/TASK_RECONCILIATION_2026-10-22.md) | Every numbered task/epic file with recorded status and current treatment |
| [product/STEAM_AUDIT_VERIFICATION_2026-10-22.md](../product/STEAM_AUDIT_VERIFICATION_2026-10-22.md) | Checks actually run, limits and retained evidence |

## November 2026 Steam release plan

| File | Summary |
| --- | --- |
| [product/STEAM_RELEASE_PLAN_2026-11-27.md](../product/STEAM_RELEASE_PLAN_2026-11-27.md) | Steam back in scope (the owner became a partner): what is open on main, the code blockers found (demo achievements, overlay, pause, SteamPipe), Partner-site setup, Deck, CI, legal, and a Next Fest timeline (2026-11-27) |
| [product/STORE_TRAITS_REDESIGN_2026-11-27.md](../product/STORE_TRAITS_REDESIGN_2026-11-27.md) | Why the store and traits are weak (soak: a run without the store gets as far, prices that never bind, four relic choices a run, multiplier relics, traits with no build hook) and a stepwise redesign (2026-11-27) |
| [product/PLAYER_RESEARCH_2026-11-27.md](../product/PLAYER_RESEARCH_2026-11-27.md) | What players actually like, from peer-reviewed studies and industry data, each marked for strength; the store ablation (no store, same depth); fifteen testable rules for the store and relics (2026-11-27) |
| [product/PLAYTEST_KIT_RESEARCH_RULES.md](../product/PLAYTEST_KIT_RESEARCH_RULES.md) | How the cold playtest measures the four research rules only people can check: predicting a relic from its text (R4), noticing it fire (R6), fun against power (R8), starting another run unprompted (R13); taking the playtest report from Settings, how to read it, a printable score sheet and the rules-116 relic roster (2026-11-29, report 2026-12-03) |
| [product/playtest/INVITE.md](../product/playtest/INVITE.md) | The self-guided playtest invitation: who to invite, the message with the `?playtest=1` link, and how to tally what comes back (2026-12-04) |
| [product/STEAM_CONTENT_SURVEY_2026-12-07.md](../product/STEAM_CONTENT_SURVEY_2026-12-07.md) | SR-B6 draft Steam content survey answers: general and mature content, the paste-ready generative-AI disclosure (pre-generated yes, live-generated no), the evidence table of every AI-made asset that ships, and what to settle before sign-off (2026-12-07) |
| [product/MARKET_REVIEW_2026-11-27.md](../product/MARKET_REVIEW_2026-11-27.md) | Competitors on Steam, player gripes with comparable games ranked, shop and relic lessons, positioning (2026-11-27) |
| [product/COMPETITOR_GAPS_2026-12-08.md](../product/COMPETITOR_GAPS_2026-12-08.md) | Feature-by-feature matrix against every memory roguelike on Steam, gaps classed planned / build now / owner's call / lead (2026-12-08) |
| [product/DAILY_SEED_2026-12-11.md](../product/DAILY_SEED_2026-12-11.md) | Today's descent: the daily seed built on the owner's ruling (seed derivation, one counted attempt, assists, the per-day Steam board, what is unverified) (2026-12-11) |
| [product/COMPETITOR_REFRESH_2026-12-10.md](../product/COMPETITOR_REFRESH_2026-12-10.md) | Second pass two days later: changes to known competitors, five uncovered ones (Bardcard, Fliptrail, ...), new risks and the daily-seed correction (2026-12-10) |
| [product/COMPETITOR_REFRESH_2026-12-15.md](../product/COMPETITOR_REFRESH_2026-12-15.md) | Fourth pass: the reviewed five unchanged, new entrants (Mailu, Rune Caves, Momoawase, Fuji Flip, Valliberum), Steam categories across the field, gaps since 12-10 ranked and classed, the "Memory Dungeon Quest" name collision (2026-12-15) |
| [product/COMPETITOR_REFRESH_2026-12-18.md](../product/COMPETITOR_REFRESH_2026-12-18.md) | Fifth pass: no new direct competitor; the February 2027 Next Fest is cancelled (June needs a release after 21 June), Slay the Spire 2's Blitz, Dread and Daily Climb, mobile dailies with calendars, gaps vs us ranked (daily modifiers, weekly trial, past Depth 20, daily calendar, Workshop) (2026-12-18) |
| [product/STARTING_KITS_2026-12-11.md](../product/STARTING_KITS_2026-12-11.md) | Starting kits: the owner overturning thesis C.8 for variety-only kits, six swaps of the start, each measured against No kit on 400 paired seeds on two bases, what shipped and what was dropped (2026-12-11) |
| [product/ACHIEVEMENTS_VARIETY_2026-12-12.md](../product/ACHIEVEMENTS_VARIETY_2026-12-12.md) | Eight achievements for the features that had none (the starting kits, Today's descent, the ban list, a full set of relics, relics acting together, the Pendulum): what each asks, why it is a statement about play and never a streak, and the soak runs that earn each (2026-12-12) |
| [product/ACHIEVEMENTS_MASTERY_2026-12-16.md](../product/ACHIEVEMENTS_MASTERY_2026-12-16.md) | Ten achievements for playing well where nothing asked it yet (the three bosses without a miss, a chain of thirty, three mutators and a confluence weathered clean, fifteen under par, a whole Zone, a realm ten deep, a hundred-gold clear), 49 in all: what each reads, why none rewards worse play, a pay-for feature or an accessibility option, and the soak rates that earn each (2026-12-16) |
| [product/ENDGAME_HOOKS_2026-12-17.md](../product/ENDGAME_HOOKS_2026-12-17.md) | The endgame and the reasons to come back after a win, audited against Balatro, Slay the Spire, Hades, Monster Train, Vampire Survivors, Dead Cells and the memory peers: what the game has (the Warden, Endless rent, the Depths, the daily, feats), a have/partial/missing table, what was built (kit marks, the chase list, the Warden's epilogue) and what is left for the owner (2026-12-17) |
| [product/SEEDED_TRIALS_2026-12-18.md](../product/SEEDED_TRIALS_2026-12-18.md) | The weekly trial (an ISO week's seed with two or three modifiers), the daily's modifier of the day from 2026-12-19 UTC, and ten authored challenges: the modifier pool, the boards, the records, the Depth-ladder guard and the winnability measurement (2026-12-18) |
| [steam/steam-launch-plan.md](../steam/steam-launch-plan.md) | The Steam launch plan: page, festival, pricing and launch timing (2026-11-28) |
| [steam/steam-store-page.md](../steam/steam-store-page.md) | Draft Steam store page text for the owner's review: no app id yet (2026-11-28) |
| [steam/steam-trailer.md](../steam/steam-trailer.md) | Steam gameplay trailer v1: the script, how the takes are captured and the cut rebuilt (2026-12-18) |
| [steam/steam-deck-verified.md](../steam/steam-deck-verified.md) | Steam Deck Verified: Valve's criteria as a checklist, what the pad-only walk at 1280x800 and 1280x720 proves, what only a real Deck can (2026-12-17) |
| [steam/steam-cloud.md](../steam/steam-cloud.md) | Steam Cloud: the save changed on disk under the running game, the four cases before and after, what a real Steam build must prove (2026-12-16) |
| [steam/steam-store-i18n/README.md](../steam/steam-store-i18n/README.md) | The store page's translations: source text and one file per Steam language (2026-11-28) |
