# Steam store page: Memory Dungeon (no app id yet)

What goes into Steamworks → Edit Store Page. A draft for the owner's review (2026-11-28); nothing here has been
entered in Steamworks or submitted. Facts were read from branch `relics-decide` at `5b34f934` (28 Nov 2026):
the Codex (`src/shared/mechanics-encyclopedia.ts`), the rules modules it is built from, the run-mode catalog
and the 2026-11-27 product docs (`docs/product/`). The README, `MEMORY_DUNGEON_PROJECT_REPORT.md` and
`STEAM_READINESS.md` are older than the mode collapse and the forty-floor Descent; they were not used for
counts. The launch side (price, dates, competitors, desktop build) is in `steam-launch-plan.md`.

How the images are made:
1. `project-media/steam-art/steam-art.json` is the config for the shared art script
   (`D:\agent-work\steam-kit\steam-art-kit.py`, generalised from VoiceDrift's `steam-art.py`):
   `py D:\agent-work\steam-kit\steam-art-kit.py project-media\steam-art\steam-art.json <out dir>`.
2. The icon is the shard crest from the main menu (`src/renderer/assets/ui/brand-crest.svg`), rasterised
   without its square glow plate to `project-media/steam-art/crest-icon.png` by
   `D:\agent-work\memory-dungeon\2026-11-28-steam\crest.py`. The wordmark is "MEMORY DUNGEON" in capitals, as
   on the title screen, in Palatino Linotype Bold (`palab.ttf`; the game's own display font stack falls back
   to Palatino Linotype). Colours come from the game: gold `#F5D39A`/`#E1AD66` (the crest's frame and
   `--margin-gold`), the violet of the shard (`#9C69F2`), the near-black `#05050A` of the menu.
3. Hero style: `particles`, gold and violet diamond motes, the shards of "Seeker of Shards".
4. The art set (store and library capsules, hero, logo, icons) was copied into `project-media/steam-art/`; the
   full output with `steam-review.html` and the 1920x1080 screenshots is in
   `D:\agent-work\memory-dungeon\2026-11-28-steam\art`.

Steam's upload dialog asks, per capsule, for a legible logo filling at least a third of the image and no text
besides the logo; the library hero has no text or logo at all. The kit follows that: the lockup is big, the
gameplay behind it is out of focus, the hero is abstract.

Steam's text rules: no links in the description, no time-based text ("Now available", "new update"), no review
scores or awards in images, screenshots must show the game itself. Also this repo's own rule (SR-E4 in
`STEAM_RELEASE_PLAN_2026-11-27.md`): no cognitive-benefit claims. "Test your mind" is fine; "train your memory"
or "improve your memory" is not.

## Product name
Memory Dungeon

Name check, 2026-11-28: Steam search for "memory dungeon" returns one app, *Dungeon Nightmares II : The Memory*
(382090), a horror game; nothing is called Memory Dungeon. A subtitle would add little to search: the name
already holds "memory" and "dungeon", the two words a player looking for this genre types, and none of the
five memory roguelikes on Steam uses one (see `steam-launch-plan.md`). The game's own subtitle, "Seeker of
Shards" (`project.meta.json`, the title screen), can stay in the logo and the trailer without being in the Steam
name. If the owner wants the genre in the name, "Memory Dungeon: A Memory Roguelite" is the form; it is the
owner's call (Owner decisions).

## Short description (plain text; VoiceDrift's doc says "a few hundred characters at most", the commonly cited cap is 300; this one is 285)
The memory roguelite where matches set off chain reactions. Match one element twice, then another, and the reaction bursts the nearest pairs of both. Buy relics at the camp and descend forty floors to the Warden, then on into Endless. Plays offline, with mouse, keyboard or controller.

(Leader pattern, checked on the live store 2026-11-28: Balatro opens "The poker roguelike."; Replicat "A
roguelike memory deckbuilder where you bend the rules of card matching..."; Pairs & Perils "...is a memory-game
roguelike and dungeon crawler." One plain sentence of what it is, then the proof (the reaction rule, the camp,
forty floors to the Warden), then what the competitors' pages do not say: chain reactions, offline, and a
controller on every screen. Replicat and Pairs & Perils list full controller support; Memoria Arcana and Lost
Mastery list none.)

**Proposed, not adopted (2026-12-14, gap 8 of the 2026-12-13 competitor refresh: a capsule line for a weaker
memory).** The short description has 15 characters to spare, too few to add a line, so a weak-memory line has to
displace something. Candidate, 295 characters (counted by script):

> The memory roguelite where matches set off chain reactions: match one element twice, then another, and the reaction bursts the nearest pairs of both. Descend forty floors to the Warden. No turn clock, and help if memory is not your strong suit. Plays offline, with mouse, keyboard or controller.

It drops "Buy relics at the camp" and "then on into Endless", and keeps the offline and controller lines the
competitor comparison above argues for. It names helps and promises nothing about memory (SR-E4). Owner's call;
if adopted, `source-en.txt` and all six translations need the new short description (each under 300 characters).

## About this game (Steam's description editor; `[h2]` and `[list]` are its BBCode)

