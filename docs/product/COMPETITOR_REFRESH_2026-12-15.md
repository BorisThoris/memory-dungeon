# Competitor refresh, 2026-12-15

The fourth pass over the field, after [`COMPETITOR_GAPS_2026-12-08.md`](COMPETITOR_GAPS_2026-12-08.md),
[`COMPETITOR_REFRESH_2026-12-10.md`](COMPETITOR_REFRESH_2026-12-10.md) and the 2026-12-13 sweep (kept outside the repo,
`/mnt/d/agent-work/memory-dungeon/2026-12-13-competitors/REFRESH.md`; its open gaps are carried into §4 below, checked again).

**Headline.** Among the five reviewed games almost nothing moved. They have the same review counts as on 12-13, no news
after the dates already recorded and no new reviews on the most-recent page. Replicat's sale ended. The real news is new
entrants. **Mailu, a chaotic memory game** (Steam, 2026-12-08) is the closest new direct competitor: a moves-based pairs
game (Steam genres Casual, Indie, Strategy; its copy never says roguelike) with rule-changing bosses, Steam leaderboards and a colour-blind mode. Smaller pairs games also shipped in the
window: Rune Caves (12-07), Momoawase (11-20), Fuji Flip (12-01) and Valliberum Memory Challenges (12-04). An iOS app
named **"Memory Dungeon Quest"** (2026-07-23) was found, a near-collision with our name. None of the new games has a
review yet, so by the 12-08 rule they are context, not evidence.

## Method and limits

