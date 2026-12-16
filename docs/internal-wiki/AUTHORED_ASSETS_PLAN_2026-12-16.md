# Authored assets plan: the filler a player still sees (2026-12-16)

The owner wants authored art and sound for everything that still shows filler, in the house style and in
the "authored, lively" spirit of [`AGENTS.md`](../../AGENTS.md) (a painted room is never still, light
comes as relightable layers). This page lists that filler, the house prompt scaffold, and batches that one
agent each can take. Image manifests and the ACE-Step jobs file are already written, so a generation agent
only has to render, pick and wire. **Nothing in this plan has been rendered yet.**

## How filler was defined

Filler here means what a player can actually reach and see or hear. A grep hit is not enough.

- `yarn audit:renderer-assets` (2026-12-16) found 21 files that only docs mention and 38 candidate orphans.
  - The 21 are the removed-mode posters, `ui/icons/*.svg`, `ui/frames/hud-segment-ornament.svg` and
    `bg-board-arcane-table-v1`. All are dead or superseded, not filler.
  - The 38 orphans are the realm and boss room layers plus the realm loops. They load through
    `import.meta.glob` and dynamic paths (`realmRoomArt.ts`, `gameplayMusic.ts`), so the audit's substring
    search cannot see them. They are live.
- `ASSET_SOURCES.md` and `assetDropInReadiness.ts` were read for these sources:
  - the `placeholder` rights status: no category carries it today;
  - the Pillow rasters: the arcane workshop and the arcane table;
  - `bg-choose-path-stage-v1` (procedural);
  - `bg-mode-placeholder-v1`.
- Audio: every cue in `gameSfx.ts`, `uiSfx.ts`, `realmAmbientBed.ts` and the music modules was traced
  against `audio/**/manifest.json`. Every manifest entry points at an `.ogg` that exists.
- Glyphs: each family in the brief was traced to its component (table below).
- Screens: the playtest could not run. The load average was 42 to 54 against the limit of 24, so these
  recent captures were used instead:
  - setup sheet, `D:\agent-work\memory-dungeon\2026-12-15-setup-depths-fit`;
  - store stop and results, `2026-12-14-menu-fit\merged-test-results\playtest-self-guided`;
  - Collection relics and results ledger, `2026-12-12-demo\screenshots`;
  - run loading, `2026-12-06-steam-smoke`;
  - floor clear, `2026-12-15-floorclear-fit`.
- A fresh playtest started on 2026-12-16 at 16:10, when the VM was quiet. It reached floor 3 of the
  careful run, `test-results/playtest/careful/0[1-3]-floor-*.png`, before an external VM restart stopped
  it. Its floor-3 shot is where the element card backs below were found.
- **Not looked at on screen:** the realm doors, Codex, Inventory, the Descent map, a boss floor and the
  main menu. Their rows below come from the code. Re-check them with
  `PLAYWRIGHT_PORT=5373 gpuq yarn test:e2e:playtest --workers=1` when the VM is quiet.

## Out of scope (do not plan art for these)

| Item | Why |
|---|---|
| `bg-mode-daily/puzzle/mirror-puzzle/meditation-v1` | Removed modes, dead art, do not restore (`ASSET_SOURCES.md`). |
| `bg-mode-scholar/pin-vow/wild/practice-v1` | `modeArt.ts` still maps them, but `run-mode-catalog.ts` ships only `classic` and `pass_and_play`, so no screen reaches them. Not filler, but not live either. |
| `ui/icons/*.svg`, `ui/frames/hud-segment-ornament.svg` | Superseded shelf stock. The glyphs live in `gameplayIcons.tsx`. |
| Pickup dots, the clump-read next-card mark | Another agent owns them. |
| `bg-mode-placeholder-v1` | Reached only through the explicit `fallback` poster key. Both live modes have their own poster. |
| `bg-choose-path-stage-v1` (procedural plate) | Shown only when no mode is `available`. Classic always is, so in practice it is unreachable. Classic plays `PortalScene`. |
| Trait marks (pips and bars, `tile-trait-marks.ts`) | A deliberate shape code for readability, not a pictorial gap. |
| Achievement toasts | Suppressed on purpose (`GameScreen.tsx`). |
| The daily music composer, the combo synth layers (`playComboMatchLayers`, heat sparkle), realm `chime` events | Synth by design. The combo must climb without end (AGENTS rule 2), and the chimes were left synth on purpose (`gameSfx.ts` comment). |