```
[h2]Remember it. Match it. Set the board off.[/h2]
Memory Dungeon is a memory game that turns into a roguelite. Study the cards, watch them turn face down, find the pairs. Then find them in the right order: every card is an element, and two elements matched one after the other react and burst pairs off the board for you. Keep the chain going and every pair pays more.

[h2]A chain worth protecting[/h2]
[list]
[*]Every card is Fire, Water, Frost or Grove. Match the same element twice and the next match of a different one makes them react.
[*]A reaction bursts the nearest pairs of both elements, more the longer your streak. Steam shows hidden faces, Blaze burns away vines, Thaw frees frozen cards, Freeze-over holds the floor still.
[*]Matches in a row climb the chain: Clean, Sharp, then Fever. Each step doubles what every pair is worth.
[*]Your combo carries from floor to floor. Only a miss puts it out, and misses come from a small bank.
[/list]

[h2]Build a different run every time[/h2]
[list]
[*]Every third floor the camp opens: three relics drawn for this run, plus misses, a peek and a bomb for your gold.
[*]Relics change what the board shows you: cards beside a match light up, a miss costs nothing, a spent miss comes back. Carry four at most.
[*]Tools in the dock: shuffle, peek, pin, bomb and more, each with its own charges.
[/list]

[h2]Four acts, one Warden[/h2]
[list]
[*]Descend through the Gate, the Living Dungeon, the Deep and the Abyss, forty floors in all.
[*]Boss floors raise the Colossus, a card two wide and two tall that you crack with matches of its element.
[*]Face the Keeper of Halls and the Cartographer, then the Warden, where every turn past par costs a miss.
[*]Fell the Warden and take the win, or go on into Endless. Each fall opens the next of twenty Depths, each adding one named rule to the run.
[/list]

[h2]Realms and their weather[/h2]
[list]
[*]Five realms, Frost, Ember, Tide, Storm and Grove, each with weather that works on the cards while you play.
[*]Wanderers that walk, Sleepers, masks, layered floors and spirals arrive as you go deeper.
[*]Deep in the Descent the dungeon tells you what it has learned about how you play, and uses it.
[/list]

[h2]Made for a desk, a sofa or a table[/h2]
[list]
[*]Mouse, keyboard or controller on every screen, with rebindable keys.
[*]Pass and Play: two to four people take turns on one device.
[*]No clock on your turns: take as long as you like. Calm pacing gives a longer look at the board and slower turns.
[*]Optional seen marks tick each card you have turned or been shown this floor.
[*]Reduce Motion, interface scaling, and colour-blind safe marks backed by shapes.
[*]49 achievements. No account needed; it plays offline.
[/list]

[h2]If your memory isn't your strong suit[/h2]
You will forget cards; everyone does. There is no clock on a turn, and help is there if you want it. Pair distance hints, on from the start, show how many steps away the nearest partner of a turned card lies. Turn on seen marks (Settings, Gameplay, Assist) and every card you have turned this floor is ticked; that run is labelled Assisted and stays off the global record. Calm pacing in the run setup gives a longer look at the board, Pin marks a card to come back to, and the Tutorial Hall is practice that never touches your run. The runs stay hard: misses come from a small bank, and an empty bank ends the run.
```

Where each line comes from (all in `src/shared/` unless noted):

| Claim | Source |
|---|---|
| Four elements, the streak, reactions bursting the nearest pairs of both, Steam/Blaze/Thaw/Freeze-over | Codex `element_resonance`, `element_groups`, `Alchemy` |
| Every floor of a run is a realm floor, where what pops is the reaction | Codex `Chain, chunk and Fever` (first sentence) |
| Clean/Sharp/Fever, x1/x2/x4/x8, combo carries floor to floor until a miss | Codex `Chain, chunk and Fever` |
| Camp every third floor, three relics drawn for the run, misses/peek/bomb, four relic slots | Codex `Gold, the stop and relics`; `run-relic-rules.ts` `RELIC_SLOTS = 4` |
| Relic effects named (lit cards, free miss, miss back) | Tallow Candle, Tide Heart, Moss Heart in the same topic |
| Four acts, forty floors | `floor-mutator-schedule.ts` `DESCENT_ACTS`; `descent-length-rules.ts` (rules 93: forty floors; `GAME_RULES_VERSION` is 110) |
| Colossus, Keeper of Halls, Cartographer, Warden turn-past-par rule | Codex `The Colossus`, `The Keeper of Halls`, `The Cartographer`, `The Warden` |
| Win or go on into Endless after the Warden; each fall opens the next Depth, twenty, one rule each, chosen at run setup | Codex `The Warden`, `The Depths`; `depth-rules.ts` `DEPTH_RUNGS` (20 rungs) |
| Five realms and weather | `realm-rules.ts` (frost, ember, tide, storm, grove); Codex `Realms and their weather` |
| Wanderers, Sleepers, masks, Layers, the Spiral; "It learned you" | Codex topics of those names |
| Controller on every screen, rebinding | `e2e/controller-navigation.spec.ts`, `src/renderer/components/KeyBindingsEditor.tsx` |
| Pass and Play, 2-4 players | `run-mode-catalog.ts`, `pass-and-play-rules.ts` (`PASS_AND_PLAY_FLOORS = 3`) |
| No clock on turns; Calm pacing, a longer look and slower turns | `scoring-rules.ts` (a calm run: study window x1.55, `resolveDelayMultiplier` above 1); no turn timer in the rules |
| Optional seen marks | `SeenCardMark.tsx`, `seenCards.ts` (a Settings assist, off by default; the run is labelled Assisted) |
| Reduce Motion, interface scaling, shape-backed colour-blind marks | title screen notice; `uiScale` in `save-data.ts`; `colourClarity.test.ts` (COMPETITOR_REFRESH_2026-12-10.md §4) |
| 49 achievements | `steam-achievement-api-names.ts` (49 API names, one per `ACHIEVEMENT_IDS` entry; eight added 2026-12-12, `docs/product/ACHIEVEMENTS_VARIETY_2026-12-12.md`; ten 2026-12-16, `docs/product/ACHIEVEMENTS_MASTERY_2026-12-16.md`) |
| Offline, no account | `docs/product/COMPLETE_PRODUCT_DEFINITION_OF_DONE.md`; the global record on the menu is optional |
| For a weaker memory (2026-12-13, after a Replicat review from a player who found that game was not for them): pair distance hints on by default, the steps to the nearest partner | `save-data.ts` `pairProximityHintsEnabled: true`; `pairProximityUi.ts` |
| Seen marks in Settings, Gameplay, Assist; the run labelled Assisted and off the global record | `SettingsScreen.tsx` (Assist Layers); `runAssist.ts`; `SETTINGS_HINTS.seenCardMarksEnabled` |
| Calm pacing in the run setup, a longer look | `CLASSIC_SETUP_COPY.calmLabel`; `scoring-rules.ts` (study x1.55 on a calm run) |
| Pin marks a card; the Tutorial Hall is practice that never touches the run | Codex `Pin tiles` (`src/mechanics/pin/mechanic.ts`); `TUTORIAL_HALL_COPY.practiceNote` |
| The runs stay hard: a small miss bank, an empty bank ends the run | Codex miss bank; `miss-bank.ts`; `RunEndReason` `miss_budget` |

