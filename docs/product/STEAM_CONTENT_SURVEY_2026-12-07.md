# Steam content survey: draft answers (SR-B6, 2026-12-07)

What to enter in Steamworks under the app's **Content Survey**, most of all the generative-AI disclosure. Nothing
here has been submitted. The owner signs off the wording and enters it. Facts were read from `main` at `74c2411c`
(2026-12-07). This doc **supersedes the "AI content disclosure" draft in
[`docs/steam/steam-store-page.md`](../steam/steam-store-page.md)** (2026-11-28). That draft credits the music and
"the sound effects" to ACE-Step, although most sound effects are CC0 recordings. It makes the translations
conditional, although they ship in Settings. It also leaves out the OpenAI and Cursor image tools and the AI-written
in-game text.

## Before signing: open items for the owner

1. **The audio's reference recordings (blocker for a paid release).** The 11 gameplay cues, the 11 UI cues, the run
   loop and the menu loop were rendered by ACE-Step with `reference_audio` taken from a rip of *Ballance* (Atari /
   Cyparade, 2004) in `src/renderer/assets/audio/dont_modify/`. The rip itself does not ship (`gameplayMusic.ts`,
   `sampledSfx.ts` and `uiSfx.ts` glob only `music/`, `sfx/` and `ui/` OGGs). But
   [`scripts/audio-pipeline/RIGHTS.md`](../../scripts/audio-pipeline/RIGHTS.md) says a commercial release needs
   either clearance or a re-render with text-only or licensed references. The AI disclosure does not have to
   mention this. Still, Valve holds the developer responsible for the rights to AI output, so settle it before
   signing. The five realm music loops are clean: `assets/audio/realm-ambience.jobs.json` holds five `text2music`
   jobs with no `reference_audio`.
