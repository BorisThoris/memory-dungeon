# Renderer asset sources

Per [docs/new_design/ASSET_AND_ART_PIPELINE.md](../../docs/new_design/ASSET_AND_ART_PIPELINE.md), major art files note origin and license.

## Which module to import? (`AST-003`)

[`ui/index.ts`](ui/index.ts) exports **`UI_ART`** (shell / meta backgrounds and chrome). [`ui/modeArt.ts`](ui/modeArt.ts) exports **`MODE_CARD_ART`** (Choose Your Path posters; also re-exported from `index.ts`).

**Authoritative menu / gameplay scenes:** `UI_ART.menuScene`, `UI_ART.choosePathScene`, and `UI_ART.gameplayScene` in `index.ts` point at runtime **`ui/backgrounds/*.webp`** files. PNG files in the same folder are source masters. Legacy SVGs on disk (below) are not wired into the build.

## Asset inventory

| Path | Role | Source / tool | Notes |
|------|------|---------------|-------|
| `ui/backgrounds/bg-main-menu-cathedral-v1.webp` (`.png` master) | Main menu hero layer | AI-generated (Cursor image tool, project batch), then `yarn assets:ui-backgrounds:export-runtime-webp` | Fantasy vault; central negative space for title. **`GameOverScreen`** composites the same raster via `UI_ART.menuScene` behind the scrim (**META-002** shell parity). |
| `ui/backgrounds/bg-gameplay-dungeon-ring-v1.webp` (`.png` master) | Gameplay stage under board | AI-generated, then `yarn assets:ui-backgrounds:export-runtime-webp` | Memory ring / arena; board-safe center |
| `ui/backgrounds/bg-gameplay-arcane-workshop-v1.webp` (`.png` master) | Gameplay stage under board | Procedural local raster (Pillow), after OpenAI image API billing limit blocked live generation; then WebP export | Arcane workshop backdrop; dark center reserved for board readability. A painted Z-Image-Turbo alternative exists in `ui-backgrounds.zimage.manifest.json` (entry `bg-gameplay-arcane-workshop-v1`, alpha profile in `scripts/card-pipeline/masks/`) but is not shipped by choice. |
| `ui/backgrounds/bg-board-arcane-table-v1.webp` (`.png` master) | Gameplay board-stage workbench texture | Procedural local raster (Pillow), after OpenAI image API billing limit blocked live generation; then WebP export | Not shown since 2026-10-08: it was a second floor laid over the painted dungeon room, which has its own. Kept as a master. A Z-Image-Turbo slate alternative exists in the same manifest (entry `bg-board-arcane-table-v1`) but is not shipped by choice. |
| `ui/backgrounds/bg-mode-classic-v1.webp` (`.png` master) | Mode card poster | AI-generated, then WebP export | Classic / blue-silver gate |
| `ui/backgrounds/bg-mode-daily-v1.webp` (`.png` master) | Mode card poster | AI-generated, then WebP export | Daily / purple crystal featured. **Mode removed (the mode collapse):** `run-mode-catalog.ts` ships only `classic` and `pass_and_play` and references no poster here, so nothing loads this. Dead art, not a wiring gap — do not restore it. |
| `ui/backgrounds/bg-mode-endless-v1.webp` (`.png` master) | Mode card poster (locked) | AI-generated, then WebP export | Endless / ember gate, darker |
| `ui/backgrounds/bg-mode-puzzle-v1.webp` (`.png` master) | Mode card poster | Local **Z-Image-Turbo** batch (`yarn ui-art:local`, take in `ui-backgrounds.zimage.picks.json`), then `yarn assets:ui-backgrounds:export-runtime-webp` | Ordered rune-tile grid on a crypt altar. **Mode removed (the mode collapse):** `run-mode-catalog.ts` ships only `classic` and `pass_and_play` and references no poster here, so nothing loads this. Dead art, not a wiring gap — do not restore it. |
| `ui/backgrounds/bg-mode-mirror-puzzle-v1.webp` (`.png` master) | Mode card poster | Local **Z-Image-Turbo** batch (`yarn ui-art:local`, take in `ui-backgrounds.zimage.picks.json`), then `yarn assets:ui-backgrounds:export-runtime-webp` | Mirrored hall with rune windows over a reflecting pool. **Mode removed (the mode collapse):** `run-mode-catalog.ts` ships only `classic` and `pass_and_play` and references no poster here, so nothing loads this. Dead art, not a wiring gap — do not restore it. |
| `ui/backgrounds/bg-mode-wild-v1.webp` (`.png` master) | Mode card poster | Local **Z-Image-Turbo** batch (`yarn ui-art:local`, take in `ui-backgrounds.zimage.picks.json`), then `yarn assets:ui-backgrounds:export-runtime-webp` | Volatile violet crystal scattering cards |
| `ui/backgrounds/bg-mode-practice-v1.webp` (`.png` master) | Mode card poster | Local **Z-Image-Turbo** batch (`yarn ui-art:local`, take in `ui-backgrounds.zimage.picks.json`), then `yarn assets:ui-backgrounds:export-runtime-webp` | Calm study alcove, lantern and a row of cards |
| `ui/backgrounds/bg-mode-scholar-v1.webp` (`.png` master) | Mode card poster | Local **Z-Image-Turbo** batch (`yarn ui-art:local`, take in `ui-backgrounds.zimage.picks.json`), then `yarn assets:ui-backgrounds:export-runtime-webp` | Vaulted library, glowing grimoire on a lectern |
| `ui/backgrounds/bg-mode-pin-vow-v1.webp` (`.png` master) | Mode card poster | Local **Z-Image-Turbo** batch (`yarn ui-art:local`, take in `ui-backgrounds.zimage.picks.json`), then `yarn assets:ui-backgrounds:export-runtime-webp` | War-room map pinned with gold pins and cyan threads |
| `ui/backgrounds/bg-mode-meditation-v1.webp` (`.png` master) | Mode card poster | Local **Z-Image-Turbo** batch (`yarn ui-art:local`, take in `ui-backgrounds.zimage.picks.json`), then `yarn assets:ui-backgrounds:export-runtime-webp` | Floating card above a still cavern pool. **Mode removed (the mode collapse):** `run-mode-catalog.ts` ships only `classic` and `pass_and_play` and references no poster here, so nothing loads this. Dead art, not a wiring gap — do not restore it. |
| `ui/backgrounds/bg-mode-pass-and-play-v1.webp` (`.png` master) | Mode card poster | Local **Z-Image-Turbo** batch (`yarn ui-art:local`, take in `ui-backgrounds.zimage.picks.json`), then `yarn assets:ui-backgrounds:export-runtime-webp` | Round table, four chairs, fanned gold-backed cards; previously a WebP-only procedural placeholder. |
| `ui/backgrounds/mode-dungeon-showcase.webp` (`.png` master) | Mode card poster (`dungeon_showcase`) | Local **Z-Image-Turbo** batch (`yarn ui-art:local`, take in `ui-backgrounds.zimage.picks.json`), then `yarn assets:ui-backgrounds:export-runtime-webp` | Horned shadow in a cyan archway behind a ring of cards. |
| `../../../build/icon.png` | Electron / Steam app icon (1024²) | Local **Z-Image-Turbo** batch (`yarn ui-art:local`, take in `ui-backgrounds.zimage.picks.json`), then `yarn assets:ui-backgrounds:export-runtime-webp` (`app-icon-memory-dungeon` entry) | Gold-framed card back with a cyan crystal; replaces the lettered placeholder tile. |
| `ui/backgrounds/bg-mode-placeholder-v1.webp` (`.png` master) | Mode card poster (fallback) | Copy of `bg-mode-endless-v1.png`, then WebP export | Only the explicit `fallback` poster key uses this shared placeholder; live catalog keys point at dedicated rasters. |
| `ui/backgrounds/bg-choose-path-stage-ambient-v2.webp` (`.png` master) | Choose Your Path hero layer (**shipped**) | AI / external (`image_gen.mjs`); path wired from [`ui/index.ts`](ui/index.ts), then WebP export | `ChooseYourPathScreen` soft-light layer over gameplay base. |
| `ui/backgrounds/bg-choose-path-stage-v1.webp` (`.png` master) | Choose Your Path procedural preview/runtime scene | `node scripts/generate-choose-path-background.mjs`, then WebP export | Mid-res procedural plate (~800×500); imported by `UI_ART.choosePathScene`. |
| `ui/brand-crest.svg` | Menu crest | Authored SVG | Crystal sigil in gold frame; reused on **GameOver** hero lockup (**META-002**). |
| `ui/menu-emblem.svg` | Secondary emblem | Authored SVG | Ring + tome motif |
| `ui/divider-ornament.svg` | Hero divider | Authored SVG | Gold gradient + center gem + side flourishes |
| `ui/achievements/ach-*.webp` (49 files, 128x128) | The achievements' medallions: Collection, Achievements tab (beside each title; greyed and dimmed by CSS while locked, Steam's convention) and the results screen's unlock list (`achievementArt.ts`) | **AI-generated**: the Steam achievement icons `project-media/steam/achievements/<API name>_ACHIEVED.jpg` (256x256, the masters, kept there), from the local **Z-Image-Turbo** batches of 2026-10-24, 2026-12-12 and 2026-12-16 (`scripts/card-pipeline/steam-achievements.zimage.manifest.json`, cut by `steam-achievement-icons.py`), re-exported to 128px WebP by `scripts/card-pipeline/achievement-art-export.py` (record: `achievement-art.export.json`) | One file per achievement: the locked look is the same file under `grayscale(1) brightness(0.8)` at 70% opacity (Steam's convention, lighter than the Steam script's `_UNACHIEVED`, which reads near-black at 44px). Shown only off the board, so not in the run preload; the Collection warms them on open. Disclosed under SR-B6 with the rest of the pre-generated art. |
| `ui/achievements/ach-{keeper-no-miss,cartographer-no-miss,warden-no-miss,chain-thirty,three-mutators-no-miss,par-fifteen-under,zone-four-perfect,confluence-no-miss,realm-depth-ten,floor-gold-hundred}.webp` (10 files, 128x128) and their Steam masters `project-media/steam/achievements/<API name>_ACHIEVED.jpg` / `_UNACHIEVED.jpg` | The mastery pass's medallions (2026-12-16, `docs/product/ACHIEVEMENTS_MASTERY_2026-12-16.md`), shown as the row above | **AI-generated**: local **Z-Image-Turbo**, the medallion prompt of `steam-achievements.zimage.manifest.json`, seeds 55390-55480, three candidates each, picked by eye (raw takes in `D:\agent-work\memory-dungeon\2026-12-16-achievements`, not in the repo); cut by `steam-achievement-icons.py --only`, re-exported by `achievement-art-export.py --only` | True Chart was re-prompted once (the first takes painted a square parchment, not a medallion). Disclosed under SR-B6 with the rest of the pre-generated art. |