- **Fetched 2026-12-15:**
  - Steam `appdetails` (`cc=us`: price, categories, languages, achievements, demos), store pages (review tooltip), the
    Deck report endpoint and `ISteamNews`, for every game in the earlier docs and every new one below;
  - the community review pages (most recent, English) for Replicat, Neuroflip, Memoria Arcana, P&P and the Cats and Hats
    demo (the demo's page parsed no reviews, so its text was not read);
  - Steam store searches sorted by release date, and the coming-soon filter for "memory roguelike", "memory card",
    "matching pairs" and "memory deckbuilder";
  - the iTunes search and lookup API (US store);
  - the itch pages for Memo Dungeon, Make a Pair, Dungeon Des-Pair and Recollecto;
  - web searches (standard mode) on genre terms and competitor names only.
- **Not fetched or blocked:**
  - The `appreviews` JSON endpoint redirected to the store front again.
  - Community review dates carry no year.
  - SteamDB was not tried.
  - Google Play was covered by one web search only; no Play listing was opened, Replicat's included.
  - Replicat's "More like this" list was not found in the fetched HTML (no app IDs in it), so that route to new games was not used.
  - Recollectus (12-10) was not re-fetched; Recollecto, the jam version, was.
  - itch publish dates were not readable except Memo Dungeon's.
  - Trailers were not watched.
- **Raw files** (appdetails and news JSON): `/mnt/d/agent-work/memory-dungeon/2026-12-15-competitors/raw/`.
- **No local model was used.** No long text needed summarising; store copy was read directly and is paraphrased here.
- **Evidence weight:** as in 12-08, only games with reviews (Replicat, P&P, Memoria Arcana, Neuroflip, Lost Mastery) count
  as evidence. A store *category* a game declares is a fact about the store page whatever its reviews.

## 1. Known competitors: what changed since 2026-12-10

| Game (app) | Base / now | Reviews | Deck | Lang | Ach. | Change since 12-10 |
|---|---|---|---|---|---|---|
| Replicat (3509430) | $9.99 / **$9.99** | 223, 99% | Playable | 15 | 33 | **Sale ended** (was $7.49, -25%, on 12-13). No news after 2026-06-26 ([news](https://store.steampowered.com/news/app/3509430)). Newest English review is from 20 November. iOS unchanged: v1.5, $4.99, 5.0 from 22 ([App Store](https://apps.apple.com/us/app/replicat/id6757693216)) |
| Pairs & Perils (3179860) | $9.99 / $4.49 (-55%) | 139, 74% | **Verified** | 14 | 49 | None. Last game news is still v1.2.0 (2025-06-07); the 2025-08-02 post announces the developer's next game ([news](https://store.steampowered.com/news/app/3179860)) |
| Memoria Arcana (4134700) | $4.99 | 28, 100% | Playable | 7 | 0 | None (last news 2026-06-16) |
| Neuroflip (5372430) | $5.99 | 13, 100% | Unknown | 19 | 0 | None (last news 2026-11-20). Its appdetails still declares no Steam Leaderboards category, although its 11-06 news says it shipped them ([news](https://store.steampowered.com/news/app/5372430)) |
| Lost Mastery (3021720) | $7.99 | 13, 84% | Playable | 6 | 0 | None (last news 2025-01-06) |
| Mega Memory (4277730) | $2.99 (sale over) | under 10 | Unknown | 18 | 16 | Its 12-10 daily-challenge post (already in 12-13) also lists fixes: a Steam Cloud reload after a Deck suspend, pausing on the Steam overlay and right-to-left Arabic. The same day the developer (Bone Marrow Games) announced **MELD**, a rummy roguelike, and put a MELD card on Mega Memory's main menu that opens MELD's store page ([news](https://store.steampowered.com/news/app/4277730), [MELD](https://store.steampowered.com/app/5670260)). MELD is not a memory game |
| Cats and Hats (4777960; demo 5297290) | Q1 2027 | demo 19, 94% | - | 3 | - | No news post since Dev Update #3 (2026-10-26); patches may ship unannounced, so whether the weekly patching goes on is unverified ([news](https://store.steampowered.com/news/app/4777960)) |
| Memo Dungeon (itch) | free | - | - | - | - | Last updated 2026-12-06, before 12-10; the page copy is unchanged ([itch](https://memodungeon.itch.io/memodungeon)) |
| FLIP, Phantacall Realm, MATCH | $4.99 / $5.99 / $5.99 | 0 each | Unknown | | 24 / 16 / 12 | None (FLIP's last patch 2026-08-13) |
| Fliptrail (5375150), Matcharya (4856640), Pair Slayer (3930140), Memory Palace (3859640), Runemoria (4419160), Matchstone (2979150), WHERE MEMORY FAILS (5259080) | unreleased | - | - | | | No news posted to any of them since 12-10. WHERE MEMORY FAILS still says Q4 2026 with two weeks left; Runemoria still Q1 2027 |
| Bardcard (iOS) | $3.99 | 4.7 from 55 | - | | | v2.37 (2026-12-05, before 12-10): loot and crash fixes ([App Store](https://apps.apple.com/us/app/bardcard/id1382517817)) |
| Rogue Memory (iOS) | free | 0 ratings | - | | | None (v1.0.1, 2026-09-23) |

## 2. New since the earlier docs

| Game | Where / status | What it is (store copy) | What it shows us |
|---|---|---|---|
| **Mailu, a chaotic memory game** (5631680) | Steam, released **2026-12-08**. $12.00 base, $9.60 at launch (-20%). 5 languages (en, zh-Hans, es-419, ja, pt-BR), 26 achievements, Windows + Linux, Deck unknown, no reviews, no demo | Four decks face down on a table. **Missing costs, matching is free**: a wrong pair spends a move, and out of moves you lose a life and the stage restarts shuffled. A pair is the same number and suit, and the back says which deck a card came from, so deduction helps. Effect cards: X-Ray peeks three, a Joker matches any pair, Confusion shuffles, Invisible Card blanks the backs. **18 bosses** that each bring a rule; after a boss, a reward choice (a random bonus, +1 life or +2 moves). 37 effect cards. **5 modes**: Main (3 phases of 4 stages), Race (a clock, a wrong pair +5 s), Boss Battle (pick one), Endless (after the game is beaten) and 3D Memory (rows, columns and layers). 4 difficulties. **7 card backs, all earned by play, no loot boxes.** Local ranking, **Steam leaderboards and "ranked matches"** (meaning not stated; unverified). **Colour-blind mode: each deck has its own colour and symbol.** Declares Cloud and Leaderboards ([store](https://store.steampowered.com/app/5631680)) | The nearest new rival in shape (bosses with rules, misses that cost, a life-like budget). Its whole store description was read: it never calls itself a roguelike, and it advertises no shop or relic build, only a reward pick after each boss. Its price sits above the niche's $9.99 ceiling |
| **Rune Caves: Eternal Echo** (4682990) | Steam, released 2026-12-07. $1.99, 9 languages, 16 achievements, Windows + Linux, no reviews | Pair-matching on layered rune boards, with moving "Echoes" that block the view and clicks. A mistake limit on every floor; late floors add a countdown. A 20-floor campaign unlocks Endless, and a loss ends the run. **"Generated altar boards contain at least one executable solution path."** Learning mode with hiragana, English letters or basic Chinese characters, unranked. **Custom rune sets, backgrounds and music from local files**: custom runes are practice only, while background and music changes stay ranked. Declares Leaderboards, Stats, Cloud, "Includes level editor", Captions and Remote Play on Phone and Tablet ([store](https://store.steampowered.com/app/4682990)) | It solves the unwinnable board the same way our soak invariant does, and it lets players customise only as far as the ranking stays fair |
| **Momoawase** (4956350) | Steam, released 2026-11-20 after a Next Fest demo. $4.99, 2 languages, 9 achievements, no reviews | Pairs of the kana も with hidden animals spelled out for combos; quick solo rounds. Declares Leaderboards, full controller support and no timed input. Its launch post promises a **two-player versus** mode; a 12-12 patch made every screen work with a controller alone ([store](https://store.steampowered.com/app/4956350), [news](https://store.steampowered.com/news/app/4956350)) | Next Fest demo to launch, the route our `STEAM_DEMO_CYCLE.md` plans |
| **Fuji Flip** (5466410) | Steam, released 2026-12-01. $14.99 base, $11.99 at launch. 4 languages with full audio, demo, no reviews | Pairs for language learners: every card shows a picture and a word and speaks it. Solo with no timer, two players on one computer, or a computer opponent at three levels. A second mode, Fuji Cards, came on 12-06. Declares **Remote Play Together**, Shared/Split Screen, **Narrated Game Menus**, Adjustable Difficulty and no timed input. The store page says the code was written by Claude and the art and voices with AI tools ([store](https://store.steampowered.com/app/5466410), [news](https://store.steampowered.com/news/app/5466410)) | A turn-taking pairs game declaring Remote Play Together; an AI-use statement in the store copy itself |
| **Valliberum Memory Challenges** (5169130) | Steam, released 2026-12-04. $8.99, 13 languages, demo, no reviews | Three family memory-and-logic card games for a parent and child ("nothing rewards reflexes"). Declares Shared/Split Screen PvP and **Remote Play Together** ([store](https://store.steampowered.com/app/5169130)) | A second turn-taking memory game declaring Remote Play Together |
| Fluid: Dual N-Back (5523770) | Steam, Early Access 2026-12-14. $6.99 ($4.89 at launch), **28 languages, 47 achievements** | A working-memory exercise app, not a pairs game. It cites n-back studies on its store page and tracks progress over time. Declares Camera Comfort, Color Alternatives and no timed input ([store](https://store.steampowered.com/app/5523770)) | Adjacent only. Its research claims are what SR-E4 keeps off our page |
| **"Memory Dungeon Quest"** (iOS) | App Store, 2026-07-23, free, v1.0, 0 ratings | A fantasy memory-matching game: flip tiles, match pairs, traps, themed chambers, special tiles, artefacts ([App Store](https://apps.apple.com/us/app/memory-dungeon-quest/id6763487727)) | **Its name is ours plus "Quest".** With Memo Dungeon (itch) that is two near-collisions. Google Play not checked |
| Make a Pair (itch, studiocellier) | itch prototype; date not readable | A deck-building roguelike of pairs where each card has its own rule (teleport, shift, turn hostile), Ascension 1-10 ([itch](https://studiocellier.itch.io/make-a-pair)) | Context only |
| Dungeon Des-Pair (itch) | itch; date not readable | Pairs plus an RPG: stairs, torches, chests and potions as card types ([itch](https://love-from-tom.itch.io/dungeon-des-pair)) | Context only |

**Checked and not counted** (memory in the name or the search, but not a pairs game): Memory Island (3250050, an action
RPG released today), Neuroflux (a Nerts race), Card Sweeper (rank deduction), RogueFlip (logic deduction, 2026-02),
Deck of Memories (narrative deckbuilder, 2027), MELD (rummy roguelike), Doombell Dungeon (a survivor-like), Socks Pair Up
(a sorting sim), and the "Memory Games <theme>" shovelware series on Steam.

## 3. Steam store categories, now that the field has grown

Which of these categories each game declares (from `appdetails`; these act as store filters, an assumption Valve's
documentation was not checked for):

| Category | Declared by | MD |
|---|---|---|
| Playable without Timed Input | Replicat, P&P, FLIP, Mega Memory, Matcharya, Memory Palace, Pair Slayer demo, **Momoawase, Fuji Flip, Fluid** | Not declared yet; **qualifies** (2026-12-15 tick list in `docs/steam/steam-store-page.md`: Steamworks calls it "Playable without Quick Time Events", and the study window asks for no press) |
| Color Alternatives | Replicat, FLIP, **Fluid**; Mailu says "colour-blind mode" in copy but does not declare it | Not declared; **not yet**: two cues are still colour-only (2026-12-15 tick list in `docs/steam/steam-store-page.md`) |
| Camera Comfort | Replicat, P&P, Mega Memory, Pair Slayer demo, **Fluid, MELD** | Not declared; Reduce Motion and the shake slider |
| Adjustable Difficulty | Replicat, P&P, Matcharya, **Fuji Flip** | Not declared; Calm and the 20 Depths |
| Remote Play Together | P&P, **Valliberum, Fuji Flip** | Not declared; Pass and Play is hot seat |
| Narrated Game Menus | **Fuji Flip** | Not declared. We have a screen-reader board mirror (`src/renderer/components/tileBoardDomAccessibility.ts`), which is not narration by the game itself. Valve also accepts a UI tree exposed to screen readers, but no screen-reader pass has been made (Partial in the 2026-12-15 tick list) |
| Steam Leaderboards | MATCH, Memory Palace, **Mailu, Rune Caves, Momoawase, MELD** (Neuroflip ships boards without declaring them) | Built (SR-B5), held until a real Steam build |
| Steam Cloud | nearly everyone, now **Mailu, Rune Caves, Fluid** too | Not declared; SR-B3 (`STEAM_RELEASE_PLAN_2026-11-27.md`) |

## 4. Gaps opened since 2026-12-10, and the 12-13 gaps checked again

Classes as in the 12-08 doc: **Planned** (in the backlog; the task named), **Build now** (opt-in or presentation, no rules
bump), **Owner's call** (a standing decision or a Steamworks step), **Lead** (ours, keep it). Ranked by value: evidence from a
reviewed game first, then how many entrants now do it, then cost. Each row says whether the gap opened since 12-10 or is a
standing one with fresh evidence.

| # | Gap | Class | Evidence (date) | Shape for Memory Dungeon |
|---|---|---|---|---|
| 1 | **Declare the Steam accessibility and input categories** (standing since 12-10 §3; three more games declare them now) | Owner's call (Steamworks), with a Build-now draft | Replicat (reviewed, 99%) declares Playable without Timed Input, Color Alternatives, Camera Comfort, Adjustable Difficulty; P&P (reviewed) all but Color Alternatives. Since 12-10 Momoawase, Fuji Flip and Fluid joined (§3) | **Tick list written** (2026-12-15): [`docs/steam/steam-store-page.md` → "Steam accessibility features (checked 2026-12-15)"](../steam/steam-store-page.md#steam-accessibility-features-checked-2026-12-15), every row checked against Valve's definitions with a source path. Tick now: Adjustable Difficulty, Camera Comfort, Playable without Timed Input (the study window is a timed view, not a timed press), Custom Volume, Contrast Controls, Save Anytime, Mouse Only, Touch Only, and (weakest, definition only) Adjustable Text Size. **Not yet: Color Alternatives** (a distant pickup's dot and the clump read's next mark are still told apart by colour alone; small renderer fix), Keyboard Only (no keyboard-only run test), Own Pace (the Gambit/Undo miss window and the study window are timed), Narrated Game Menus (no NVDA pass). The owner enters them in Steamworks |
| 2 | **A public demo before Next Fest** (standing since 12-10 §3; fresh evidence) | Planned | A Replicat buyer bought on the demo (12-13); Momoawase's launch post thanks its Next Fest demo players (2026-11-25, [news](https://store.steampowered.com/news/app/4956350)); Fuji Flip and Valliberum launched with demos. Mailu launched without one | `docs/STEAM_DEMO_CYCLE.md`; the demo flavour is built, the demo app ID and depot wait on the owner |
| 3 | **Steam Cloud, round-tripped and declared** (new since 12-10; first raised in the 12-13 sweep) | Planned | Every reviewed game but Lost Mastery declares it; Mega Memory had to fix a reload after a Deck suspend (12-10 post) | SR-B3: Auto-Cloud rows (`yarn steam:cloud-config`), a two-machine round trip, and a test that a save changed under a running game is reloaded, not overwritten (Mega Memory's bug). **That part built 2026-12-16** ([`docs/steam/steam-cloud.md`](../steam/steam-cloud.md), `save-file-guard.test.ts`); the rows and the round trip still wait on a real Steam build |
| 4 | **Remote Play Together for Pass and Play** (new since 12-10; raised 12-13, two more games since) | Owner's call | P&P (reviewed) declares it; since 12-10 two turn-taking memory games, Valliberum (12-04) and Fuji Flip (12-01), declare it too. Momoawase promises two-player versus | Tick the category after a test with two accounts on a real Steam build (that the Electron build works with Remote Play Together is unverified). Pass and Play already takes turns on one device, so no game change is expected |
| 5 | **Name collision: "Memory Dungeon Quest" (iOS) and "Memo Dungeon" (itch)** (new in this pass) | Owner's call | App Store listing 2026-07-23; Memo Dungeon (12-13) | Before the Google Play listing (`docs/GOOGLE_PLAY.md`) and the Steam page go live: search each store for the exact title. Decide whether the store title needs a subtitle that tells the games apart (e.g. "Memory Dungeon: \<tagline\>"). Check that "Memory Dungeon Quest" is not on Google Play (unverified) |
| 6 | **Languages listed on the store** (standing since 12-08) | Planned | Neuroflip 19, Mega Memory 18, Replicat 15, P&P 14; new entrants Fluid 28, Valliberum 13, Rune Caves 9, Mailu 5 | SR-E3 native review; unchanged |
| 7 | **Steam Deck rating** (standing since 12-08) | Planned; **headless half built 2026-12-17** | P&P Verified; Replicat, Memoria, Lost Mastery Playable; every new entrant Unknown | **2026-12-17:** every Valve criterion that can be checked without a Deck now passes, walked by `e2e/steam-deck-readiness.spec.ts` with a pad as the only input at 1280x800 and 1280x720 (all content reachable by the d-pad, focus always visible, no text under 9 px, no keyboard words in front of a pad). Fixed on the way: sliders and drop-down lists a pad could not change, armed tools B could not put down, B stuck in text fields, text past the last button a pad could not scroll to (Settings' About, the pause sheet at 720), the board's arrows throwing on an odd last row, the bumpers landing in a shut Run details, keyboard words in three prompts, and Steam's floating keyboard on every text field rather than one. Checklist and what is left in [`docs/steam/steam-deck-verified.md`](../steam/steam-deck-verified.md); the rest (Proton, 30 fps on the default tier, Steam Input's glyphs, the keyboard itself, reading at arm's length) is SR-C4 on a real Deck (O8) |
| 8 | **Card backs earned by play** (new in this pass) | **Built 2026-12-16** | Mailu: 7 backs, all earned by playing, "zero loot boxes" (0 reviews) | **Built 2026-12-16: seven backs, like Mailu's.** The classic plus six painted backs (`src/shared/cosmetics.ts`, art in `src/renderer/components/cardBackArt.ts`), each owned through an achievement a player already chases: Lantern Moth (Five Descents), Ember Crown (Fever), Keeper's Keys (The Keeper's Door), Cartographer's Astrolabe (The Cartographer's Table), Warden's Seal (Warden Felled), Abyss Serpent (Depth 5). Variety only, no power. The player picks one in the Collection's Cosmetics section (`save.equippedCosmetics`); the board's unsuited cards (with their rising light and turning ring), the run's loading deck and the Collection use it, and the classic stays until a pick. **Open, owner's call:** every pair of a shipped floor carries an element and wears its element's back (`tile-suit-rules.ts`, `ElementCardBack.tsx`), so on an ordinary floor the picked back shows only on unsuited cards (a blizzard-snowed card, authored boards such as the hall and the tutorial). Making it seen in play means letting it into the element backs (for example its frame around the element's rune), which the colour-clarity gate and the element-back design hold today Painted with local Z-Image-Turbo (`scripts/card-pipeline/card-backs.zimage.manifest.json`); e2e `e2e/card-backs.spec.ts` |
| 9 | **Custom content (custom card faces or sets)** (recorded 12-13; one more data point) | Owner's call, record only | Rune Caves: custom rune sets from local files, practice only and kept off the boards; Cats and Hats demo declares Workshop; iOS Replicat reviewers asked for custom decks (12-10) | If ever built, copy Rune Caves' fence: custom faces only in unranked practice, presentation changes stay ranked. Large work, weak evidence: no action now |
| 10 | **Saying how AI was used, on the store page itself** (new in this pass) | Owner's call, low | Fuji Flip states its AI tools (Claude for code) in its description; Memo Dungeon discloses AI-assisted code (12-13) | The Steam survey text is in `STEAM_CONTENT_SURVEY_2026-12-07.md`. Whether to also say it in the description is the owner's call; the precedent is now on the store page of a memory game |
| 11 | **An in-game view of the daily board** (12-13 gap 2) | Closed 2026-12-13 | | `DailyBoard.tsx` (12-08 doc, "Build now") |
| 12 | **Personal stats over time** (12-13 gap 9) | Closed 2026-12-13 | | `run-trends.ts`, Profile's "Over time" tab |

**Closed by the owner, not re-opened by the new games:**
- Mailu's Race, Boss Battle and 3D Memory modes, Rune Caves' learning mode and timed late floors, and Fuji Flip's computer
  opponent: only Classic and Pass and Play ship.
- Softer misses: Mailu's "matching is free" is how our miss bank already works, and Neuroflip's never-seen-card rule stays
  closed.
- Permanent power (Pair Slayer, Bardcard).

**Price check.** Replicat is back at $9.99 full price; P&P sits at $4.49 on a standing -55%; Mailu launched above the
ceiling at $12.00. The $9.99 plan with a launch discount is still in line.

## 5. Leads that still hold (checked against the new games)

- **The cascade, the pop and the combo that climbs without end.** Mega Memory shows a "+N Match Combo" message and
  Momoawase scores combos from spelled animals, but no store page describes a chain reaction across the board.
- **Shared seeds.** No competitor, old or new, advertises a seed a player can pick or share. Daily boards are parity now
  (Mega Memory, Memo Dungeon, Fliptrail announced).
- **Fair boards, measured.** Rune Caves promises every generated board has a way through; we test that on every soak
  action ("a way left to finish", `run-soak.ts`). Parity in the promise, a lead in the evidence.
- **Ladder depth.** 20 Depths against Mailu's 4 difficulties and 4-5 rungs elsewhere.
- **Variety-only meta.** Mailu (card backs, no loot boxes), Memo Dungeon and Cats and Hats also unlock only variety, so
  this is common ground now rather than ours alone; it still sets us apart from Pair Slayer and Bardcard.
- **Accessibility breadth, narrowed.** Colour alternatives are now common (Replicat, FLIP, Fluid; Mailu in copy), and so
  is reduced motion. What is still ours: text size, the screen-reader board mirror, the shake slider and no run clock,
  all together. Mailu's Race mode and Rune Caves' late floors use a clock; Neuroflip is on one everywhere.
- **Achievements.** 49 (`ACHIEVEMENT_IDS` in `src/shared/save-data.ts`; ten added 2026-12-16 for mastery, [`ACHIEVEMENTS_MASTERY_2026-12-16.md`](ACHIEVEMENTS_MASTERY_2026-12-16.md)) against Mailu 26, Rune Caves 16, Momoawase 9, Replicat 33, Fluid 47; level with P&P (49).

## 6. Could not verify

- What Mailu's "ranked matches" are (online play, or a ranked mode against the boards).
- Whether "Memory Dungeon Quest" or another near-namesake is on Google Play.
- Any Google Play price or download change for Replicat since 12-13 (Play not opened).
- New Steam reviews' exact dates (the community pages show no year; the JSON endpoint redirected).
- itch publish dates for Make a Pair and Dungeon Des-Pair, and whether either falls in the last three months.
- Valve's definitions of "Narrated Game Menus" and "Camera Comfort", and that the categories act as search filters.
- Whether Neuroflip's leaderboards still exist (its appdetails declares none).
- One App Store query used our own title ("memory dungeon"); that is how the collision was found. Every other search
  used competitor names or genre terms.
- Games announced only on social media or in Discord, and mobile stores outside the US App Store.