2. **The in-game credit is wrong for the card faces.** The About screen (`src/renderer/copy/aboutCopy.ts`, "Card
   and scene paintings: Painted with Z-Image-Turbo") and `THIRD_PARTY_NOTICES.md` ("The card and scene paintings
   were made offline with Z-Image-Turbo") credit only Z-Image. The 80 shipped card faces are the **SDXL** set
   (`face-panel-01.webp` last changed 2026-06-28; commit `ac80c37ee` restored the SDXL fronts after the Z-Image
   regeneration in `b1c4f7a1f`). Several rooms come from OpenAI/Cursor image tools (see the table). The credit is
   not a Steam requirement, but it should agree with the disclosure. That is a code change, so it is not made here.
3. **Underlying models not recorded.** Some files only record a front end, not the model behind it: the two
   original paintings ("Cursor image tool", commit `b8d628565`, "Made-with: Cursor"), the ten element rooms
   ("Built-in image_gen", paths under `.codex/generated_images`, i.e. the Codex CLI's image tool) and the
   Choose Your Path layer (`image_gen.mjs`, OpenAI image API). The disclosure below therefore says "other image
   tools" and claims nothing about their training data.

## What Valve asks (read 2026-12-07)

Sources: the [Content Survey page](https://partner.steamgames.com/doc/gettingstarted/contentsurvey) on the Partner
site, plus press coverage of the January 2024 AI rules and the 17-18 January 2026 change to the AI form
([PC Gamer](https://www.pcgamer.com/software/ai/steam-updates-ai-disclosure-form-to-specify-that-its-focused-on-ai-generated-content-that-is-consumed-by-players-not-efficiency-tools-used-behind-the-scenes/),
[GamingOnLinux](https://www.gamingonlinux.com/2026/01/valve-tweak-steam-ai-disclosure-form-for-developers-to-clarify-its-for-content-consumed-by-players)).
The public page does not reproduce the form's questions. **The headings below are the topics the page and press
describe, not the form's wording.** Match each answer to the live form when entering it.

The survey has three sections:

1. **General content.** "A range of topics that may be present in your game". Completing it generates ratings for
   several regional rating boards, shown on the store page after release. Official ratings the game already holds
   go under the app's Ratings section. Memory Dungeon holds none.
2. **Mature content.** Disclose the mature content a player may meet, e.g. violence and sex. This sets how the game
   shows to each customer under their content preferences. "You must disclose all the adult content you've
   uploaded in your builds", even content that is not reachable.
3. **Generative AI content.**
   - Scope (form text quoted by GamingOnLinux, January 2026): "Efficiency gains through the use of these tools is
     not the focus of this section. Instead, it is concerned with the use of AI in creating content that ships with
     your game, and is consumed by players. This includes content such as artwork, sound, narrative, localization,
     etc." Press also lists marketing material, the store page and Steam Community assets as in scope.
   - **Pre-generated:** content made with AI tools during development that ships with the game. Valve reviews it
     like any other content.
   - **Live-generated:** content made by AI while the game runs. The form also asks what guardrails stop it
     producing illegal content. Players can report such content from the overlay. Live-generated adult-only
     sexual content is not allowed.
   - A short developer-written statement of how AI is used appears on the store page (under About This Game).
     It can be updated later. Changing approved survey answers may need Steam Support.
   - The developer stays responsible for the legality and copyright of AI output.

## Section 1: general content (proposed answers)

| Topic | Answer | Evidence |
|---|---|---|
| Violence | **Fantasy, abstract, none against people.** No combat. "Bosses" (the Colossus, the Keeper of Halls, the Cartographer, the Warden) are card layouts or rules broken by matching cards. Bombs, meteors and reactions remove cards. A losing run reads "The monsters of floor N brought you down." No characters are hurt on screen. | Codex (`src/shared/mechanics-encyclopedia.ts`), `src/locales/en.json` |
| Blood and gore | **None.** "Blood" appears only as a relic name, *Blood Price*, shown as an object icon (a compass with a red line). "Oxblood" is a colour in one boss-room prompt. | `relics.zimage.manifest.json`, `boss-rooms.zimage.manifest.json` |
| Fear / horror | **Mild dark-fantasy mood.** Dungeons, a stag skull on a card face, a "gossiping skull" item, one mode poster with a horned shadow figure with red eyes. No jump scares, no horror. | `face-panels.zimage.manifest.json`, `ui-backgrounds.zimage.manifest.json` |
| Sexual content, nudity | **None.** | prompt manifests, art folders |
| Language / profanity | **None** in the game's text. | `en.json` |
| Drugs, alcohol, tobacco | **None.** | `en.json` |
| Gambling | **No real or simulated gambling.** The "Gambit" (a risky third flip) and the *Gambler's Purse* relic are game rules. Gold is earned in play and spent at the camp store. Nothing is bought with money. No loot boxes. | Codex `Gold, the stop and relics` |
| In-game purchases | **None.** The price is the only purchase. | no microtransaction code in `src/` (a search for `microtxn` / in-app purchase finds none; "purchase" in `src/shared` is the gold store) |
| User interaction / user-generated content | **Limited.** The optional global record (one name and score on the main menu) shows a name a player typed to every player. Names are filtered on the client and the server by a multilingual name filter. Submissions are rate-limited, and an admin can clear the record. No chat, no messaging, no other shared content. | `leaderboard/README.md`, `leaderboard/worker.mjs`, `src/renderer/records/playerNames.mjs` |
| Shares location / personal data | **No location.** The record stores the typed name, score and a one-way hash of the sender's address. Crash reports stay on the player's machine unless they attach one. | `leaderboard/README.md`, `src/renderer/copy/*` ("Reports stay on this machine") |
| Flashing lights | **Yes:** storms and big combo moments flash. The game warns at first start and offers Reduce Motion. Mention it in any photosensitivity note the form offers. | `src/renderer/copy/flashingLightsCopy.ts` |

Expected outcome: the lowest ratings band on most boards (fantasy themes, no blood). Do not enter a rating the game
does not hold.

## Section 2: mature content (proposed answers)

Tick **none** of the mature categories: no frequent violence or gore, no general mature content, no nudity or
sexual content, no adult-only sexual content. The builds contain nothing unreachable that would change this. The
removed modes and their art (`docs/REMOVED_MODES.md`) are not mature either. If the form has a free-text
description, use:

> A dark-fantasy memory card game. Dungeons, skulls and shadowy figures appear in the art, but there is no
> combat, no blood, no nudity and no sexual content. Storms and big combo moments flash on screen; the game
> warns about this at first start and offers Reduce Motion.

## Section 3: generative AI content

### Pre-generated: **Yes**

Everything AI-made was generated during development, then selected, cut, levelled or edited by the developer. The
evidence table is below.

### Live-generated: **No**

No AI model runs while the game is played. Verified 2026-12-07:
- No model client, SDK or endpoint in shipped code. A search of `src/`, `leaderboard/` and `packages/` for Ollama,
  OpenAI, Anthropic, Hugging Face, ONNX, WebLLM, transformers.js, TensorFlow and `/v1/chat` finds only the About
  screen's credit line (`aboutCopy.ts`).
- The game's network calls are its own record service (`GLOBAL_RECORD_API_URL`), its fonts and assets, and the
  dev-server-only `/__api/*` routes (`scripts/vite-dev-blueprint-api.mjs`, absent from builds).
- The **daily music is not AI.** `src/shared/daily-music-composer.ts` writes each realm's piece note by note
  from a seed (the player's install key and the date): chords, bass, a motif, played by the game's own synth
  instruments (`dailyMusicRender.ts`). It is ordinary procedural code.
- The translation tool (`yarn i18n:fill`, `scripts/i18n-fill.ts`, a local Qwen model through Ollama) runs on the
  developer's PC at build time. Its output is a JSON catalog that ships. The tool itself does not ship.

Because nothing is live-generated, the guardrail questions do not apply.

### Store-page statement (paste-ready)

> Memory Dungeon uses AI-generated content made during development and then chosen and edited by the developer:
> the card illustrations, the painted rooms and backgrounds, the relic art, the app icon and the achievement icons
> (Stable Diffusion XL, Z-Image-Turbo and other image tools); the music and the interface and card sounds
> (ACE-Step 1.5); and the six non-English translations (drafted by AI models, not yet reviewed by native speakers).
> Much of the game's text and code was written with AI assistance. The remaining sound effects are CC0 recordings
> by human sound designers. Nothing is generated by AI while you play: the daily music is composed by the game's
> own code, not by an AI model.

Notes on the wording (not for the form):
- **Translations.** Keep the clause even if the store lists only English: the six catalogs ship and can be picked
  in Settings (`SHIPPING_LOCALES` in `src/shared/i18n.ts`), and Settings already says "Translations are
  machine-made and may read oddly" (`componentProse.ts`). After a native review, change "not yet reviewed" to
  "reviewed by native speakers".
- **Text and code.** Valve's January 2026 wording puts development aids such as coding helpers outside the
  section's focus, so the code clause is voluntary. It matches the About screen and the owner's practice of
  stating heavy AI assistance. The player-facing text (Codex, item and rule text) is in scope as "narrative": most
  of `mechanics-encyclopedia.ts`'s history is AI-co-authored (151 of its 190 commits carry a
  `Co-Authored-By: Claude` trailer).
- **Music.** If the audio is re-rendered for the rights issue above, the statement does not change unless a
  non-AI source replaces it.
- **Guardrails, if asked anyway (internal):** the prompts describe objects and places only. They name no real
  person, no artist and no "in the style of" (the seven Z-Image manifests and the element manifest were searched),
  and they are positive-only. ACE-Step's authors state their model was trained on licensed and royalty-free data
  (their claim, not checked here). No training-data claim is made for SDXL, Z-Image-Turbo or the OpenAI / Cursor
  image tools.
- **Store art.** The capsules and library art are drawn by a script from the game's hand-authored crest
  (`brand-crest.svg`) and blurred screenshots (`docs/steam/steam-store-page.md`, "How the images are made"), so
  they contain the AI art above. The screenshots show it too. The statement covers both.

## Evidence: everything AI-made that ships

"Ships" means it is in the Electron build (`dist/`; `package.json` `build.files` excludes `dist/trailers`,
`dist/artwork` and `dist/wip-assets`) or uploaded to Steamworks.

| What | Where | Tool / model | Evidence |
|---|---|---|---|
| 80 card face illustrations | `src/renderer/assets/cards/illustrations/face-panel-01..80.webp` | Stable Diffusion XL base 1.0, local | `scripts/card-pipeline/batch_local_face_panels.py` (wrapper to cross-repo-libs `ai-image`), `generated-face-panels-last-run.json` (2026-04-20, 80 files), `ASSET_SOURCES.md` row, commit `ac80c37ee` |
| Five realm rooms + their glow layers, sprites and phone/2x cuts | `ui/backgrounds/bg-gameplay-realm-{frost,ember,tide,storm,grove}-v1*` | Z-Image-Turbo (Tongyi-MAI, Apache-2.0), local | `realm-rooms.zimage.manifest.json` / `.picks.json`, commit `643d494d9` |
| Three boss rooms (+ layers) | `bg-gameplay-realm-{keeper,cartographer,warden}-v1*` | Z-Image-Turbo | `boss-rooms.zimage.manifest.json` / `.picks.json`, commit `7bdb496d9` |
| Store-stop vault, void, scene moods | `bg-gameplay-shop-v1`, `bg-gameplay-void-v1` (+ snow masks derived by script) | Z-Image-Turbo | `scene-moods.zimage.manifest.json`, commit `d2baed044` |
| Mode posters, app icon | `bg-mode-*-v1`, `mode-dungeon-showcase`, `build/icon.png` | Z-Image-Turbo | `ui-backgrounds.zimage.manifest.json` / `.picks.json`, commit `b1c4f7a1f` |
| 21 relic objects | `src/renderer/assets/ui/relics/relic-*.webp` | Z-Image-Turbo | `relics.zimage.manifest.json` / `.picks.json`, `relic-art-export.py` |
| 49 achievement icons (Steamworks upload; 31 on 2026-10-24, 8 on 2026-12-12, 10 on 2026-12-16) | `project-media/steam/achievements/*_ACHIEVED.jpg` / `*_UNACHIEVED.jpg` | Z-Image-Turbo | `steam-achievements.zimage.manifest.json`, `steam-achievement-icons.py`, SR-B1 row |
| Main-menu cathedral and dungeon ring paintings, and every layer cut from them (v2 base/glow/light passes, flame sprites, mode-classic v2) | `bg-main-menu-cathedral-v1/-v2-*`, `bg-gameplay-dungeon-ring-v1/-v2-*`, `ui/sprites/` | "Cursor image tool" (model not recorded), then cut by the repo's scripts and relit in Blender | `ASSET_SOURCES.md` rows, commit `b8d628565` ("Made-with: Cursor"), `scripts/scene-pipeline/README.md`, commit `87a09b095` |
| Ten element-reaction rooms (+ mobile cuts) | `bg-gameplay-element-{steam,blaze,...}-v1*` | Codex CLI "Built-in image_gen" (OpenAI image model), edits of the dungeon ring | `scripts/scene-pipeline/element-art-manifest.json` (`"generator": "Built-in image_gen"`), commit `acf180107` |
| Choose Your Path ambient layer | `bg-choose-path-stage-ambient-v2` | OpenAI image API via `image_gen.mjs` | `ASSET_SOURCES.md` row |
| Older posters still in the folder | `bg-mode-classic-v1`, `-daily-v1`, `-endless-v1`, `-placeholder-v1`, `bg-gameplay-dungeon-ring-v1` | "AI-generated" (tool not recorded) | `ASSET_SOURCES.md` rows |
| Five realm music loops | `src/renderer/assets/audio/music/realm/*-ambience.ogg` | ACE-Step 1.5 (MIT), local, text-only | `assets/audio/realm-ambience.jobs.json` (5 × `text2music`, no reference), `music/README.md` |
| Run loop, menu loop | `src/renderer/assets/audio/music/run-loop.ogg`, `menu-loop.ogg` | ACE-Step 1.5, reference-guided (Ballance rip) | `docs/AUDIO_ASSET_INVENTORY.md` (current renders), `jobs.run-bed-ambience.json`, commits `ac80c37ee`, `15c3cfaab`, `831fbbdae` |
| Fallback run bed | `assets/audio/portfolio-feedback-pack/demo-ambience-loop.ogg` | ACE-Step 1.5 XL turbo | `portfolio-feedback-pack/README.md`; bundled by the glob in `gameplayMusic.ts` |
| 11 gameplay cues | `audio/sfx/{flip,floor-clear,gambit-commit,match-tier-low,match-tier-mid,match-tier-high,mismatch,peek-power,power-arm,shuffle-full,shuffle-quick}.ogg` | ACE-Step 1.5 XL turbo, reference-guided (Ballance rip) | `AUDIO_ASSET_INVENTORY.md`, `jobs.memory-dungeon-app-audio.json`, `generated-ace-step-app-last-run.json` |
| 11 UI cues | `audio/ui/*.ogg` | ACE-Step 1.5 XL turbo, reference-guided | same |
| Translations: zh-Hans, ru, es, pt-BR, de, fr | `src/locales/*.json` | First drafts by Claude agents (2026-11-16); later keys by `yarn i18n:fill` with the local Qwen3.8 27B (Ollama) | `docs/LOCALIZATION_PLAN.md`, `scripts/i18n-fill.ts` (`I18N_LLM_MODEL` default `qwen3.8:27b-mtp-q4_K_M`) |
| Store page translations (if used) | `docs/steam/steam-store-i18n/*.txt` | Qwen3.8 27B, local, then a Claude review pass | `docs/steam/steam-store-i18n/README.md` |
| English player-facing text | `src/shared/mechanics-encyclopedia.ts`, `src/renderer/copy/` | Written with AI assistance (Claude) | commit trailers (151/190 on the encyclopedia) |
| Code | whole repo | Written with heavy AI assistance (Claude, Codex, Cursor) | `aboutCopy.ts` credit; 1,478 of 3,186 commits carry a Claude or Cursor trailer |

**Not AI** (for contrast, all checked): 15 realm/element sounds (lentikula, qubodup, AntumDeluge, SketchMan3; CC0)
and 13 item/drop sounds (Kenney; CC0), all listed in `src/renderer/assets/ASSET_SOURCES.md` and
`THIRD_PARTY_NOTICES.md`. Also: the daily music (procedural code); the crest, emblem, divider and card-back/front
SVGs (hand-authored); the procedural Pillow plates (`bg-gameplay-arcane-workshop-v1`, `bg-board-arcane-table-v1`,
`bg-choose-path-stage-v1`); card normal/roughness maps (script); the ambient atlas and fog (`bake_ambient.py`); the
gold coin (Blender); the fonts (OFL). **No voice** is in the game. The `.ai/repo-model.json` index generates no
content.

## Store copy and SR-E4 (no cognitive-benefit claims)

The store text (`docs/steam/steam-store-page.md` short description and About, word for word in
`docs/steam/steam-store-i18n/source-en.txt`) was run through the same patterns as `health-claims-audit.test.ts`
(`scripts/health-claims.ts`, `findHealthClaims`) on 2026-12-07. `source-en.txt`: no findings. The only hit in
`steam-store-page.md` is the line that states the rule itself. Neither the disclosure above nor the survey
answers claim a benefit. Keep "Test your mind"-style wording, and never use "train" or "improve" with memory.
The translated store files were not scanned (the patterns are English); a native reader should check them for the
same thing.

## Unverified

- The form's exact questions and the current character limit of the store statement. The page does not show them.
  Check in Steamworks. The statement above is 694 characters.
- Which model Cursor's and Codex's image tools used at the time (see open item 3).
- `menu-loop`: `docs/AUDIO_ASSET_INVENTORY.md` and the 2026-09-07 commits say it is an earlier ACE-Step render.
  `src/renderer/assets/audio/music/README.md` still calls it a procedural placeholder. It is disclosed as
  ACE-Step, the safe reading. Git history (`831fbbdae`, "Audio: ACE pipeline") supports that.
- ACE-Step's training-data claim is its authors' statement, not checked here.
- Whether every older poster in `ui/backgrounds/` is reachable in a build. The disclosure covers them either way.