Deliberately left out: Steam Cloud (rows not entered, never round-tripped; the running game no longer overwrites a save Steam replaced, `steam-cloud.md`), Steam leaderboards (built, SR-B5,
but no board has been seen working in a real Steam build), today's descent and its daily board (built 2026-12-11,
`docs/product/DAILY_SEED_2026-12-11.md`; its per-day boards are created by the client on the first upload, which only a
real Steam build can show works, so no claim until one has), Steam Deck Verified (no hardware check, SR-C4), a demo (no demo app yet), the daily composed music
(true, see below, but hard to say in one line without sounding like generative AI), languages other than
English (machine drafts, no native review), and any mode count beyond the two that ship. The removed modes
(Daily, Puzzle, Gauntlet, Meditation; `docs/REMOVED_MODES.md`) must not appear anywhere on the page.

## System requirements

**Minimum**
- OS: Windows 10 64-bit
- Processor: dual-core 2 GHz
- Memory: 4 GB RAM
- Graphics: a GPU with WebGL 2 (DirectX 11 class), 1 GB
- Storage: 600 MB available space
- Additional notes: 1280x800 or larger. Plays offline.

**Recommended**
- OS: Windows 11 64-bit
- Processor: quad-core
- Memory: 8 GB RAM
- Graphics: a dedicated GPU from the last six years
- Storage: 600 MB available space

(Not measured. Electron 42 supports Windows 10 and later; the renderer bundle is 26 MB (`dist/`), an Electron
app unpacks to roughly 300-400 MB, and `public/wip-assets` plus the 7 MB reel still ship inside every build
(SR-A8), so 600 MB leaves room. The board is WebGL with graphics tiers (`getSceneEffectTier`). Nobody has timed
a packaged build on a low-end PC or a Deck: SR-D2 in the release plan. Replace these with measured numbers
before the store review.)

## Basic info
- Type: Game.
- Genres: **Casual**, **Indie**, **Strategy**. All five memory roguelikes on Steam use Casual + Indie +
  Strategy (Pairs & Perils adds RPG). Memory Dungeon has no combat, so not RPG.
- Tags, most relevant first (Steamworks takes tags only from its own list; the cap, commonly 20, and the weight of the first few are not checked here):
  Roguelite, Card Game, Puzzle, Roguelike, Strategy, Casual, Singleplayer, Local Multiplayer, Dark Fantasy,
  Fantasy, Replay Value, Difficult, Atmospheric, Controller, Family Friendly, 2D, Indie, Turn-Based.
  Replicat (99%, the best-reviewed in the niche) leads with Roguelike, Deckbuilding, Roguelike Deckbuilder;
  Memory Dungeon has no deck, so leave out Deckbuilding and Roguelike Deckbuilder, which would bring players
  who expect one. "Puzzle" is the closest Steam tag to a memory game. "Local Multiplayer" is for Pass and Play
  (hot seat on one device; also tick the Shared/Split Screen category only if Steam's definition fits a
  turn-taking game, which it may not).
- Languages: **English** (interface and subtitles; no voice). The other six locales in `src/shared/i18n.ts`
  (`zh-Hans`, `ru`, `es`, `pt-BR`, `de`, `fr`) are machine drafts (`docs/LOCALIZATION_PLAN.md`); list them only
  after a native review (O6 in the release plan), because Valve checks every listed language.
- Controller support: Full (Xbox and generic pads through the browser gamepad API). There are no controller
  glyphs yet (SR-C2); fix that before ticking "Full controller support" in the Steam Deck survey.
- Developer / Publisher: the owner's name or studio as shown in Steamworks.
- Website: `https://boristhoris.itch.io/memory-dungeon` (the free browser beta; checked live 2026-12-18, still the
  October build until the 2026-12-18 refresh goes up). Steam allows a website link in the basic info, not in the
  description. The full game stays free there for now (owner, 2026-12-18: "free for now, I'll change it later");
  capping it at the demo's content is the alternative (`steam-launch-plan.md`).
- Price: **$7.99 in Early Access, $9.99 at 1.0** (owner, 2026-12-18), with a 10% launch-week discount ($7.19). See `steam-launch-plan.md`.
- Release type: **Early Access** (owner, 2026-12-18). Tick Early Access in the store page's basic info and fill the Early Access questions below.

## Early Access questions (Steamworks asks these when Early Access is ticked)

Drafted 2026-12-18 from what the game has (`docs/product/ENDGAME_HOOKS_2026-12-17.md` section 1, the Codex) and
what is open (`steam-launch-plan.md`, `COMPETITOR_REFRESH_2026-12-18.md` section 3). Valve shows these answers on the
store page, so they promise only what the repo already plans. Check the question wording in Steamworks; it is
quoted here as the earlier plans read it. No time-based words ("now", "new"), per Steam's text rules.