### Owner conflicts (listed, not planned)

- **Arcane workshop** (`bg-gameplay-arcane-workshop-v1`, a Pillow raster): a painted Z-Image take exists
  in `ui-backgrounds.zimage.manifest.json` with an alpha profile in `masks/`. It was installed once and then
  reverted by request. `UI_ART.gameplayWorkshopScene` also has no consumer today, so neither version shows.
- **Arcane board table** (`bg-board-arcane-table-v1`, a Pillow raster): it has a Z-Image slate alternative,
  not shipped by choice. Nothing has shown it since 2026-10-08, because the room has its own floor (AGENTS rule 4).
- **Element card backs** (row 0 below): the flat body behind the rune and the per-card ink rosette was
  built that way on purpose. `ElementCardBack.tsx` says "clean card bodies", and `cardBackInk.ts` says
  "ink and paper only… never a fill". The colour-clarity gate also measures against those body colours.
  Batch I paints only the plate under the rune and the ink. Ask before installing.
- **Dock tool icons** (`gameplayIcons.tsx`): 2 px `currentColor` line icons. The store and the kits draw
  the same tools as multi-fill objects, so peek is an eye in the dock and a crystal in the store, and the
  bomb differs too. Painting the dock is not proposed: the icons are chrome at 24 px. The owner should say
  whether the dock follows the store's motifs (an SVG redraw, batch H).
- **Thumbnails on the ink-and-paper screens**: the art rule forbids backdrops on Collection, Codex,
  Profile, Inventory and Settings. A relic or achievement thumbnail in a card is not a backdrop, but C1 and
  C2 put painted objects on those pages. Confirm before wiring.
- **Missing sounds that may be deliberate**: the store stop opens silently and there is no boss sting.
  Batch G has takes for both; the owner decides whether they play.

## House style (the scaffold every manifest uses)

