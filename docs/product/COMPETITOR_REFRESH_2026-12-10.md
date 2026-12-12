# Competitor refresh, 2026-12-10

A second pass over the field two days after [`COMPETITOR_GAPS_2026-12-08.md`](COMPETITOR_GAPS_2026-12-08.md). That doc mostly
holds. What changed is below: two mobile/itch competitors and one announced Steam game it did not cover, complaints from
older reviews it never read, and a correction to "none of the field has a daily". All facts were fetched 2026-12-10.

## 1. Changes to known competitors

- **Replicat:** still 222 reviews at 99%; no news after 2026-06-26. The doc missed Major Update #1 (2026-03-09: 4 cards, two of them
  cameo cards from other indie games, 5 curios) and a Deckbuilders Fest bundle. It is a $4.99 premium iOS app with no IAP, rated 5.0
  from 22 ratings ([iOS](https://apps.apple.com/us/app/replicat/id6757693216)), and is on Google Play (price unverified).
  - Recent reviews:
    - one says runs run long once the deck is solved ([review](https://steamcommunity.com/id/Stratos_Mactra/recommended/3509430/));
    - one says a boss can hard-counter a build "by RNG" ([review](https://steamcommunity.com/id/heikkito/recommended/3509430/));
    - iOS reviewers ask for custom decks.
- **Memoria Arcana:** two missed complaints, "lacks content and achievements"
  ([review](https://steamcommunity.com/id/ne_ubivashka/recommended/4134700/)) and "a bit too easy"
  ([review](https://steamcommunity.com/profiles/76561198281153649/recommended/4134700/)).
- **Pairs & Perils:** abandoned since 2025-06. Two missed negatives:
  - It is called ableist: a memory-impaired player could not progress on the easiest setting
    ([review](https://steamcommunity.com/id/vampire_panda/recommended/3179860/)).
  - Its Hard removes the memorise window and so "trades skill with complete luck"
    ([review](https://steamcommunity.com/profiles/76561198299447083/recommended/3179860/)).
- **FLIP:** patched after launch for colour-separation clarity and for "X cards" that made Endless boards unwinnable. It declares
  Steam's "Playable without Timed Input" and "Color Alternatives" ([store](https://store.steampowered.com/app/4871370/)).
- **Phantacall Realm:** released 2026-08-04 with a demo, achievements and 6 languages, and still shows no reviews four months later
  ([store](https://store.steampowered.com/app/4290250)).
- **No change:** Neuroflip, Lost Mastery and the unreleased titles. WHERE MEMORY FAILS still says Q4 2026, and Matcharya declares no
  timed input, adjustable difficulty and full controller support.

## 2. Competitors the 2026-12-08 doc did not cover

| Game | What it is | Notes |
|---|---|---|
| **Bardcard** (iOS, $3.99) | Pelmanism dungeon crawl. Gear, XP and attributes carry over between runs | 4.7 from 56 ratings. A VoiceOver user calls it "completely accessible" ([App Store](https://apps.apple.com/us/app/bardcard/id1382517817)) |
| **Fliptrail** (Steam, coming soon, demo) | Memory deckbuilder: 100+ cards, relics, rule-changing bosses, a blueprint deck or your own 8 cards, **daily challenges**, endless mode | Simplified Chinese only ([store](https://store.steampowered.com/app/5375150)) |
| **Rogue Memory** (iOS, free + $1.99) | Procedural memory roguelike with traps and power-ups | ([App Store](https://apps.apple.com/us/app/rogue-memory/id6746212308)) |
| **Recollectus** (itch, free) | Enemies shuffle curses into your deck; draft and remove cards; 25 rounds then endless | Players complain that buffs and damage are unclear ([itch](https://slightlymadman.itch.io/recollectus)) |
| **MATCH** (Steam, $5.99) | Arcade score attack with friends' leaderboards | No reviews shown ([store](https://store.steampowered.com/app/3083620)) |

## 3. What it means for us

| Gap or risk | Class | Action |
|---|---|---|
| A Steam demo (four competitors have one; a Replicat buyer cites it) | Planned | `docs/STEAM_DEMO_CYCLE.md` |
| Declaring Steam's accessibility categories (no timed input, colour alternatives, adjustable difficulty) | Owner (Steamworks) | Colour alternatives (shape-backed marks, §4) and adjustable difficulty (Calm, the Depths) qualify. "Playable without timed input" is the owner's reading: turns have no clock, but each floor's study window counts down before the cards turn over (Calm lengthens it) |
| Cognitive accessibility: P&P's "ableist" review, weak-memory players struggling in Replicat | Store copy: **done** | `docs/steam/steam-store-page.md` and its six translations now say turns have no clock, Calm gives a longer look and slower turns, seen marks are optional, and the UI scales (2026-12-10; the translation lines are hand-corrected local-model drafts and still need the native read). A real VoiceOver/NVDA run needs a person |
| Difficulty that removes study time (P&P) | Guideline | Depth 1's short study (x0.75) is milder; don't stack further study cuts up the Depths |
| Bosses that hard-counter a build (Replicat) | Measured: none found | The Keeper and the Cartographer are clear for every common relic. At the Warden only 5 relics could be tested, and a counter under about 25 points would go unseen. Watch Deep Pockets there. In the soak players' hands the Warden kills 56-60% of arrivals whatever they hold ([Boss counters](#boss-counters-2026-12-10)) |
| Unwinnable boards and colour clarity (FLIP's patches) | Code (checked) | The soak's "a way left to finish" invariant covers the first. Colour: measured and gated (`colourClarity.test.ts`); three colour-only cues failed and now have a shape or a stronger value (§4) |
| Run length once a build is solved (Replicat) | People | Ask in the ST-8 playtests whether late floors still pose new decisions |
| A daily challenge | Owner: **built 2026-12-11** | **Correction:** Fliptrail (unreleased) has one, so "none of the field has a daily" no longer holds and our seed lead is contested. The owner ruled to build the daily seed now; "Today's descent" shipped the next day with a Steam board per day ([`DAILY_SEED_2026-12-11.md`](DAILY_SEED_2026-12-11.md)) |
| Starting decks, mobile, persistent progression | Owner | Starting kits built 2026-12-11 (variety-only, `STARTING_KITS_2026-12-11.md`; Fliptrail's blueprint deck and Phantacall's loadout are the nearest). Mobile and persistent progression unchanged; Bardcard adds evidence that premium memory roguelites sell on iOS |
| Content depth and achievements (Memoria's complaint) | Lead | We have 39 achievements (eight added 2026-12-12 for the kits, the daily, the ban list and the relics: [`ACHIEVEMENTS_VARIETY_2026-12-12.md`](ACHIEVEMENTS_VARIETY_2026-12-12.md)), 27 relics and 20 Depths |
| Launch visibility (Phantacall: 0 reviews after launch) | People | Replicat used fests, a bundle and crossovers |

## 4. Colour clarity (2026-12-10)

**What ships.** There is no colour-blind palette switch. The game is meant to work without one: every element has a rune,
and the trait colours were already gated. The two palettes are the default and **High Contrast**. High Contrast changes
only the interface's secondary text and rules; the WebGL board is the same in both. So every board colour was checked
once. The interface text was checked under both palettes.

**Where colour carries meaning.** The full inventory, with what else carries each meaning:

- **Element backs:** the rune (triangle, wave, flower, diamond) carries the element.
- **Trait marks:** pips and bars, plus their colour.
- **Trait lanes:** each has a pattern (cross, bars, pair, pip).
- **Route tiers:** each has a glyph and a pip count.
- **Card status marks** (frost, fuse, vine, lock): drawn shape-first.
- **Seen mark:** a tick.
- **Match/miss rim:** red/green. A match then leaves the board, a miss turns back, and the board shakes.
- **The HUD:** every state also appears as a number or a word. One exception: the par turning red near its ceiling, whose
  fact the lives chip states in words.
- **Colour only** (each held to the colour-only bar below):
  - the small rings in the upper-left corner of a card back: spotlight ward, n-back anchor, clump read and its next
    card. All were the same ring in the same place;
  - a pinned face-down card, shown only by a whole-card tint;
  - the clump read's next card, the same ring at a lower opacity;
  - the meteor-shard and Curio rings on a turned card's face, and the pickup dot on far cards.
- **Pickups and traits are on the face only:** `player-visible-board.ts` strips them from face-down cards, so a pickup never
  marks a card back.

**How it is measured** (`src/renderer/components/colourClarity.test.ts`, maths in `src/shared/color-vision.ts`):

- **Simulation:** protanopia, deuteranopia and tritanopia at full severity, under two published models, Viénot-Brettel-Mollon
  1999 and Machado 2009 (the matrices are from the authors' page; the test checks each row sums to 1).
- **Distance:** CIEDE2000, checked against Sharma's published test pairs. Each pair is held at the smaller distance the two
  models give.
- **Compositing:** marks are blended at their real opacity over each of the four element backs before they are measured.

**Thresholds:**

- **Colour is the only cue** (same shape, same corner): ΔE00 ≥ 12.
  - 1 is the just-noticeable step for large patches side by side. These rings are a few pixels across and are compared from
    one card to another, and small marks need several times the difference large patches do (Stone, Szafir and Setlur 2014).
  - 12 sits under the already-gated trait palette (worst 21.0) and above the colour-only pair that failed (anchor vs
    clump: 3.2 tritan, 9.7 normal, 11.1 protan).
- **A shape already carries it:** ΔE00 ≥ 3, and the test checks that the shapes really differ (unique runes, lane patterns
  and route glyphs).
- **Contrast** (WCAG 2.2): text 4.5:1; marks a player must see 3:1.
  - The run's margin HUD sets its ink straight on the painting, with no panel. That ink is read from
    `GameScreen.module.css` and measured over `#303030`, the 90th-percentile grey sampled from the frames behind the running
    head, the tool row and the ladder.
  - The theme's panels (menus, sheets, dialogs) are measured over the darkest room and over 50% grey.
  - The edition number on a card face is measured over white as well.

**Failures found, and the fixes:**

| What | Measured before | Fix | After |
|---|---|---|---|
| Upper-left rings: n-back anchor vs clump read | ΔE00 3.2 (tritan), 9.7 (normal), 11.1 (protan). Ward vs clump passed at 15.8 (deutan) | The anchor is now a square and the ward a triangle pointing down, unlike the ember rune's upward one (`getSharedAnchorSquareGeometry`, `getSharedWardTriangleGeometry`). The clump read keeps the round ring | One round ring left there: the read and its next card, ΔE00 ≥ 15 apart |
| Pinned face-down card: tint only | ΔE00 2.9 on the ember back | A pin mark (head and point, light on a dark disc) in the back's upper-right corner (`PinnedCardMark.tsx`); the tint stays | Shape; 4.5:1 or better on its plate |
| Clump read's next card (34% opacity) | 2.1:1 to 2.4:1 against the backs | 55% opacity | ≥ 3.2:1; still ΔE00 ≥ 15 from the read itself |
| Sticky-fingers ring `#c65a28` | 2.1:1 on the bone back | `#ec8048` (the padlock is unchanged) | ≥ 3.2:1 |
| The margin HUD's miss red `#e0655a` (the par near its ceiling, the closing study count, callout stamps) | 3.75:1 over the brightest room behind the HUD | `--margin-miss` `#ee7466` | 4.5:1 |

**Passed with no change:**

- **Pickups:** the shard and Curio rings on a face are ΔE00 19.3 apart at worst. The face-up pickup dot on far cards is
  worst at 16.2 (glint vs Curio, deutan).
- **Trait colours:** 21.0.
- **Lane colours:** 10.9 (tritan); a pattern backs them.
- **Match vs miss rim:** 19.1 (deutan). Match vs Gambit: 6.2 (tritan).
- **Rune light:** 4.6 (ember vs moss, deutan).
- **Margin HUD ink** (paper, paper-2, paper-3, gold, fever): 4.5:1 or better over the room.
- **Theme panel text:** text, muted and status colours at 4.5:1 or better in both palettes. Subtle text is 3:1 by default and
  4.5:1 under High Contrast. High Contrast's `--margin-paper-*` overrides are not measured.
- **Recorded, not gated:** the ember and moss bodies are ΔE00 2.5 apart for a deuteranope (one dark olive). Their runes tell
  them apart.

The source of every board colour named here is `boardMarkPalette.ts` and `elementCardBackPalette.ts`, so a change to one is
measured. Presentation only: no rule changed, and `GAME_RULES_VERSION` is unchanged.

**Found, not fixed (recorded):**

- **The bounty on a turned pickup card:** on a card's face, the spotlight's bounty ring and the pickup disc sit together in the
  lower-right corner, both `#5ee0c8`. The disc is wider than the ring and covers it. A back never shows a pickup, so this
  happens only face up.
- **Far cards on very large decks** (the distant-card atlas, `paintDistantCard`): these show only the element back, the
  pickup dot once the card is face up (gated above) and the status marks. Ward, bounty, anchor, pin and seen marks are not
  drawn there at all.
- **Pin and seen marks against the aim rings:** the pin mark's disc touches the upper-right corner where a peek or sticky
  ring sits, as the seen mark's disc already touches the upper-left one. The ring's inner edge can go under the disc while
  the player aims.

**In the browser** (`e2e/colour-clarity.spec.ts`; a capture, not a gate):

- **Setup:** headless Chromium on the RTX 3090 (the spec logs the renderer: `D3D12 (NVIDIA GeForce RTX 3090)`, not
  SwiftShader). It boots the hall's spotlight, anchor and element-kin rooms, in default and High Contrast, at 1280x800. The
  spotlight room is also shot at 390x844 at DPR 3. Before the captures the spotlight board is given two pinned cards and
  two seen cards.
- **Captures:** each scene is captured under Chromium's own vision emulation (none, protanopia, deuteranopia, tritanopia,
  achromatopsia). The spec checks that the emulation reaches the WebGL canvas.
- **What the frames show:**
  - The elements stay apart by rune in full greyscale.
  - Under deuteranopia and protanopia the ember and moss bodies merge, as measured.
  - The ward's triangle, the anchor's square, the pin and the seen tick all read without colour, on the phone too. There
    the ward is about 8 CSS px (25 device px), small but legible.
- **Not captured, so held by the unit gate alone:**
  - the match and miss rims, which resolve between frames;
  - the clump read;
  - the pickups' face rings, since a face-down card shows no pickup.

Frames: `D:\agent-work\memory-dungeon\2026-12-10-colour\` (outside the repo).

Unverified: Replicat's Android price, whether Replicat's XP gives power or only paces unlocks, and Fliptrail's release date.

## Boss counters (2026-12-10)

Replicat's review says a boss can hard-counter a build by chance. Does any of our act bosses end runs disproportionately for
players holding a particular relic? It was measured with `yarn soak --boss-counters` (`scripts/soak-boss-counters.ts`).

**Method**
- Players: `average`, `informed-average` and `informed-careful`, with the store on (each with its own buyer).
- Seeds: 400 a player on each of two seed bases, 31337 and 1000003 (step 7919, no seed shared). The cap is 40 floors and the
  rules are 120.
- Boss floors: levels 16 (the Keeper of Halls), 26 (the Cartographer) and 40 (the Warden).
- Relics: read as held when the boss floor opened, after the stop before it.
- Contrast: for every relic held by 30 or more arrivals, and not held by 30 or more, the death rate on the boss floor with and
  without it. The difference is stratified by player (Mantel-Haenszel), because the players differ in both skill and what they
  buy. It has a 95% interval (Agresti-Caffo variances).
- Control: the same contrast on the three ordinary floors before the boss. A relic whose holders die more everywhere is a weak
  build, not a boss counter.
- Flags: `boss` means the interval lies above zero on both bases. `counter` means the excess over the control does too.
- Censoring: in 2,400 runs none stopped before floor 40 on the action budget or a stall, so no arrival was censored. Every run
  opened its floors in order, and no invariant was violated.

**Per boss, both bases (31337 / 1000003)**

| Boss | Reached (of 1200) | Died there | Death rate | Death rate, 3 floors before | Relics over the arm minimum |
|---|---|---|---|---|---|
| 16 Keeper of Halls | 756 / 713 | 62 / 49 | 8% / 7% | 4% / 4% | 22 |
| 26 Cartographer | 297 / 279 | 25 / 17 | 8% / 6% | 8% / 8% | 15 |
| 40 Warden | 138 / 123 | 77 / 74 | 56% / 60% | 5% / 5% | 5 |

By player, the bosses that stand out are these:
- The Keeper kills 16-18% of informed-average arrivals, against 5% on the floors before it. For the others it matches the
  floors before.
- The Cartographer kills 29-37% of informed-average arrivals, against 17-18% before it.
- The Warden kills 57-58% of informed-careful arrivals, against 4% before it. Almost every Warden arrival is informed-careful.
  Only 5-7 informed-average and 3-6 average runs reach it.

**Flagged counters: none.** No relic's boss interval lies above zero on both bases, so none is `boss` and none is `counter`.
- Four contrasts are significant on one base only:
  - Moss Heart at the Keeper, -6.7 points on 31337 but +2.4 on 1000003;
  - the Compass Needle at the Keeper, -4.8 and -4.4 (holders die *less*);
  - the Cartographer's Pin at the Keeper, -4.8 on 1000003;
  - the Gambler's Purse at the Cartographer, -6.0 on 1000003.

  All four run toward survival, not death. They are what about 80 contrasts on two bases produce by chance.
- The 40-seed pilot's one flag (the Jeweler's Loupe at the Keeper, n = 16) did not replicate: +2.4 and -1.4 points at
  n = 115 and 122.

**What it cannot see.** The interval's half-width is the difference found only half the time; to find it four times in five takes
about 1.4 times that on one base, and more when both bases must agree.
- Keeper: about 5 points for the common relics (100-280 holders), so a counter of about 7 points would show. For the 30-40-holder
  relics (Interest Coin, the Gilded Chain, the Lead Apron, the Stasis Anchor) it is about 10, so about 14.
- Cartographer: 6-10 points, so about 8-14.
- Warden: about 17 points, so a counter under about **25 points** would pass unseen.
- Only five relics clear the minimum there: Deep Pockets, the Frenzy Dial, the Gravedigger's Spade, the Mend Thread and Moss
  Heart.
- The one to watch is **Deep Pockets at the Warden**: +8.1 [-8.7, 24.8] and +16.4 [-1.8, 34.5] points. Its holders died at 59%
  and 68%, against 52% and 49% for the rest, and it is no worse on the floors before (+0.6, -0.6).
- That is positive on both bases but significant on neither, so no rule was changed. Pooled over both bases (strata of player
  and base) it is +11.9 [-0.4, 24.2], still reaching zero. Settling it needs informed-careful runs
  reaching floor 40 in the thousands, or a paired gift run (`soakRun`'s `giftRelic`, the same seeds with and without it)
  compared on the Warden floor.
- Moss Heart runs the other way at the Warden: -7.7 and -16.6 points, pooled -11.9 [-23.5, -0.3]. Neither moves on the floors
  before.
- One possible reading, not yet tested, is substitution. The planned buyer ranks lives relics first, and at the Warden 46% of
  Deep Pockets holders also hold Moss Heart, against 53% of the rest. That overlap is too small to explain the whole gap alone.
  Deep Pockets raises the cap, and Warden arrivals come in with full banks, so it buys little there. The paired gift run would
  settle it.

**Reading.** The Replicat-style risk, a boss that ends a run because of what the player happened to buy, does not show in our
bosses at this sample. The real boss risk is different: **in the soak players' hands the Warden is a wall for every build.**
- Over half of the runs that reach it die there, about twelve times the rate of the floors before it, whatever relics they hold.
- Six informed-careful Warden deaths were replayed. Each came in with a full bank (7-8, at the cap) and paid 8-10 misses. The
  board was dealt again up to three times, and no run felled the Warden, because these players never hold a release of twelve
  (`wardensFelled` 0).
- So the wall is partly the soak players' own play: a player who holds for the felling release meets a different Warden.
  `gate:warden-reach` measures reaching the Warden, not beating it.
- The owner's bar for reaching the Warden is `gate:warden-reach` (CLAUDE.md, "Runs are punishing, and an average run reaches
  the Warden"). Whether the Warden should also be beaten that rarely is a design question, not a counter.
- Second: the Keeper and the Cartographer weigh most on the informed-average player.

Re-run: `yarn soak --boss-counters --seeds=400 --jobs=6 [--json=out.json]`. It takes about 24 minutes on 6 cores.