### Superseded: the authored icon SVGs (shelf stock — do not wire back in)

Every `ui/icons/*.svg` below is **loaded by nothing**. The run's dock and rails draw inline React
components from [`ui/gameplayIcons.tsx`](../ui/gameplayIcons.tsx) instead, and the barrel this table
used to point at (`ui/icons/index.ts`) does not exist. `yarn audit:renderer-assets` lists the whole
block under "art that is only talked about", and this is what it means.

They are kept as source for the authored motifs. If a glyph needs changing, change the component;
adding an `?url` import to re-animate one of these files would put a second, divergent icon set in
the build. The rows keep their original intent so the motif is still findable.

| Path | Role (as designed) | Source / tool | Notes |
|------|------|---------------|-------|
| `ui/relics/relic-*.webp` (53 files, 192x192) | The relics as objects on the store stop (ST-7, `StoreRelicArt`, `relicArt.ts`): one per relic the rules-116 shelf can offer, the Compass Needle (rules 117, rendered 2026-12-08), Mason's Square and the Lodestone (rules 118, rendered 2026-12-09), the Bellows (rules 119, rendered 2026-12-09), the Jeweler’s Loupe and the Gravedigger’s Spade (rules 120, rendered 2026-12-09), the Pendulum (rules 123, rendered 2026-12-10), the Scythe (rules 126, rendered 2026-12-14), the Flint (rules 127, rendered 2026-12-15), and the Miser's Purse (the Coin Purse kit's art, rendered 2026-12-16 in `store-wares.zimage.manifest.json`, picks in `store-wares.zimage.picks.json`), and the 22 pool relics no family offers yet (batch F of `AUTHORED_ASSETS_PLAN_2026-12-16.md`, rendered 2026-12-16 in `relics-pool.zimage.manifest.json`, picks in `relics-pool.zimage.picks.json`), which replace the placeholder tokens of `relicPoolGlyphs.tsx` as soon as a family readies them | **AI-generated**: local **Z-Image-Turbo** batch (`py -3.12 scripts/card-pipeline/batch_local_zimage.py --manifest scripts/card-pipeline/relics.zimage.manifest.json`), take in `relics.zimage.picks.json`, cut by `scripts/card-pipeline/relic-art-export.py` | Positive-only prompts, one object each in the gold-teal card style, rarity-neutral (the CSS frame carries rarity). PNG masters are not kept in the repo (regenerable from the manifest and seeds). Disclosed under SR-B6 with the rest of the pre-generated art. Preloaded with the run (`preloadRelicArtImages`, in the scene step). |
| `ui/wares/ware-*.webp` (6 files, 192x192) | The store stop's tools as objects (batch A of `AUTHORED_ASSETS_PLAN_2026-12-16.md`): Another life, A peek, A shuffle, A bomb, A sweep, Inscribe, in the "Need help now?" row (`StoreVault`, `wareArt.ts`) and as the starting kits' art on the setup sheet (`StoreRelicArt` falls back from `relicArt` to `wareArt`, then to the drawn glyph) | **AI-generated**: local **Z-Image-Turbo** batch, 2026-12-16 (`scripts/card-pipeline/store-wares.zimage.manifest.json`), take in `store-wares.zimage.picks.json`, cut by `scripts/card-pipeline/relic-art-export.py` | Positive-only prompts in the relics' gold-teal object style. PNG masters are not kept in the repo (regenerable from the manifest and seeds). Disclosed under SR-B6 with the rest of the pre-generated art. Preloaded with the run (`preloadRelicArtImages` / `getRunPaintingUrls`, in the scene step). |
| `textures/cards/card-back-element-*.webp` (4 files, 320x467) | The element card backs' painted material plates (batch I of `AUTHORED_ASSETS_PLAN_2026-12-16.md`, owner approved 2026-12-16): ember basalt with ember veins, tide sea stone, moss-edged slate, bone pale stone. `ElementCardBack.tsx` paints the plate under the vignette, the rune and the per-card ink (`cardBackInk.ts`), which are unchanged; until the plate decodes the flat body colour stands in and the back is repainted in place | **AI-generated**: local **Z-Image-Turbo** batch, 2026-12-16 (`scripts/card-pipeline/element-backs.zimage.manifest.json`), take in `element-backs.zimage.picks.json`, cut by `scripts/card-pipeline/element-back-export.py` | Each plate's mean is held on its element's body colour (`ELEMENT_CARD_BACK_BASE`, read by the colour-clarity gate) and its contrast damped so the rune reads; the measured means are in the picks file and `elementCardBackPlates.test.ts` holds them there. PNG masters are not kept in the repo. Disclosed under SR-B6. Preloaded with the tile textures (`preloadTileTextureImages`). |
| `textures/cards/card-back-{lantern-moth,ember-crown,keepers-keys,cartographer-astrolabe,warden-seal,abyss-serpent}.webp` (6 plates, 1052x1536) with `-glow.webp` (6, 1052x1536 RGBA) and `-spin.webp` (6, square RGBA) | The earned card backs (gap 8 of `docs/product/COMPETITOR_REFRESH_2026-12-15.md`): six painted backs in the classic's style, each owned through an achievement and picked in the Collection (`cosmetics.ts`, `cardBackArt.ts`). The plate is the board's hidden side for unsuited cards and the run loading screen's deck; the glow is its cyan runes keyed out, rising with the chain; the spin is its ring of runes, turned by the chain (`AnimatedCardGlow`, placed by `spinDisc`) | **AI-generated**: local **Z-Image-Turbo** batch, 2026-12-16 (`scripts/card-pipeline/card-backs.zimage.manifest.json`, 4 takes each), takes in `card-backs.zimage.picks.json`; cut out of the studio ground and padded to the card's ratio, then `scripts/card-pipeline/cut_card_back_glow.py --disc <picks> --disc-inner` for the light | Only the equipped back's set loads (`setActiveCardBack` in `tileTextures.ts`, with the tile preload). No relief normal of their own: they take the procedural panel normal (`back-normal.webp` is the classic's labyrinth). PNG masters and raw takes are not kept in the repo (`D:\agent-work\memory-dungeon\2026-12-16-card-backs`). Disclosed under SR-B6. |
| `ui/doors/door-<realm>-base.webp`, `-glow.webp` (10 files, 480x665) | The realm travel doors painted (batch B of `AUTHORED_ASSETS_PLAN_2026-12-16.md`): one round-topped archway per realm open onto that realm, shown in `RealmTravel` (`doorArt.ts`) in place of the drawn arch and its sigil, which stay as the fallback; a confluence door shows its two realms split down the middle. The glow breathes (faster in raging weather), brightens on hover and rests brighter with attunement; the realm's material drifts through the opening (`realmDoorDrift.ts`), none under reduced motion | **AI-generated**: local **Z-Image-Turbo** batch, 2026-12-16 (`scripts/card-pipeline/realm-doors.zimage.manifest.json`), take in `realm-doors.zimage.picks.json`, cut into base and additive glow by `scripts/scene-pipeline/segment_realm.py` through `scripts/card-pipeline/realm-door-export.py` | Positive-only prompts in each realm room's palette. The 832x1152 PNG masters are not kept in the repo (regenerable from the manifest and seeds). Disclosed under SR-B6. Preloaded with the run's scene step (`preloadUiRasterImagesFully`). |
| `ui/residents/resident-*.webp` (6 files, 128x128) | The floor residents painted as medallions (batch D): the lost sock, the nervous torchbearer, the hoarding rat, the gossiping skull, the off-duty guard, the sticky toffee, in `FloorResident` (`residentArt.ts`) with a slow idle sway (held under reduced motion); the drawn line portrait stays as the fallback | **AI-generated**: local **Z-Image-Turbo** batch, 2026-12-16 (`scripts/card-pipeline/residents.zimage.manifest.json`), take in `residents.zimage.picks.json`, cut by `relic-art-export.py --size 128 --crop 0.08` | Medallion scaffold (the Steam achievements' family), objects never persons. PNG masters are not kept in the repo. Disclosed under SR-B6. Preloaded with the run (`getRunPaintingUrls`). |
| `ui/emblems/emblem-*.webp` (3 files, 128x128) | The act bosses' emblems (batch E): the Keeper of Halls (keys and a lantern), the Cartographer (a compass rose), the Warden (a violet seal in a cage), at each act's end on the Descent map (`DescentMap`) and over the doors before a boss (`RealmTravel`, `nextBossEmblem.ts`) | **AI-generated**: local **Z-Image-Turbo** batch, 2026-12-16 (`scripts/card-pipeline/boss-emblems.zimage.manifest.json`), take in `boss-emblems.zimage.picks.json`, cut by `relic-art-export.py --size 128 --crop 0.08` | Medallion scaffold in each boss room's light. PNG masters are not kept in the repo. Disclosed under SR-B6. Preloaded with the run (`getRunPaintingUrls`). |
| `ui/icons/icon-inventory-bag-v1.svg` | Gameplay left rail / flyout inventory glyph | Authored SVG | `currentColor` strokes; superseded by `gameplayIcons.tsx` |
| `ui/icons/icon-codex-book-v1.svg` | Gameplay left rail / flyout codex glyph | Authored SVG | Same |
| `ui/icons/icon-main-menu-v1.svg` | Gameplay left rail main menu (abandon) glyph | Authored SVG | Same |
| `ui/icons/icon-menu-hamburger-v1.svg` | Utility flyout toggle | Authored SVG | Same |
| `ui/icons/icon-fit-board-v1.svg` | Mobile fit-board control | Authored SVG | Same |
| `ui/icons/icon-pause-v1.svg` / `icon-play-v1.svg` | Pause / resume rail | Authored SVG | Same |
| `ui/icons/icon-settings-v1.svg` | In-run settings (toolbar) | Authored SVG | Same |
| `ui/icons/icon-shuffle-v1.svg` | Board power: shuffle | Authored SVG | Same |
| `ui/icons/icon-pin-v1.svg` | Board power: pin mode | Authored SVG | Same |
| `ui/icons/icon-destroy-v1.svg` | Board power: destroy pair | Authored SVG | Same |
| `ui/icons/icon-peek-v1.svg` | Board power: peek | Authored SVG | Same |
| `ui/icons/icon-stray-v1.svg` | Board power: stray remove | Authored SVG | Same |
| `ui/icons/icon-undo-v1.svg` | Resolving-phase undo | Authored SVG | Same |
| `ui/icons/icon-score-parasite-crystal.svg` | HUD score parasite mutator crystal glyph | Authored SVG | **HUD-007:** arcane-violet / gold-rim crystal aligned to `VISUAL_SYSTEM_SPEC` + `theme.ts` `--theme-hud-parasite-*`. Was imported by `GameplayHudBar.tsx`, which **no longer exists** — the run HUD is now "The Margin" (`RunShell.tsx`), which draws no mutator crystal. Nothing loads this. |
| `ui/frames/hud-segment-ornament.svg` | HUD score segment flourish | Authored SVG | Hex motif. This table claimed it was "used in `GameScreen.module.css`"; that stylesheet does not mention it and nothing in `src/` references `ui/frames/` at all. The flourish went with the same HUD rewrite. Nothing loads this. |
| `textures/cards/authored-card-back.svg` | Tile **hidden** side (default runtime) | Shared authored SVG card back; wired from `tileTextures.ts` and `TileBoardScene.tsx`. WebGL merged mesh when under byte/vertex caps ([`cardSvgPlaneGeometry.ts`](../components/cardSvgPlaneGeometry.ts)). | Shelf stock: the runtime back is the equipped painted back (`cardBackArt.ts`: `card-back-painted.webp` by default, or an earned back). |
| `textures/cards/back.svg` | Legacy hidden-side trace | SVG Storm-style trace | Shelf stock only; not the default runtime card back. |
| `textures/cards/front.svg` | Face-up panel (default runtime) | Traced front; pairs with the shared hidden-side SVG at runtime | Same atomic SVG pipeline. |
| `textures/cards/authored-card-front.svg` | Alternate face panel reference (optional) | Hand-authored stone frame + center well | Shelf stock only. |
| _(not in repo)_ `tmp/card-backs-normalized/` | Local SDXL batch card-back experiments | `yarn card-backs:local` → [`batch_local_card_backs.py`](../../../scripts/card-pipeline/batch_local_card_backs.py); manifest [`generated-backs-last-run.json`](../../../scripts/card-pipeline/generated-backs-last-run.json) | Gitignored temp output only; the runtime backs are listed above (`cardBackArt.ts`). |
| `textures/cards/edge.png` | Card edge map | `scripts/card-pipeline/generate-card-textures.ps1` | Pairs with `tileTextures.ts` |
| `textures/cards/panel-roughness.png` | Panel roughness | `scripts/card-pipeline/generate-card-textures.ps1` | |
| `textures/cards/edge-roughness.png` | Edge roughness | `scripts/card-pipeline/generate-card-textures.ps1` | |
| `textures/cards/back-normal.webp`, `front-normal.webp` (`.png` masters retained) | Runtime card normal maps | `yarn card-normals:export-runtime-webp` from generated PNG normal maps | Imported by `tileTextures.ts`; PNG masters are retained for regeneration/reference. |
| `textures/cards/reference-back.png` | Card-back **pipeline source** (normalize / PS1 raster steps) | Authored / AI → normalize | Default input for [`generate-card-textures.ps1`](../../../scripts/card-pipeline/generate-card-textures.ps1); **not** the runtime `authored-card-back.svg` URL in `tileTextures.ts`. |
| `textures/cards/front-face.png` | Card-face **pipeline output** / plate reference | Same PS1 pipeline from `reference-back.png` | Runtime faces still use `front.svg` + illustration mats unless you replace imports. |
| `cards/illustrations/face-panel-01.webp` … `face-panel-80.webp` (`.png` masters retained) | Tarot illustration **mat** runtime rasters (center panel), tiered common/uncommon/rare | `yarn face-panels:local` → [`batch_local_face_panels.py`](../../../scripts/card-pipeline/batch_local_face_panels.py) (SDXL, gold–cyan brief matching the main-menu shell), then `yarn face-panels:export-runtime-webp`; URL barrel [`facePanelRasterUrls.ts`](../cardFace/facePanelRasterUrls.ts). An alternative full-bleed **Z-Image-Turbo** set exists behind `yarn face-panels:local:zimage` / `face-panels:install:zimage` (`face-panels.zimage.manifest.json`) but is **not** shipped: the gold–cyan SDXL fronts are the intended card style. | Weighted fallback in [`weightedFacePanelPool.ts`](../cardFace/weightedFacePanelPool.ts); slot order 01-48 common, 49-72 uncommon, 73-80 rare is fixed. Legacy `deck-01..06.svg` stay referenced for `yarn build:card-illustration-manifest`. |
| _(not in repo)_ `tmp/face-panels/` | Local SDXL batch staging | Same | Gitignored until copied into `cards/illustrations/`. |

### Card faces: atomic SVG vs overlay FX

`authored-card-back.svg` / `front.svg` are treated as **one drawable** everywhere it matters for gameplay parity:

- **WebGL:** [`tileTextures.ts`](../components/tileTextures.ts) loads each side as a single URL; [`cardSvgPlaneGeometry.ts`](../components/cardSvgPlaneGeometry.ts) merges paths into one plane mesh per side (vertex cap in that file).
- **DOM:** [`TileBoard.module.css`](../components/TileBoard.module.css) uses each file as a full-bleed `background-image` on `.cardBack` / `.cardFaceFront`.

**Independent motion or glow** on motifs is **not** done by parsing those SVGs into React subtrees; both DOM and WebGL use the same atomic raster/SVG layers plus existing tint and overlay textures from `tileTextures.ts`.

## Typography (self-hosted)

| Package | License | Usage |
|---------|---------|--------|
| `@fontsource/cinzel` | OFL-1.1 | Display / titles via `global.css` |
| `@fontsource/source-sans-3` | OFL-1.1 | UI + body via `global.css` |

Latin subsets only to limit bundle size.

## Gameplay icon set (`AST-006`)

**Left rail / board powers:** authored SVGs under [src/renderer/assets/ui/icons/](ui/icons/) with barrel [index.ts](ui/icons/index.ts); consumed from `GameLeftToolbar` as `<img>` (`.toolbarGlyphImg`).

**Main menu / settings:** still use `<img>` and assets from the shell `UI_ART` barrel or screen-local paths—not this icons folder. If menu rows gain circular icon buttons that must match the gameplay rail stroke weight, extend **`ui/icons/`** (and this table) or add a small `menuIcons` barrel rather than forking a second SVG style.

**Legacy stroke components:** [src/renderer/ui/gameplayIcons.tsx](../ui/gameplayIcons.tsx) remains for any non-toolbar consumers and re-export from [src/renderer/ui/index.ts](../ui/index.ts).

## Regenerating rasters with OpenAI

With `OPENAI_API_KEY` set:

```bash
# Print exact card PNG dimensions for a given long edge (default 2048)
yarn card-texture:ideal
yarn card-texture:ideal 3072

# Menu / wide hero (default if you omit resolution)
yarn imagegen -- --prompt "YOUR PROMPT" --out src/renderer/assets/ui/backgrounds/name.png

# Optional raster back (if not using `authored-card-back.svg`): API 1024×1536 → trim → normalize to exact 0.74:1.08
# yarn imagegen … --out tmp/card-back-raw.png
# yarn png:trim-bbox tmp/card-back-raw.png tmp/card-back-trimmed.png --pad 2
# powershell … normalize-card-texture.ps1 … -OutputPath src/renderer/assets/textures/cards/some-back.png

# Vector sides: edit `authored-card-back.svg` / `front.svg` (also `?url` imports in `tileTextures.ts`). WebGL builds merged meshes in `cardSvgPlaneGeometry.ts`.
```

In-game mapping is **contain** (not cover): full illustration stays visible; stretch is avoided so filigree/gems stay round.

Square **1024×1024** (icons / non-card): `--resolution card` or `square`. Explicit size: `--size 1536x1024` (overrides `--resolution`).

Presets: `yarn imagegen -- --list-resolutions`. Optional `--quality low|medium|high|auto` for `gpt-image-*`.

Add or update a row in this table when you replace a file.

## Realm and element sounds (CC0 recordings, 2026-10-01)

The owner asked for free, royalty-free recordings in place of the procedural realm sounds. All four sources are **CC0** (public domain, no attribution required); credited here anyway. Trimmed to one-shots, faded, loudness-normalised to about -19 LUFS (the match samples sit near -17), -1.5 dBTP, 48 kHz stereo Ogg Vorbis q5. Played with a natural envelope (`"envelope": "natural"` in `audio/sfx/manifest.json`).

| Runtime file(s) | Role | Source | Author | License |
|---|---|---|---|---|
| `audio/sfx/realm-fire-1..3.ogg` | Fire: wildfire, firestorm, scald, a fire group's cast | "Basic Spell Impacts [Free/CC0]", Fire Spell Impact 3, 4, 5 - https://lentikula.itch.io/freecc0-basic-spell-impacts-sfx | lentikula | CC0 1.0 |
| `audio/sfx/realm-ice-1..3.ogg` | Frost: frostbite, a frost group's freeze | same pack, Ice Spell Impact 3, 4, 5 | lentikula | CC0 1.0 |
| `audio/sfx/realm-water-1..2.ogg`, `realm-douse.ogg` | Water: current, spring tide, undertow, a water group's wash; a doused fire (Impact 4, first 0.9 s) | same pack, Water Spell Impact 1, 4 | lentikula | CC0 1.0 |
| `audio/sfx/realm-lightning-1..2.ogg`, `realm-static.ogg` | Storm: lightning, thunderclap, a reaction; static (Impact 5, first second) | same pack, Lightning Spell Impact 1, 4, 5 | lentikula | CC0 1.0 |
| `audio/sfx/realm-earth.ogg` | Grove: overgrowth, bloom, snare, a grove group's entangle | "Earth Element Magic Spell" - https://opengameart.org/content/earth-element-magic-spell | qubodup | CC0 |
| `audio/sfx/realm-burnout.ogg` | A fire burning out | "Fire Crackling" (fire-1.wav, first 1.6 s, compressed) - https://opengameart.org/content/fire-crackling | AntumDeluge | CC0 |
| `audio/sfx/realm-wind.ogg` | Blizzard, whiteout | "wind whoosh loop" (0.3-2.1 s) - https://opengameart.org/content/wind-whoosh-loop | SketchMan3 | CC0 |

## Item and item-drop sounds (CC0, Kenney, 2026-10-08)

The owner asked for royalty-free sounds for the item effects and the item drops. Every Kenney pack is **CC0** (public domain: commercial use in a paid Steam or mobile game, no attribution required; each pack's `License.txt` says so); credited here anyway. Peak-normalised to -5 dBFS to sit with the realm sounds, 44.1 kHz Ogg Vorbis q5. Played by `playItemEffectSfx` and `playItemDropSfx` (`audio/gameSfx.ts`) over a quieter procedural layer.

| Runtime file(s) | Role | Source | Author | License |
|---|---|---|---|---|
| `audio/sfx/item-bomb-1.ogg` | A bomb going off (two takes) | "Sci-Fi Sounds - https://kenney.nl/assets/sci-fi-sounds", `explosionCrunch_000.ogg` | Kenney (kenney.nl) | CC0 1.0 |
| `audio/sfx/item-bomb-2.ogg` | A bomb going off (two takes) | "Sci-Fi Sounds - https://kenney.nl/assets/sci-fi-sounds", `explosionCrunch_003.ogg` | Kenney (kenney.nl) | CC0 1.0 |
| `audio/sfx/item-meteor.ogg` | A meteor landing | "Sci-Fi Sounds - https://kenney.nl/assets/sci-fi-sounds", `lowFrequency_explosion_000.ogg` | Kenney (kenney.nl) | CC0 1.0 |
| `audio/sfx/item-swap.ogg` | Two cards swapped | "RPG Audio - https://kenney.nl/assets/rpg-audio", `cloth2.ogg` | Kenney (kenney.nl) | CC0 1.0 |
| `audio/sfx/item-pin.ogg` | A card pinned | "RPG Audio - https://kenney.nl/assets/rpg-audio", `metalClick.ogg` | Kenney (kenney.nl) | CC0 1.0 |
| `audio/sfx/item-flash.ogg` | A pair flashed | "Interface Sounds - https://kenney.nl/assets/interface-sounds", `glass_002.ogg` | Kenney (kenney.nl) | CC0 1.0 |
| `audio/sfx/item-undo.ogg` | A turn undone | "Interface Sounds - https://kenney.nl/assets/interface-sounds", `minimize_004.ogg` | Kenney (kenney.nl) | CC0 1.0 |
| `audio/sfx/item-wild.ogg` | The joker matched | "Interface Sounds - https://kenney.nl/assets/interface-sounds", `maximize_006.ogg` | Kenney (kenney.nl) | CC0 1.0 |
| `audio/sfx/drop-common.ogg` | A common item drop | "Interface Sounds - https://kenney.nl/assets/interface-sounds", `confirmation_001.ogg` | Kenney (kenney.nl) | CC0 1.0 |
| `audio/sfx/drop-uncommon.ogg` | An uncommon item drop | "Interface Sounds - https://kenney.nl/assets/interface-sounds", `confirmation_003.ogg` | Kenney (kenney.nl) | CC0 1.0 |
| `audio/sfx/drop-rare.ogg` | A rare item drop | "Interface Sounds - https://kenney.nl/assets/interface-sounds", `glass_005.ogg` | Kenney (kenney.nl) | CC0 1.0 |
| `audio/sfx/drop-epic.ogg` | An epic item drop | "Impact Sounds - https://kenney.nl/assets/impact-sounds", `impactBell_heavy_001.ogg` | Kenney (kenney.nl) | CC0 1.0 |
| `audio/sfx/drop-legendary.ogg` | A legendary item drop | "Impact Sounds - https://kenney.nl/assets/impact-sounds", `impactBell_heavy_003.ogg` | Kenney (kenney.nl) | CC0 1.0 |

## Authored cues (AI-generated, local ACE-Step 1.5, 2026-12-16)

Batch G of `docs/internal-wiki/AUTHORED_ASSETS_PLAN_2026-12-16.md`. **AI-generated** text-to-music with the local **ACE-Step 1.5** (MIT licence, trained on licensed and royalty-free data), text-only prompts with no reference audio (`RIGHTS.md` workflow A), disclosed under SR-B6. Rendered at three takes per job from `scripts/audio-pipeline/jobs.authored-cues-2026-12-16.json`; the take and the excerpt were picked by measurement (no one listened): an attack out of near-quiet, one gesture, a decay inside the window, no clipping. Trimmed with a 5 ms fade in and a 120 ms fade out, levelled to -19 LUFS (the frequent cues -22 to -24, the tick by peak at -12 dBFS), 48 kHz stereo Ogg Vorbis q4. The picks, excerpts and measured levels are recorded in the jobs file. Each plays ahead of the procedural cue it sits on, which drops to 0.45x and stays the decode fallback. The WAV masters are on the build machine, not in the repo.

| Runtime file | Plays for | Replaces (still under it) |
|---|---|---|
| `audio/sfx/keeper-swap.ogg` | The Keeper swaps its rooms | `DEEP_GAME_CUE_SOUNDS.keeper_swap` |
| `audio/sfx/cartographer-turn.ogg` | The Cartographer turns its lower deck | `DEEP_GAME_CUE_SOUNDS.cartographer_turn` |
| `audio/sfx/spiral-seal.ogg` | A ring of the Spiral seals | `DEEP_GAME_CUE_SOUNDS.spiral_seal` |
| `audio/sfx/dread-climb.ogg` | The Dread climbs a tier | `DEEP_GAME_CUE_SOUNDS.dread_tier` |
| `audio/sfx/relic-fire.ogg` | A held relic firing, once per batch and never twice in 260 ms (`playRelicFireSfx`) | nothing: it was silent |
| `audio/sfx/study-tick.ogg` | The study timer's last three seconds, two semitones higher each second | `playStudyClosingTickSfx`'s triangle |
| `audio/sfx/store-open.ogg` | The store stop opening (`useAuthoredStings.ts`; the owner's call, one call site) | nothing: it opened silently |
| `audio/sfx/boss-intro.ogg` | An act boss's floor dealt, once, not on a restore (`useAuthoredStings.ts`; the owner's call) | nothing: no boss sting existed |