Z-Image-Turbo runs with no negative prompt, and the art rules want positive-only prompts. So every prompt
describes only what is there. Guard phrases are positive ("clean unmarked surfaces", "one clear object
filling the middle"), never "no text". The older "no text, no people" tails in
`ui-backgrounds` and `scene-moods` are the legacy style. Each new prompt was linted for
`no|not|without|never|none|nothing`.

### Palette

The palette is `theme.ts` and the menu cathedral:
- deep midnight blue-black stone;
- antique gold trim and warm gold highlights;
- a cool cyan arcane glow.

A realm takes its room's own pair:
- frost: pale cyan and silver;
- ember: ember orange and charcoal;
- tide: sea green and bronze;
- storm: violet and copper;
- grove: moss green.

A boss takes its room's light:
- Keeper: honey amber;
- Cartographer: moonlight and brass;
- Warden: violet seal.

### Families

| Family | Scaffold (verbatim tail) | Render | Cut |
|---|---|---|---|
| **Object, gold-teal card style** (relics, store wares) | `Dark fantasy game relic: <object>, centred alone on a plain deep slate-blue ground with soft even studio light from the front, gentle cyan rim glow and warm gold highlights, painterly dark fantasy digital painting in gold and teal, one clear object filling the middle of the square image, crisp silhouette readable at small size.` | 768x768, 8 steps, 2-3 takes | `relic-art-export.py` crops 12% a side, 192x192 WebP q82. The CSS frame carries rarity, so the art is rarity-neutral. |
| **Medallion** (residents, boss emblems; Steam achievements already use it) | `Dark fantasy game emblem: <object>, centred on a round dark stone medallion with a thin antique gold rim, gentle cyan rim glow and warm gold highlights, deep shadows, painterly digital painting in gold and teal, a single clear emblem that fills the square image edge to edge, crisp silhouette readable at small size.` | 768x768 | `relic-art-export.py --size 128` |
| **Painted room / scene** (realm and boss rooms, the shop, the void) | `Dark fantasy digital painting, wide cinematic shot from a low camera inside <place>: …, the foreground floor open, clear and empty, …, painterly, symmetrical composition centred on the floor, clean unmarked surfaces.` | 1376x768 | `segment_realm.py` / `realm_layers.py` gives a dark **base** plus additive **glow** layers (`plate + glow × heat`), and `upscale_realms.py` cuts it at 2x for phones. It needs `realmRoomLife.ts` drifts, mist, glints and one event (AGENTS rule 3). |
| **Doorway vignette** (new, realm doors) | `Dark fantasy digital painting, a tall round-topped stone archway seen straight on, the arch filling the whole image edge to edge, its heavy door swung open onto <realm view>, <hue> light pouring out through the opening …, symmetrical composition centred on the opening, clean unmarked surfaces.` | 832x1152 portrait | `segment_realm.py` gives a base plus a realm-hue glow, exported at about 480x640 WebP. The glow is what the door's hover and the realm's attunement drive. |
| **Ink and paper** (Codex, Collection, Profile, Inventory, Settings) | No painted backdrops. Glyphs are authored SVG in the ink of `CodexScreen` and `CollectionScreen`: one line weight, `currentColor` plus the gold accent token, no gradients. | SVG by hand | A component, like `gameplayIcons.tsx`, `EvolutionGlyph.tsx` and `relicPoolGlyphs.tsx`. |

Rendering commands:
- images: `py -3.12 scripts/card-pipeline/batch_local_zimage.py --manifest <m> --out D:/agent-work/memory-dungeon/<date>-<batch>`
  (`--cpu-offload` when VRAM is short);
- contact sheet: `<out>/contact-sheet.png`;
- candidate n is rendered at `seed + n - 1`, which is why seeds step by 10.

Seed ranges, so nothing collides:

| Range | Use |
|---|---|
| 41xxx | UI backgrounds |
| 52xxx | moods, face panels |
| 53xxx | realm rooms |
| 54xxx | boss rooms |
| 55xxx | Steam achievements |
| **56xxx** | realm doors (new) |
| **57xxx** | boss emblems (new) |
| **58xxx** | residents (new) |
| **59xxx** | element card backs (new) |
| **60xxx** | earned card backs (`card-backs.zimage.manifest.json`, gap 8 of the competitor refresh) |
| 71000-71400 | relics |
| **71500-71710** | pool relics (new) |
| **72000-72060** | store wares (new) |

### Audio recipe

| Source | Recipe |
|---|---|
| ACE-Step 1.5 (cues and loops) | `run-ace-batch.mjs` with `CROSS_REPO_LIBS_ROOT` and `ACESTEP_PYTHON` set; `text2music`, 8 steps, key `A minor` (the run music's A, B, D, E frame). Pick takes **by measurement** (`pick-ace-takes.py`: onset spikiness, brightness, level evenness, clipping, loop seam). Then trim, 48 kHz stereo 16-bit WAV masters, and `export-runtime-ogg.mjs` (q4 for sfx/ui, q5 for music). |
| ACE-Step references | **Text only (`RIGHTS.md` workflow A).** The existing cue jobs were steered by the `dont_modify/` Ballance rip, which `RIGHTS.md` flags for clearance before a commercial release. New jobs carry no `reference_audio`. If one needs steering, use the shipped CC0 takes (`sfx/realm-*.ogg`, `sfx/item-*.ogg`) at 0.2 to 0.4. |
| CC0 recordings | Kenney packs and lentikula / OpenGameArt CC0. Trim to a one-shot. Realm sounds sit at about -19 LUFS and -1.5 dBTP, 48 kHz Ogg q5; item sounds are peak-normalised to -5 dBFS. `"envelope": "natural"`. Credit in `ASSET_SOURCES.md` and `scripts/third-party-notices.mjs`. |
| Wiring pattern | The manifest entry in `audio/sfx/manifest.json`. The sample plays ahead of a quieter synth layer (0.45x, the `playItemEffectSfx` pattern), so the procedural sound stays as the decode fallback. `preloadSampledSfx` loads it with the run. |

Music levels: realm loops at -19.3 LUFS; nothing goes into `music/realm/`, because any file there plays.

## The filler, ranked by how often a player sees or hears it

"Preload" means: a run-time asset must join the run preload (`preloadRunAssets.ts`, via
`preloadRelicArtImages`, `preloadSampledSfx` or the scene step), or `e2e/asset-streaming.spec.ts` fails
once it is requested after the board appears.

| # | Item | Where it shows | Now | Target family | Size / format | Layers / alpha | Wiring | Preload | Batch |
|---|---|---|---|---|---|---|---|---|---|
| 0 | Element card backs: ember, tide, moss, bone | **Every hidden card** on a floor whose cards carry an element (the whole board on the floor-3 playtest shot) | Canvas flat fill plus a soft vignette, a Unicode rune (▲ ≈ ✿ ◆) in `system-ui` (`ElementCardBack.tsx` `paintElement`), and the per-card ink rosette and hatching shader (`cardBackInk.ts`). Next to the painted gold-labyrinth back of an unsuited card it reads as flat vector. | Material plate (new family) | Master 704x1024 PNG, runtime 320 px wide canvas (2x for phones) | Opaque plate under the drawn rune and the ink. The mean colour stays near `ELEMENT_CARD_BACK_BASE` (`colourClarity.test.ts`). A glow layer is optional: empowered light already comes from the shared particle pool. | `paintElement` draws the plate image before the vignette; rune and ink unchanged. Rune drawn as an authored SVG path instead of a font glyph (batch H). | Tile-texture preload (`preloadTileTextureImages`); the canvas is painted at floor warm-up | I (owner call) |
| 1 | Store tools: Another life, A peek, A bomb (A sweep, Inscribe on trait-charge rules) | Store stop "Need help now?" row, every 3rd floor, beside the painted relics | 40x40 multi-fill SVG (`storeWareGlyphs.tsx`), visibly flat next to the relic paintings | Object, gold-teal | 192x192 WebP | Opaque, framed by the CSS | A new `ui/wares/wareArt.ts` (glob `ware-*.webp`, like `relicArt.ts`). `StoreVault.tsx:180` uses it, falling back to the glyph. | Add the ware URLs to `preloadRelicArtImages` | A |
| 2 | Starting kits: seer, sapper, spare, purse | Setup sheet kit picker, every run start | Same SVG glyphs via `StoreRelicArt` (only `gilded` is painted); "No kit" is a dashed box | Same art as #1 plus `relic-misers-purse` | 192x192 WebP | Opaque | `StoreRelicArt` tries `relicArtUrl`, then `wareArtUrl`, then the glyph. `misers_purse` wires itself. | Menu screen: `preloadModePosterRasterImages` or the startup UI rasters | A |
| 3 | Realm travel doors (5 realms; confluence doors show two) | After a floor clear and after the store stop; the boss-door variant | Unicode sigil (❄ ▲ ≈ ϟ ♣) on a CSS gradient arch (`RealmTravel.tsx:28`, `.arch`) | Doorway vignette | Master 832x1152 PNG, runtime about 480x640 WebP base + glow | Base plus additive realm-hue glow; the arch shape comes from the CSS `border-radius` clip | `.arch` gets `background-image` base, and a glow layer whose opacity follows hover, attunement and weather. The arch must grow (today `clamp(4rem,10vh,6rem)` tall); check 390x844 and 844x390. A confluence door shows its two realms' doors split down the middle. It needs a living touch (rule 3): a drift of the realm's material through the opening, from `sceneAmbient.ts`. | Run asset: join the scene step | B |
| 4 | Collection, Relics tab: the ban list | Collection (meta) | Text-only toggle cards, though all 30 shelf relics have paintings | Existing rasters, no generation | 192x192 (exists) | Opaque in the rarity frame | `CollectionScreen.tsx:217` renders `<StoreRelicArt id rarity size="rail">` in the card head. Owner call on thumbnails on an ink-and-paper page. | Meta screen: none needed | C1 |
| 5 | Achievements (39) | Collection Achievements tab, results-screen list | Text only. The 39 painted emblems exist only as Steam JPGs (`project-media/steam/achievements/*_ACHIEVED.jpg`, 256 px) | Existing medallions, re-export only | 128x128 WebP plus a grey locked variant (the `_UNACHIEVED` cut) | Opaque round medallion; CSS `border-radius:50%` | Convert to `ui/achievements/ach-<id>.webp`, glob barrel `achievementArt.ts`, and show beside the title. Owner call as for #4. | Results screen is after the run: confirm `asset-streaming.spec` ends its window there; if not, preload | C2 |
| 6 | Floor residents (6: lost sock, nervous torchbearer, hoarding rat, gossiping skull, off-duty guard, sticky toffee) | Bottom-left of the board on any floor with a resident | One stroke path each (`FloorResident.tsx:8`) | Medallion | 128x128 WebP | Opaque round | `FloorResident` gets `<img>` from a `residentArt.ts` glob, falling back to the path | Run asset: join `preloadRelicArtImages` | D |
| 7 | Run loading screen deck | Every run start or continue, over the painted room | CSS-gradient rectangles (`RunLoadingScreen.module.css:88`) | Existing `textures/cards/card-back-painted.webp`, no generation | exists | `card-back-glow-runes.webp` can breathe on top | `.card` gets `background-image` of the painted back | Already preloaded as a tile texture; verify it is decoded before the loading screen | C3 |
| 8 | Boss floor sounds: Warden re-deal, Keeper swap, Cartographer turn; boss floor start | Boss floors 24, 40, 60, and every Depth that adds bosses | Synth only (`DEEP_GAME_CUE_SOUNDS`, `gameSfx.ts:1441`); there is no boss intro sting | ACE-Step cue | 2-5 s Ogg | n/a | `sfx/manifest.json` plus a sample ahead of the synth | `preloadSampledSfx` | G |
| 9 | Store opening, Fever arrival, a held relic firing | Store every 3rd floor; Fever a few times a run; relic procs often with a full build | Store: silent. Fever: synth. Relic fire: silent (no `relic` case in `playItemEffectSfxUnguarded`) | ACE-Step cue | 2-3 s Ogg | n/a | Store: play in `StoreVault` mount (`playMenuOpen` is already called on buy). Fever: ahead of `playChainFeverArrivalSfx`. Relic: new `case 'relic'` | `preloadSampledSfx` | G |
| 10 | Descent map act and boss markers | Run details, Descent map (`DescentMap.tsx`), boss-door heading | CSS progress bars and text boss names | Medallion | 128x128 WebP | Opaque round | `DescentMap` places an emblem at each act's end; `RealmTravel` boss heading | Run asset: scene step | E |
| 11 | Deep-game family cues: sleeper wake, mask drop, wanderer step, spiral seal, Dread tier climb; study closing tick | Floors with those families (every few turns when present); the tick every floor | Synth only | ACE-Step cue | 1-4 s Ogg | n/a | As #8 | `preloadSampledSfx` | G |
| 12 | Item verbs: still bell, miser's purse, storm glass, crucible, reprise, carve, hold, hold release, ignite, resolve | Item use (rare) | Synth only (`gameSfx.ts:1228-1318`) | CC0 recordings (Kenney), not ACE | Ogg q5 | n/a | `playItemEffectSfx` sample table | `preloadSampledSfx` | G2 |
| 13 | Mutators (13), Depth rungs (20), Vows (2), Codex topics (12), element runes (▲ ≈ ✿ ◆ as Unicode), realm sigils, evolution glyphs (6, stroke), meteor ☄ | Inventory, results chips, run details, Codex, setup sheet, resonance strip | Text, Unicode, or single stroke icons | Ink and paper, authored SVG | 24-40 px SVG components | `currentColor` plus the gold accent | New `mutatorGlyphs.tsx`, `codexGlyphs.tsx`, `elementRunes.tsx`; the Depth ladder gets a rung mark per milestone | Inline SVG: none | H |
| 14 | 22 pool relics without paintings (`almanac`, `anvil`, `chalk_mark`, `clean_sweep`, `conduit_lens`, `cornerstone`, `echo_bell`, `echo_drum`, `fuse_cord`, `gleaners_basket`, `heavy_mallet`, `keystone`, `kinship_knot`, `plumb_line`, `powder_keg`, `quench_tongs`, `scouts_cord`, `sickle`, `spyglass`, `stasis_seal`, `surveyors_chain`, `whisper_coin`) | Store shelf **once each family puts them in its `*_POOL_READY`**; none is offered today | Placeholder token (`relicPoolGlyphs.tsx`, "Placeholders a family's owner may redraw") | Object, gold-teal | 192x192 WebP | Opaque | Drop-in: `relic-<id>.webp` wires itself (`relicArt.ts` glob) | Drop-in: preloaded by `preloadRelicArtImages` | F |
| 15 | Legacy elemental wares (`focus_*`, `prime_*`, rules 55-57 replays only) | Store on an old-rules replay | Plain cyan circle fallback (`storeWareGlyphs.tsx:192`) | Not worth art: old-rules replays only. An SVG token in batch H if anything. | | | | | H |

## Generation batches (one agent each, in order of visibility)

| Batch | What | Count | Ready-to-run file | After rendering |
|---|---|---|---|---|
| **A** | Store tools and the kits' art | 7 (6 wares plus `relic-misers-purse`) | [`scripts/card-pipeline/store-wares.zimage.manifest.json`](../../scripts/card-pipeline/store-wares.zimage.manifest.json) | Write `store-wares.zimage.picks.json`, then `relic-art-export.py --batch <dir> --manifest …store-wares… --picks …store-wares.zimage.picks.json`. Add `ui/wares/wareArt.ts` and the fallbacks in `StoreVault` and `StoreRelicArt`, then preload. A row in `ASSET_SOURCES.md`. Look at the store and the setup sheet at phone and desktop sizes. |
| **I** | Element card backs (owner call first) | 4 | [`scripts/card-pipeline/element-backs.zimage.manifest.json`](../../scripts/card-pipeline/element-backs.zimage.manifest.json) | Pick by the rune's legibility on top (composite a check sheet with the rune and ink), then downscale. Change `paintElement`, run `colourClarity.test.ts` and `ElementCardBack.test.ts`, and look at a suited board at deep combo and on a phone. Most visible of all if the owner says yes. |
| **B** | Realm doors | 5 | [`scripts/card-pipeline/realm-doors.zimage.manifest.json`](../../scripts/card-pipeline/realm-doors.zimage.manifest.json) | Pick, `segment_realm.py` base and glow, WebP. The `RealmTravel` arch layout plus a drift of the realm's material (rule 3), with a test per door (present, more with depth, halved on lean, none when still). Preload in the scene step. |
| **C** | Wire existing art, no GPU | C1 relic thumbnails in Collection; C2 39 achievement medallions (re-export the `_ACHIEVED` and `_UNACHIEVED` JPGs to 128 px WebP); C3 painted card backs on the loading screen | none | Owner confirmation for C1 and C2 (ink-and-paper). |
| **D** | Floor residents | 6 | [`scripts/card-pipeline/residents.zimage.manifest.json`](../../scripts/card-pipeline/residents.zimage.manifest.json) | `relic-art-export.py --size 128`, a `residentArt.ts` glob, the `FloorResident` image, preload. |
| **E** | Boss emblems | 3 | [`scripts/card-pipeline/boss-emblems.zimage.manifest.json`](../../scripts/card-pipeline/boss-emblems.zimage.manifest.json) | `--size 128`, then `DescentMap` and the boss-door heading, preload. |
| **F** | Pool relics not yet on a shelf | 22 | [`scripts/card-pipeline/relics-pool.zimage.manifest.json`](../../scripts/card-pipeline/relics-pool.zimage.manifest.json) | `relic-art-export.py --manifest …relics-pool… --picks …relics-pool.zimage.picks.json`. Drop-in. Update the relic row in `ASSET_SOURCES.md` (the count of 30). Invisible until each family readies its relics, so this runs last. |
| **G** | Sampled cues | 13 ACE jobs: store-open, boss-intro, fever-arrival, warden-redeal, keeper-swap, cartographer-turn, spiral-seal, sleeper-wake, mask-drop, wanderer-step, dread-climb, relic-fire, study-closing-tick | [`scripts/audio-pipeline/jobs.authored-cues-2026-12-16.json`](../../scripts/audio-pipeline/jobs.authored-cues-2026-12-16.json) (targets and the code each replaces are in its `targets`) | Evict the Ollama model, render at `--variants 3`, pick by measurement, record the picks in the file. Then manifest, sample ahead of synth, `gameSfx.test.ts`, and a listen-free level check against the match samples. |
| **G2** | Item verbs from CC0 packs | 10 | Sourcing list: Kenney "RPG Audio", "Impact Sounds", "Interface Sounds" (CC0, the packs already credited). For example still bell: `impactBell_*`; miser's purse: `handleCoins*`; storm glass: `glass_*`; crucible and ignite: Sci-Fi `forceField_*` or a lentikula fire impact; carve: `metalClick` or `knifeSlice`; hold and hold release: `cloth*` / `bookClose`. | Peak -5 dBFS, q5, natural envelope, credit rows. The batch agent downloads the packs (the owner approves each download). |
| **H** | Ink-and-paper and chrome SVGs | about 60 glyphs: mutators 13, Codex topics 12, element runes 4, realm sigils 5, Depth milestone marks, vows 2, evolutions 6 redrawn, meteor, dock redraw if the owner says so | none (hand-authored components) | `local-llm` can draft path data; review every glyph at 24 px. |

**Counts:**
- image manifests: 47 entries (A 7, B 5, D 6, E 3, F 22, I 4), at 2-3 takes each, about 120 renders, roughly 15
  minutes of Z-Image on the 3090;
- audio: 13 ACE jobs (39 takes at 3 variants), plus 10 CC0 picks;
- wire-only: 30 relic thumbnails, 39 achievement medallions, 1 loading deck.

## Checks for every batch

- `yarn audit:renderer-assets` after installing: a new file must not land in "only talked about".
- `PLAYWRIGHT_PORT=<private> gpuq yarn test:e2e -- e2e/asset-streaming.spec.ts`: nothing is requested after
  the board appears.
- `yarn test:e2e:playtest`, then look at the store, setup sheet, floor-clear doors and loading screens.
- A row per new file in `src/renderer/assets/ASSET_SOURCES.md` (AI-generated, local Z-Image-Turbo,
  manifest and picks, disclosed with the rest under SR-B6).
- `yarn ship:check` before merging.