**Why Early Access?**
Memory Dungeon is a complete run from the first floor to the Warden and on into Endless, and it is balanced by
thousands of simulated runs. What simulations cannot tell us is how real players read a board: which relics feel
dead, which realms feel unfair, where a run stops being fun. Early Access lets players shape the balance, the
challenge list and the translations before 1.0.

**Approximately how long will this game be in Early Access?**
About six months.

**How is the full version planned to differ from the Early Access version?**
- Balance passes on relics, realms and the Depth ladder, from players' runs and reports.
- More authored challenges and weekly trials.
- A harder setting past Depth 20 for players who finish the ladder.
- Store and interface languages beyond English after a native-speaker review (French, German, Spanish,
  Brazilian Portuguese, Russian, Simplified Chinese).
- Steam Deck verification.

**What is the current state of the Early Access version?**
The whole Descent is playable: forty floors in four acts, three named bosses and the Warden, then Endless and
twenty Depths after the Warden. Five realms, six starting kits, a daily descent, a weekly trial, ten authored
challenges, Pass and Play for 2-4 players on one device, 49 achievements, and full mouse, keyboard and controller
support. English only.

**Will the game be priced differently during and after Early Access?**
Yes. $7.99 during Early Access, rising to $9.99 at 1.0. Buying in Early Access includes 1.0 at no extra cost.

**How are you planning on involving the Community in your development process?**
Through the Steam discussions and reviews, and the game's own report form (Settings > About > Report a
problem). Balance changes are listed in each update's
notes with the reason, and the most-asked-for fixes go first.

Before submitting, check each claim against the build being uploaded: the counts above (49 achievements: `STEAM_ACHIEVEMENT_API_NAME` in
`steam-achievement-api-names.ts` on 2026-12-18; ten challenges in `authored-challenges.ts`). Steam Cloud and the
leaderboards stay out of these answers until a real Steam build has shown them working (as in the About text).

## Steam accessibility features (checked 2026-12-15)

Steamworks → Edit Store Page → Basic Info → **Accessibility Feature Wizard**. Valve's list and wording are from
[Steamworks: Accessibility Features](https://partner.steamgames.com/doc/accessibility_features), read 2026-12-15; the
store's own filter names (ids 64-82) were read from the store search page's accessibility filter the same day. Two
names differ: the store's **"Playable without Timed Input"** (id 74; Momoawase and Fluid were checked to show it in
`appdetails`) is taken to be the Steamworks page's **"Playable without Quick Time Events"**, by elimination (the other
18 store names match the Steamworks page word for word) and a press report of a rename; the wizard's own wording was
not seen. The Steamworks page's **Captions** has no filter in the store list. Nothing here has been entered in Steamworks.

How each row was judged: **Yes** = the game meets Valve's one-line definition, with the file that shows it; a gap
against Valve's longer "how to support it" guidance is noted but does not turn a Yes into a Partial. **Partial** = some
of the definition is met and the rest is named. **No** = not met, or the game has nothing the feature is about. The
four the competitors declare (gap 1 of `docs/product/COMPETITOR_REFRESH_2026-12-15.md`) are marked ★.

### Tick these

