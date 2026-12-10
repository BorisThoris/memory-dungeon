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
| Declaring Steam's accessibility categories (no timed input, colour alternatives, adjustable difficulty) | Owner (Steamworks) | We qualify for each; tick them when the store page is set up |
| Cognitive accessibility: P&P's "ableist" review, weak-memory players struggling in Replicat | Store copy | Say on the store page that Calm and the seen-mark assist exist. A real VoiceOver/NVDA run needs a person |
| Difficulty that removes study time (P&P) | Guideline | Depth 1's short study (x0.75) is milder; don't stack further study cuts up the Depths |
| Bosses that hard-counter a build (Replicat) | Code (measure) | Measured by the soak: loss share per act boss by relic set (2026-12-10 agent) |
| Unwinnable boards and colour clarity (FLIP's patches) | Code (checked) | The soak's "a way left to finish" invariant covers the first. Colour: measured and gated (`colourClarity.test.ts`); three colour-only cues failed and now have a shape or a stronger value (§4) |
| Run length once a build is solved (Replicat) | People | Ask in the ST-8 playtests whether late floors still pose new decisions |
| A daily challenge | Owner | **Correction:** Fliptrail (unreleased) has one, so "none of the field has a daily" no longer holds and our seed lead is contested |
| Starting decks, mobile, persistent progression | Owner | Unchanged from the 2026-12-08 doc; Bardcard adds evidence that premium memory roguelites sell on iOS |
| Content depth and achievements (Memoria's complaint) | Lead | We have 31 achievements, 27 relics and 20 Depths |
| Launch visibility (Phantacall: 0 reviews after launch) | People | Replicat used fests, a bundle and crossovers |

## 4. Colour clarity (2026-12-10)

**What ships.** There is no colour-blind palette switch. The game is meant to work without one: every element has a rune,
and the trait colours were already gated. The two palettes are the default and **High Contrast**. High Contrast changes
only the interface's secondary text and rules; the WebGL board is the same in both. So every board colour was checked
once, and the HUD text was checked under both palettes.

**Where colour carries meaning.** The full inventory, with what else carries each meaning:

- **Element backs:** the rune (triangle, wave, flower, diamond) carries the element.
- **Trait marks:** pips and bars, plus their colour.
- **Trait lanes:** each has a pattern (cross, bars, pair, pip).
- **Route tiers:** each has a glyph and a pip count.
- **Card status marks** (frost, fuse, vine, lock): drawn shape-first.
- **Seen mark:** a tick.
- **Match/miss rim:** red/green. A match then leaves the board, a miss turns back, and the board shakes.
- **The HUD:** every state also appears as a number or a word.
- **Colour only** (the failures, before this change):
  - the small rings in the upper-left corner of a card back: spotlight ward, n-back anchor, clump read and its next
    card, meteor-shard and Curio pickups. All were the same ring in the same place;
  - a pinned face-down card, shown only by a whole-card tint;
  - the three pickup kinds as dots on distant cards.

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
  - 12 sits under the already-gated trait palette (worst 21.0) and above every colour-only pair that failed (3.2 to 9.7).
- **A shape already carries it:** ΔE00 ≥ 3, and the test checks that the shapes really differ (unique runes, lane patterns
  and route glyphs).
- **Contrast** (WCAG 2.2): text 4.5:1; marks a player must see 3:1. HUD panels are measured over the darkest room and over
  50% grey. The edition number on a card face is measured over white too.

**Failures found, and the fixes:**

| What | Measured before | Fix | After |
|---|---|---|---|
| Upper-left rings: anchor vs clump, ward vs shard | ΔE00 3.2 (tritan), 9.4 (deutan), 9.7 (normal) | The ward is now a triangle pointing down (so it does not echo the ember rune's upward triangle) and the anchor a square (`getSharedWardTriangleGeometry`, `getSharedAnchorSquareGeometry`). Clump and the pickups keep the round ring | Remaining round rings: worst 12.6 (clump vs shard, protan) |
| Pinned face-down card: tint only | ΔE00 2.9 on the ember back | A pin mark (head and point, light on a dark disc) in the back's upper-right corner (`PinnedCardMark.tsx`); the tint stays | Shape; 4.5:1 or better on its plate |
| Clump read's next card (34% opacity) | 2.1:1 to 2.4:1 against the backs | 55% opacity | ≥ 3.2:1; still ΔE00 ≥ 15 from the read itself |
| Sticky-fingers ring `#c65a28` | 2.1:1 on the bone back | `#ec8048` (the padlock is unchanged) | ≥ 3.2:1 |

**Passed with no change:**

- **Pickup dots** on distant cards: worst ΔE00 16.2 (glint vs Curio, deutan).
- **Trait colours:** 21.0.
- **Lane colours:** 10.9 (tritan); a pattern backs them.
- **Match vs miss rim:** 19.1 (deutan). Match vs Gambit: 6.2 (tritan).
- **Rune light:** 4.6 (ember vs moss, deutan).
- **HUD text** at 4.5:1 and the miss red at 4.5:1 or better in both palettes. Subtle text is 3:1 by default and 4.5:1 under
  High Contrast.
- **Recorded, not gated:** the ember and moss bodies are ΔE00 2.5 apart for a deuteranope (one dark olive). Their runes tell
  them apart.

The source of every board colour named here is `boardMarkPalette.ts` and `elementCardBackPalette.ts`, so a change to one is
measured. Presentation only: no rule changed, and `GAME_RULES_VERSION` is unchanged.

**In the browser** (`e2e/colour-clarity.spec.ts`; a capture, not a gate):

- **Setup:** headless Chromium on the RTX 3090 (the spec logs the renderer: `D3D12 (NVIDIA GeForce RTX 3090)`, not
  SwiftShader). It boots the hall's spotlight, anchor and element-kin rooms and a clumped board, in default and High
  Contrast, at 1280x800, with the spotlight room also at 390x844. Before the captures the board is given pinned and seen
  cards.
- **Captures:** each scene is captured under Chromium's own vision emulation (none, protanopia, deuteranopia, tritanopia,
  achromatopsia). The spec checks that the emulation reaches the WebGL canvas.
- **What the frames show:**
  - The elements stay apart by rune in full greyscale.
  - Under deuteranopia and protanopia the ember and moss bodies merge, as measured.
  - The ward's triangle, the anchor's square, the pin and the seen tick all read without colour.
- **Not captured:**
  - The miss rim: the resolve finished before the frame.
  - The pickups' rings and the clump read: dressing the state did not show them. The unit gate covers their colours.
- **Leftover:** on a 390-wide phone the corner marks are about 3 px across. That holds for the old rings too, and it is a
  size problem more than a colour one; enlarging them is a separate change.

Frames: `D:\agent-work\memory-dungeon\2026-12-10-colour\` (outside the repo).

Unverified: Replicat's Android price, whether Replicat's XP gives power or only paces unlocks, and Fliptrail's release date.