| Steam feature | Tick | Evidence (source path) | Gap against Valve's guidance |
|---|---|---|---|
| ★ Adjustable Difficulty | **Yes** | Calm pacing on the setup sheet (`src/shared/classic-run-setup.ts`, `pacing: 'calm'` sets `resolveDelayMultiplier` 1.35 and the study window ×1.55 in `src/shared/scoring-rules.ts`); the 20 Depths up (`src/shared/depth-rules.ts`, `MAX_DEPTH`); assists in Settings (Mark seen cards, pair-distance hints, focus assist: `seenCardMarksEnabled`, `pairProximityHintsEnabled`, `tileFocusAssist` in `src/shared/contracts.ts`, toggles in `src/renderer/components/SettingsScreen.tsx`) | None |
| ★ Camera Comfort | **Yes** | Reduce Motion stops the screen shake and the board's idle drift (camera bob); the shake has its own 0-100% slider; no motion blur. This is held by a test, not asserted: `scripts/accessibility-targets.ts` (`steam.camera_comfort`, read against `src/renderer/components/boardTrauma.ts` and `src/renderer/components/tileBoardInteractionMotionState.ts`), checked by `src/shared/accessibility-targets-audit.test.ts`; slider `screenShakeIntensity` (`src/shared/save-data.ts`, `SETTINGS_NUMERIC_RANGES`) | None |
| ★ Playable without Timed Input (Steamworks: "Playable without Quick Time Events") | **Yes** | No action needs a precisely timed press. The only gameplay clocks are the study window and the resolve after a turn (`src/renderer/store/runTimerController.ts`: `memorizeRemainingMs`, `resolveRemainingMs`); neither asks for a press. The one window an action has, playing Gambit or Undo on a miss (`MISS_DECISION_HOLD_MS`, 2.4 s × the pacing slider, `src/shared/scoring-rules.ts`), is for an optional tool and seconds long, not a precisely timed press; with **Wait for me on a miss** (Settings → Accessibility, on for every Calm run) it has no clock at all (2026-12-16, row 1 below). No run clock: par counts turns (`scripts/accessibility-targets.ts`, `xag.adjust_game_speed`). The "Timer mode" row in Settings is a placeholder with no rule behind it (`src/shared/settings-control-model.ts`). The 12-10 doc left this to the owner because of the study window; under Valve's definition the study window is a timed *view*, not a timed press, so it does not block this tick (it does block "Own Pace", below) | None |
| Custom Volume Controls | **Yes** | Master, Music and Sound effects sliders, 0-100% each (`src/shared/save-data.ts`, `SETTINGS_NUMERIC_RANGES`; `src/renderer/components/SettingsScreen.tsx`). Music and effects mute independently: music gain is master×music (`src/renderer/audio/gameplayMusic.ts`, `musicGainFromSettings`; the realm's ambient bed rides it, `src/renderer/audio/realmAmbientBed.ts`), game and menu effects master×sfx (`sfxGainFromSettings` in `src/renderer/audio/gameSfx.ts`, `uiSfxGainFromSettings` in `src/renderer/audio/uiSfx.ts`) | None |
| Contrast Controls | **Yes** | High Contrast toggle (`highContrast` in `src/shared/contracts.ts`; `HIGH_CONTRAST_CSS_VARS` in `src/renderer/styles/theme.ts`; on and off at any time from Settings) | One level only (Valve suggests several); the card art on the WebGL board is unchanged |
| Adjustable Text Size | **Yes** | UI Scale zooms all menu and HUD text, 80-120% (`uiScale`, `src/renderer/uiScaleLimits.ts`, ceilings measured by `e2e/ui-scale-ceiling.spec.ts`; applies on a 1280x800 Deck panel, only phone-size windows stay at 1); Larger Text raises the reading prose a further 1.2× (`largerText`, `LARGER_TEXT_SCALE` in `src/renderer/styles/theme.ts`) | Valve asks for text scalable to 38 px tall at 1080p; the type floor is 12 px and the scale stops at 1.2× (the XAG 200% target is recorded as open in `scripts/accessibility-targets.ts`). The weakest Yes here: it meets the one-line definition only. Leave it unticked to be conservative, and do not advertise large text |
| Save Anytime | **Yes** | The run in progress is written automatically at every pause, floor clear, new floor and when the app is hidden or closed, and by hand with **Save and leave** in the Retreat dialog; Continue on the menu restores it (`src/renderer/store/suspendedRun.ts`; `leaveRunForLater` in `src/renderer/store/useAppStore.ts`). Pause is open in the study, in play and during a resolve (`canPauseRunSurface` in `src/renderer/store/runSurfaceState.ts`; `ResumableRunStatus` in `src/shared/contracts.ts`), and a pause writes the snapshot (`isSuspendMoment`, `useAppStore.ts`) | One slot: the autosave and the manual save are the same record (Valve suggests separate slots). A board too big for `localStorage` (deep Endless) is not saved (`writeSuspendedRun` logs and plays on). The snapshot is not in the Steam Cloud save (`suspendedRun.ts` header) |
| Mouse Only Option | **Yes** | Cards are picked by a pointer raycast (`pickableMeshRaycast`, `isTilePickable` in `src/renderer/components/tileBoardPick.ts`); every dock tool is clicked and its target picked through the board's pick handler (`e2e/tools-usable.spec.ts`); pause is an on-screen button (`src/renderer/components/RunShell.tsx`); menus, the store and the setup sheet are buttons. No information is behind hover (the only hover handlers warm the main menu's Play button, `MainMenu.tsx`) | No whole-run test by mouse alone (the playtest steps the board through the store); panning a large board with the mouse was not checked |
| Touch Only Option | **Yes** | The same pointer paths, nothing behind hover. Real touch events (`e2e/mobileTouchHelpers.ts`, CDP `Input.dispatchTouchEvent`) are tested in `e2e/mobile-layout.spec.ts`: "two-finger pan moves the viewport and one-finger tap still flips a tile", "two-finger pinch zooms in, and Fit board resets the viewport", touch-target sizes; the viewport is `src/renderer/components/tileBoardViewport.ts`. The game also ships to Android | Only matters on a Deck or a touch PC; nobody checked the Deck's touch screen |
| Keyboard Only Option | **Yes** | A whole run by keys alone is a test (2026-12-16): `e2e/keyboard-only-run.spec.ts` starts from a fresh profile and uses only `page.keyboard` (Escape skips the intro; Tab and Enter take Play, Choose Your Path's "Set up your run" and the setup sheet's Start run; the arrows and Enter turn cards on three floors; Peek is played by its digit key and aimed with the arrows; at the store stop an item is bought and Descend pressed; a travel door is taken by Tab and Enter when one is offered (none was on floors 1 to 4 in the passing run); misses run the bank dry; Tab and Enter reach the results screen). The board is `handleBoardApplicationKeyDown` in `src/renderer/components/TileBoard.tsx` (the card under the arrows is `data-focused-tile-id` on the board), the tool keys are `src/shared/key-bindings.ts` and `RunShell.tsx`. Arrow focus pans a large board to the focused card (the effect beside `handleBoardApplicationFocus` in `TileBoard.tsx`). The spec found two gaps, both fixed: the arrows walked only straight lines, so a card with no playable card left in its row or column could not be reached at all (`moveFocusInGrid` in `src/renderer/components/tileBoardDomAccessibility.ts` now falls back to the nearest card on that side); and on a new player's guided first floor, Enter refused any unmarked card even with Peek, Swap or Pin armed, so a tool could not be aimed there by keyboard though a click could (`toolAimed` in `handleBoardApplicationKeyDown`, held by `TileBoard.test.tsx`) | The spec runs on the small early boards: panning to an off-screen card on a large board is in code but has no test. Travel doors by keyboard are in the spec but were not offered in the run that passed |
| ★ Color Alternatives | **Yes** | No cue is told by colour alone (2026-12-16). Every element has its own rune, trait lanes their own pattern, route tiers their own glyph, match/miss rims are backed by the card leaving or turning back. The pickups have their own silhouettes: on a distant card a glint is a four-point sparkle, a meteor shard a diamond and a Curio a ring (`FINDABLE_MARK_SHAPE`, `traceFindableMarkPath` in `src/renderer/components/findableMarkerColor.ts`, painted in `paintDistantCard`, `src/renderer/components/tileTextures.ts`); on a near card the shard wears a diamond outline and the Curio the round ring (`TileBezel.tsx`, `getSharedFindableShardDiamondGeometry`). A clump read's next card is the read's ring broken into dashes (`clumpNext` in `src/renderer/components/boardMarkPalette.ts`, `getSharedClumpNextDashedRingGeometry` in `tileBoardRimGeometry.ts`). Held by `src/renderer/components/colourClarity.test.ts` (shapes per mark and pickup, every colour pair under three simulated colour deficiencies) | No colour option (Valve's other route); not needed when no cue rests on colour |

### Partial: do not tick yet

Ranked by cost to close, cheapest first.

| # | Steam feature | What is there | What is missing | Cost to close |
|---|---|---|---|---|
| 1 | Playable at Your Own Pace | No turn has a clock; the resolve delay and study window stretch with the pacing slider (`resolveDelayMultiplier`, to 2.5×) and Calm; the study can be ended early by the player (`MemorizeSkipLayer` / `skipMemorizePhase` in `src/renderer/components/GameScreen.tsx`). **Half (a) built 2026-12-16: Wait for me on a miss.** While a Gambit or Undo is in hand, a miss stays face up with no clock until the player plays one, taps a missed card or presses **Go on** (`isMissHeldForPlayer` in `src/shared/scoring-rules.ts`; the held turn's `resolveRemainingMs` is null, so pause, suspend and restore keep it held). The board says the turn is waiting in a status region with a real Go on button, so touch, Tab and Enter, a pad's focus ring and a screen reader all reach it (`miss-held-prompt` in `GameScreen.tsx`). It is a setting (`waitOnMiss`, Settings → Accessibility, off by default) and always on in a Calm run (`buildClassicRunOptions`), not always on: every floor opens with a Gambit and an Undo in hand and a miss that is not played leaves the Gambit there, so always-on would put an extra press after nearly every miss of every run, and keep a tap on a hidden card meaning "Gambit" for as long as the turn stood. Held by the hall room `wait-on-miss`, the soak invariant "a miss held for the player always goes on when asked" (the careful soak player plays with it), `useAppStore.test.ts` and `e2e/tools-usable.spec.ts` ("Wait for me on a miss") | Valve: "take as long as they need for each action". One wait is still timed: the study window (a viewing clock, longer under Calm but never unlimited). **So Own Pace still cannot be ticked** | **Half (b) only:** an untimed study ("study until I'm ready") under Calm. It changes how a floor plays: an owner's design call, and runs that use it may belong off the record like the seen marks. With it built, a Calm run would be at the player's own pace end to end and the tick could be taken (Valve's guidance asks for it to be reachable, not the default) |
| 2 | Narrated Game Menus | Valve accepts "expose your UI tree to screen readers" instead of built-in narration. Menus, Settings and the store are DOM buttons with names and roles (axe-checked: `e2e/a11y-scoped-routes.spec.ts`); the WebGL board has a screen-reader mirror (`src/renderer/components/tileBoardDomAccessibility.ts`); focus is managed across overlays (`src/renderer/a11y/`) | Nobody has driven the packaged Electron build with NVDA or Narrator. Valve also asks that every context change (screen switch, leaving a loading screen) is announced and that narration can be on from the first launch; neither is checked | **Medium.** One NVDA pass over the Windows build from first launch to a floor clear, then fix what it finds; announce screen changes through a live region |
| 3 | Playable without Vision | The board mirror names each card and its state (`tileBoardDomAccessibility.ts`) | Valve: "fully without ever being able to see the screen", the entire game. The study window, the store, the floor-clear beat and the mutators' board changes have not been walked without sight | **Large.** Needs 2 first, then a blind playthrough of a whole run. Not a launch item |

### No

| Steam feature | Why |
|---|---|
| Stereo Sound | Only the daily music is panned (`src/renderer/audio/dailyMusicRender.ts`); no sound effect is placed left or right by where it happens on the board |
| Surround Sound | None |
| Captions | No caption for any sound; the game's sounds all have an on-board event, but Valve asks for captions of non-speech audio |
| Subtitle Options | The game has no spoken content (no voice files under `src/renderer/assets/audio`); Valve gives this one no "does not apply" clause, so leave it unticked |
| Chat Text-to-speech, Chat Speech-to-text | No chat |

### Not on Valve's list, but worth saying in the About text

- **Key rebinding** for pause, help and the nine dock tools (`src/shared/key-bindings.ts`); Valve's list has no rebinding row.
- **Controller** on every screen (`src/renderer/input/gamepadNavigation.ts`, `e2e/controller-navigation.spec.ts`): the separate "controller support" field in Basic info, not this wizard.
- **Flashing-lights notice** at first start (`src/renderer/components/FlashingLightsNotice.tsx`): goes in the mature-content survey's photosensitivity note (above).
- **Vibration** off switch (`vibration` in `src/shared/contracts.ts`) and the **pacing slider** (`resolveDelayMultiplier`).

### Cheapest to close, in order

1. **Playable at Your Own Pace, half (b):** an untimed study under Calm, the owner's design call. Half (a), holding a miss while a Gambit or Undo is in hand until the player acts, was built on 2026-12-16 (Wait for me on a miss, row 1 above); the tick waits on (b).
2. **Narrated Game Menus:** an NVDA pass on the Windows build.

Keyboard Only and Color Alternatives were closed on 2026-12-16 and moved to "Tick these".

## Content questionnaires (the owner answers these)

- **Mature content survey:** no violence against people, no blood, no nudity, no sexual content, no gambling.
  Dark-fantasy dungeon art; no real-money purchases inside the game. Flashing lights: storms
  and big moments flash; the game warns at first start and offers Reduce Motion (title screen notice). Say so
  in the survey's photosensitivity note.
- **AI content disclosure.** Superseded on 2026-12-07 by
  [`STEAM_CONTENT_SURVEY_2026-12-07.md`](../product/STEAM_CONTENT_SURVEY_2026-12-07.md), which corrects the
  sound-effect and translation lines below. This draft is kept for history. Steam's survey has two parts: *pre-generated* content (made with AI tools during
  development and shipped) and *live-generated* content (made by AI while the game runs). Draft text, from
  what the repo shows:

  > **Pre-generated.** Some of the art and the recorded music and sound effects in Memory Dungeon were made
  > with AI tools during development, then selected, edited and composited by the developer:
  > - the 80 card illustrations, generated with Stable Diffusion XL on the developer's own PC;
  > - the achievement icons, generated with Z-Image-Turbo;
  > - painted background scenes, made with AI image tools, then cut into animated light layers by the
  >   developer's own scripts;
  > - the recorded music loops and the sound effects, generated with ACE-Step 1.5, an open-source music
  >   model, then trimmed and mixed;
  > - the translations of the interface, drafted by an AI model (only if a language other than English is
  >   listed at launch);
  > - the game's code, written with heavy AI assistance.
  >
  > **Live-generated.** None. The game does not use AI while it runs. Its daily music is written by a
  > composer in the game's own code (a seeded random choice of chords, rhythm and melody), not by an AI model.

  Notes for the owner, not for the survey:
  - Sources for each line: card panels `scripts/card-pipeline/batch_local_face_panels.py` (SDXL; the shipped
    set per `docs/new_design/CARD_TEXTURE_AI_BRIEF.md` §7); achievement icons
    `D:\agent-work\memory-dungeon\2026-10-24-steam-icons\zimage-last-run.json` (model `Tongyi-MAI/Z-Image-Turbo`);
    backgrounds `scripts/scene-pipeline/` (tool per file not recorded, see Unverified); audio
    `docs/AUDIO_ASSET_INVENTORY.md`, `scripts/audio-pipeline/`; translations `docs/LOCALIZATION_PLAN.md`
    ("machine drafts written by Claude agents"); daily music `src/shared/daily-music-composer.ts`.
  - The store capsules and library art are drawn by a script from the game's crest and screenshots (no AI);
    the blurred screenshots behind the logo contain the AI-made art above.
  - **The audio's reference recordings need clearance before a paid release** (`scripts/audio-pipeline/RIGHTS.md`):
    every shipped cue and the run music were steered by `reference_audio` from a rip of Ballance (Atari /
    Cyparade, 2004) in `src/renderer/assets/audio/dont_modify/`. The rip itself does not ship, but RIGHTS.md
    says either clearance or a re-render with text-only or licensed references is needed for Steam.
  - The `ai:model` script (`scripts/ai-repo-model.mjs`, `.ai/repo-model.json`) generates no content: it is a
    deterministic index of the repository (files, imports, gameplay rules) that AI coding agents read. It is
    evidence for the "code written with AI assistance" line, nothing else.
  - The card backs and face plate (`reference-back.png`, `front-face.png`, "painted" in
    `scripts/card-pipeline/README.md`) have no recorded tool either; see Unverified.

## EULA
None in the repo yet. Steam's default subscriber agreement covers a game without one; a custom EULA is
optional.

## Images

All art in `project-media/steam-art/` (generated 2026-11-28). Screenshots in
`D:\agent-work\memory-dungeon\2026-11-28-steam\art\screenshots\` (1920x1080, upscaled from the sources below).

| Steam slot | Size | File |
|---|---|---|
| Header capsule | 920x430 | `header_capsule.png` |
| Small capsule | 462x174 | `small_capsule.png` |
| Main capsule | 1232x706 | `main_capsule.png` |
| Vertical capsule | 748x896 | `vertical_capsule.png` |
| Page background | 1438x810 | `page_background.png` |
| Screenshots | 1920x1080 (10) | `screenshots/01-forest-match.png` ... `10-main-menu.png` |
| Shortcut icon | 256x256 | `shortcut_icon.png` |
| App (community) icon | 184x184 JPG | `community_icon.jpg` |
| Library capsule | 600x900 | `library_capsule.png` |
| Library header | 920x430 | `library_header.png` |
| Library hero | 3840x1240, no text | `library_hero.png` |
| Library logo | 1280x720 transparent | `library_logo.png` |

### Screenshots, in page order, with captions and sources

Steam shows no captions on the page, but the first four appear in search hovers and the order matters. Each
line names the original file; `steam-art.json` points at copies under `D:\agent-work\memory-dungeon\2026-11-28-steam\shots\`.

| # | File | Caption (for the owner's notes / alt text) | Source (D:\agent-work\memory-dungeon\...) | Native size | Problem |
|---|---|---|---|---|---|
| 1 | `01-forest-match.png` | A pair lands in the Grove: +2 on both cards | `2026-11-27-review\shots\run-step1.png` | 1600x900 | HUD shows "TEST" (test pace) |
| 2 | `02-storm-inferno-combo.png` | Storm realm, combo 20 at Inferno, pops across the board | `...\run-step4.png` | 1600x900 | "TEST"; busy, small cards |
| 3 | `03-water-realm-board.png` | A Tide floor dealt face down, the Hourglass above | `...\run-step2.png` | 1600x900 | "TEST" |
| 4 | `04-frozen-cards.png` | Frost locks cards until you thaw them | `2026-11-27-review\playtest\sloppy\02-floor-2.png` | 1280x720 | upscaled 1.5x |
| 5 | `05-triples-floor.png` | A Triples floor: three of a kind | `...\playtest\sloppy\05-floor-4.png` | 1280x720 | upscaled 1.5x |
| 6 | `06-camp-store.png` | The camp: relics, fusions and supplies | `2026-11-27-review\shots\fuse-stop-store.png` | 1600x900 | the store is being redesigned (`STORE_TRAITS_REDESIGN_2026-11-27.md`); text-heavy |
| 7 | `07-forest-chain.png` | Combo 4, Warm: twelve cards in three elements | `...\shots\run-step0.png` | 1600x900 | "TEST" |
| 8 | `08-storm-colossus.png` | The Colossus stands over a storm floor | `...\shots\run-step3.png` | 1600x900 | "TEST" |
| 9 | `09-floor-intro.png` | Floor 3 of a Classic Run | `...\shots\fuse-stop-board.png` | 1600x900 | a loading screen ("Dealing the board"); weak, drop when better shots exist |
| 10 | `10-main-menu.png` | The title screen | `...\shots\build-stop-0.png` | 1600x900 | shows a real player's name and score on the world record panel; menu shots rank low on Steam |

**These ten are placeholders, not store shots.** Nothing was captured for this draft (no GUI may be launched on
this PC for it); the set is the best of what already existed. Problems that need a screenshot pass:
- Five of the strongest shots carry the "TEST" badge of the test-pace playtest in the HUD. Store shots must be
  taken at normal pace.
- No source is native 1920x1080; all are upscaled from 1600x900 or 1280x720 (Steam's minimum is 1280x720, so
  they would be accepted, but they are soft).
- The `project-media/` portfolio shots (`card.jpg`, `desktop.jpg` and others) are all the title screen with the
  Reduce Motion notice; none is usable.
- No shot shows a reaction bursting pairs (the headline), Fever, a boss (Keeper, Cartographer, Warden), the
  Colossus cracking, weather striking, Pass and Play, or a controller focus ring.

**Shot list for a screenshot pass** (1920x1080, normal pace, isolated window station, the trailer pipeline or
the test hall can stage each): 1 a reaction mid-burst (Steam or Blaze) with pairs flying; 2 Fever with the
combo burning and the cards lit; 3 the Colossus cracking on a boss floor; 4 the Warden's hall; 5 a realm's
weather striking (Storm lightning, Frost); 6 the camp with three relics on the shelf (after the redesign
lands); 7 Wanderers or masks on a deep floor; 8 Pass and Play with two scores; 9 the run-end screen with a
good result; 10 a calm early floor at study time, to show what a new player sees first.

## Trailer (optional, strongly recommended)
Trailer v1 (2026-12-18): `project-media/steam-art/trailer/memory-dungeon-trailer-v1.mp4`, 48 s, 1920x1080 at
60 fps, H.264 + AAC, gameplay from the first frame. Its script, how it was captured and how to rebuild it (and swap in
the re-rendered music) are in [`steam-trailer.md`](steam-trailer.md). The 10 s portrait reel
(`public/trailers/reel.mp4`) stays for social posts.

## Unverified
- **The weaker-memory section (2026-12-13)** is in all seven files; the six translations were drafted 2026-12-14 by
  the local model (Qwen3.8 27B) and corrected by a Claude review pass, and need a native read before they go into
  Steamworks. In de, es, pt-BR and zh they use the in-game catalog's names (`src/locales`: Ruhig/Calma/Calmo/平静,
  Gesehene Karten markieren, Fixieren, Übungshalle...); the older lines of those pages still keep some in-app names
  in English (Calm, Anheften) and German says Etage where the glossary says Ebene. ja and ko have no catalog, so the
  names stay in English there. The English section was read by hand against SR-E4 (it names
  helps and says the runs stay hard; it promises nothing about memory). The game's own menu note says the
  same things (`memoryHelpNoteCopy.ts`).
- **Steam Direct waiting period after paying the app fee:** `STEAM_RELEASE_PLAN_2026-11-27.md` says 21 days,
  VoiceDrift's `steam-launch-plan.md` says 30. Check the live appfee page before planning dates on it.
- **Boss floor numbers:** the Codex prints "Floor 40" for the Cartographer while the forty-floor Descent puts
  the Warden on 40; the Cartographer's displayed floor is mapped from content floor 40 by `floorOf`. The copy
  names the bosses without floor numbers until this is checked in a run.
- **Relics:** the relic set is being reworked on this very branch (`relics-decide`, the 2026-11-28 relic
  rework). The Codex says three relics are drawn "out of thirteen"; `RelicId` has fourteen ids including one
  curio. The copy names effects, not a count. Re-read before submitting.
- **Mutator count:** `MUTATOR_CATALOG` has 13 entries, `STEAM_READINESS.md` says 12. The copy gives no number.
- **Achievement count:** 49 Steam API names (`steam-achievement-api-names.ts`), one per `ACHIEVEMENT_IDS` entry
  (2026-12-12: 31 plus eight for the kits, the daily, the ban list and the relics; 2026-12-16: ten for mastery). "49" is
  the number Steamworks will show only once all 49 rows are entered.
- **Where the background paintings came from:** `scripts/scene-pipeline/README.md` calls them paintings; the
  repo has OpenAI (`scripts/card-pipeline/image_gen.mjs`) and Z-Image (`yarn ui-art:local`) pipelines for
  backgrounds, but no record of which tool made each shipped plate. Also the card back and face plates.
  Owner to confirm before signing the AI survey.
- **Controller on every screen** is proven by the e2e controller census against a stubbed pad, not on a real
  pad in a packaged build.
- **System requirements** are estimates; nothing was measured.
- **"Colour-blind safe marks"** is gated in tests against three simulated deficiencies; nobody with colour
  blindness has played it.
- **Steam rule numbers not re-read for this draft:** the 300-character short description cap, the tag cap,
  the app-fee recoup threshold, build review time, and whether 20% (vs 10-15%) is what triggers the
  wishlist discount email. Check each on the live Steamworks pages before relying on it.
- **The itch page** (free browser beta, optional donations) is as published on 2026-10-11; not checked live.
- **The world record panel** on the title screen talks to a custom online service. "Plays offline" is true
  (the game runs without it), but the Steam build's privacy text must say what it sends (SR-E2).
