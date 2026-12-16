# The store and the traits: diagnosis and redesign (2026-11-27)

The owner, 2026-11-27: "Weak points are store/traits. Card flipping matching mechanism and combos feel
solid." This file says why the store and the traits are weak, measured in the code, the soak and the
screen, and what to change. It keeps the owner's standing decisions (`CLAUDE.md`): the store is a
**stop** on the floor-clear beat every third floor, continued with Descend, not a menu screen or a door;
bombs, misses, peeks and shuffles stay; runs are punishing and an average run reaches the Warden. The
market evidence is in `MARKET_REVIEW_2026-11-27.md`; the owner then asked for the plan to rest on research into
what players actually like, which is in `PLAYER_RESEARCH_2026-11-27.md` (peer-reviewed studies and industry data,
each marked for strength). Rules R1-R15 below refer to that file.

## The finding that reframes the store: it does not change how far a run goes

Asked "is the store actually impactful?", the soak was run on the same 60 seeds with the store switched off:

| Store setting | Careful: mean floors (reach 24) | Average | Planned |
|---|---|---|---|
| Normal, about 20-40 purchases a run | 21.5 (30%) | 12.0 (3%) | 17.3 (13%) |
| **No store at all** | **21.3 (27%)** | **12.0 (2%)** | **18.1 (8%)** |
| Relics only | 19.1 (25%) | 12.7 (7%) | 18.6 (18%) |
| Extra lives only | 20.8 (28%) | 11.6 (0%) | 17.6 (10%) |

Within noise, a run without the store gets exactly as far. The relics mostly multiply score; a run ends when
the miss bank empties, and score does not touch the miss bank. In Balatro score *is* the gate (beat the blind or
lose), so a score multiplier is a survival item there; here it is not. The soak players cannot show what
information items are worth, since they miss at a fixed rate whatever a peek or a lit card showed them.

**Why bought lives do not add depth (measured the same day, 40 seeds per player).** Players open nearly every
floor with the miss bank at its cap: the careful player's bank at a floor's start averages 5.9 against a cap of
5.9 on floors 9-16, the average player's 5.4-5.8 against 5.8-6.0. A run ends on one spike floor whose misses
run past the cap: careful runs die on floors averaging 21 pairs after spending 5.9 misses there, average runs on
17 pairs after 5.2, with caps of 6.0 and 5.5. So a life bought at a stop mostly lands on a full bank. A relic adds
depth only by giving a life back **within** a floor, raising the cap, making a miss cost nothing, or showing
cards so the player misses less. Rules 109 is built on that (`src/shared/relic-design-rules.ts`).

**ST-0 result (rules 109, 2026-11-27).** The soak gained informed players that remember what they saw (study,
flips, peeks, lit and shown cards; calibrated so that with the store off they reach today's depths) and a fixed
buyer, and `yarn soak --ablate-store` now reports the paired per-seed difference. Rules 109 recast the Hearts and
the Frenzy Dial to act on lives, mistakes and knowledge, added Second Wind, and gave the stop a hidden mercy life
(R11). On 200 paired seeds to floor 60:

| Player | Store on minus store off, rules 108 (measured before the Spiral soak fix below) | Rules 109 |
|---|---|---|
| informed-average | +2.45 floors [1.71, 3.22] | **+4.15 [3.31, 5.05]**, median +3, better on 125 seeds, worse on 28 |
| informed-careful | +4.91 [3.37, 6.48] | **+7.73 [5.99, 9.45]** |

The step-0 bar (at least 3 floors for the average player) is met. Two things the new soak exposed were fixed on the
way: a softlock where a board cleared with a Sleeper that had nowhere to wake went on with nothing face down, and a
soak gap that stopped Spiral floors with a Hold in hand (it had cut off up to 40% of careful runs). Still to come:
gold is 5-230x the median relic price at a stop (ST-2), and the score relics are picked least (Glass Crown 36%,
Minted Halo 48% of the stops they were affordable at), as R2 expected.

The research agrees on what this means: enjoyment and continued play follow felt competence and the sense that
your actions change the game (Ryan, Rigby & Przybylski 2006; Klimmt et al. 2007; Peng et al. 2012), and optional
score-only rewards have the weakest case of any reward, with one large A/B study finding they *reduced* play
(Andersen et al. 2011). So the first job is not cheaper prices or more relics; it is **items that change what
decides the run** (R1, R2). Pricing (below) matters only once the items matter.

The alternative, the owner's call: make score a gate (a floor or boss demands a score, or score converts into
lives), so the existing multiplier relics become survival items. That changes the game's win condition, which
the owner has not asked for; this plan takes the first route and lists this as an option.

## What the store is today (rules 108)

- **Shelf** (`run-store-rules.ts` `rollStoreStock`, rules 100+): a miss, a peek and a bomb always; three relics
  drawn from the seed out of twelve (four camp relics that rank up to 3, eight "relics that grow"). A fusion row
  when two growing relics are held (20 gold), and an evolution row when a blueprint and two rank-3 camp relics
  are held (30 gold).
- **Relics** (`run-relic-rules.ts`, `snowball-relic-rules.ts`): four slots. The growing relics are
  multipliers on every match's score: four Hearts (+3% per match of one element, the same relic in four
  colours), the Minted Halo (+2% per gold held), the Frenzy Dial (+5% per Flurry grab), the Glass Crown (+25% per
  clean floor in a row) and the Interest Coin. The four camp relics are the only ones that touch the memory verb:
  Long Look (+1 s study), Tallow Candle (lights neighbours), Deep Pockets (+1 life cap), Gilded Chain (gold per
  fifth link).
- **Upgrade paths**: four at once. Camp ranks (1-3), blueprints into evolutions (`relic-evolution-rules.ts`),
  fusions and awakenings (`snowball-relic-rules.ts`).
- **Income**: a floor clear pays 2 + 0-3 by rung + up to 3 under par (`floorClearGold`), then **multiplied by the
  whole relic build** from rules 101 (`buildPaidGold`). The combo pays 1 gold per rung climbed (rules 106).
- **Traits** (`tile-trait-rules.ts`): four left of nine. Echo (clean match +1 peek), Heavy (+35 score, a miss
  costs one more), Conduit (scores nearby traits), Stasis (locks a nearby trait tile for a turn). Drawn as small
  pip/bar rails on hidden tiles. No relic, store item or goal refers to them; `trait-opportunities.ts` says the
  trait build reward rows "went with the relic layer".

## What is wrong, with evidence

### Measured: the soak (40 seeds x 60 floors per player, `main` ae77906e, 2026-11-27)

Per run (median, with p90 and the poorest run), from the same seeds:

| Player | Floors cleared, median (p90) | Gold earned per floor, median (p90; poorest run) | Combo's share of gold, median | Runs that bought 4+ relics | Stops reached, median | Peak build multiplier, median (p90) |
|---|---|---|---|---|---|---|
| careful | 17 (36) | **105** (680; 31) | 2.8% | 40 / 40 | 5 | x11 (x104) |
| planned | 16 (24) | 81 (280; 22) | 3.1% | 39 / 40 | 5 | x11 (x76) |
| banker | 16 (23) | 67 (252; 12) | 3.8% | 38 / 40 | 5 | x11 (x101) |
| average | 14 (19) | 45 (135; 12) | 5.7% | 31 / 40 | 4 | x3.6 (x30) |

Pooled over all runs (dominated by the few deep runs): careful 238 gold a floor, peak multiplier x312; planned
x1,301; sloppy 20 gold a floor over 2 floors a run. 0 invariant violations. The soak players never try an
evolution (no code path in `run-soak.ts` buys one), so evolutions are **unmeasured**, not proven dead. The soak
does not record gold held at each stop or the stop at which the fourth relic was bought; ST-1 adds both.

1. **The economy runs away.** Prices are fixed at 3-30 gold. The median average-player run earns about 45 gold a
   floor (about 135 between stops) and the median careful run about 105 (about 315), so even the poorest runs
   (about 12 a floor) can afford a relic at every stop, and the good ones cannot spend what they earn: the build
   multiplier multiplies the clear's gold too (rules 101). The playtest shows it on screen: its sloppy player
   (`e2e/playtest.spec.ts`, run 2026-11-27) opened the first stop, floor 3, with 41 gold against a shelf priced
   3-9. **A store whose prices never bind has no decisions.** The leaders avoid
   it on purpose: Slay the Spire 2 took gold-generating relics out of its shop (market review §4, "Don't").
2. **A run sees few relic decisions.** The median soak run reaches four or five stops, and almost every run fills
   its four slots before it ends, so a run makes four relic choices from twelve-relic shelves of three, with
   no sell, no reroll, no lock and no rarity. After the slots fill, the shelf sells only consumables and ranks.
3. **The relics do not change how a player flips.** Eight of twelve are percentage multipliers on score, and four
   of those are one relic in four colours. A player cannot feel "+3% per Ember match"; they can feel "the
   first card I flip each floor stays marked". Stat-stick items and samey runs are among the most
   common complaints about comparable games (market review G2, G4), and the 99% memory roguelike on Steam
   (Replicat) is praised for items that change how a board is approached.
4. **The combo, the part that is solid, barely feeds the store.** About 3-6% of a median run's gold comes from
   the combo. The
   `back-to-the-base` dogma 5 ("rewards must be spendable", combo -> gold -> items) is in the rules but
   not in the numbers.
5. **Too many upgrade paths, each with its own words.** Ranks, blueprints and evolutions, fusions, awakenings,
   plus Curios and the essence/focus/bottle shelf of older rules. The stop shows three of them at once (Fuse,
   Build your run, Need help now). Each is fine alone; together they are bookkeeping.
6. **Traits are noise, not decisions.** Four small effects with no build hook. A player has no reason to
   remember "two dots" over "three bars" except the Codex. In a memory game, a trait that is not worth
   remembering is a cost, not content.
7. **The stop looks like a form.** Capture 2026-11-27 (`fuse-stop` room): three rows of identical text panels,
   small glyphs, "Buy · 8 gold" buttons, verbs that differ for no reason ("Unlock" vs "Buy"), no item art, no
   rarity frames, no tactile purchase. Compare Balatro's shop, where jokers are cards you pick up. Escape
   descends straight away, so one key press throws away a stop.
8. **Code debt.** The store and relic modules branch on rules 54, 58, 61, 76, 77, 100, 101, 102 and 103 so older
   replays still stock their old shelves. Every new store rule pays that tax in tests.

## The redesign (recommended: "items that decide the run")

Each change below works on the stop and the relics; none adds a new system. Each ships behind a new rules
version with a hall room, a soak counter and an invariant, the way the repo already ships rules.

### 0. Every relic acts on what ends runs, and the player sees it (R1-R6)

The checklist each relic must pass before it is built:

- It changes **lives, mistakes, or what the player knows** (R1); pure score relics are at most a fifth of the pool,
  kept as rare greed pieces (R2).
- Its effect is **fixed**, not a chance roll ("the first miss each floor costs nothing", not "20% chance to save a
  life"); randomness lives in what the shelf offers (R3).
- Its text is **one clause** on the first shelves; build-around relics come at higher rarity (R4).
- The **board shows it firing**, sized to what it did, so the player never has to count for it (R5, R6). With four
  slots, a player never tracks more than four.
- It **pays back within a floor or two** (R9).
- Death says which tool or relic would have saved the run (R12), so the store is remembered at the moment it
  mattered.

Acceptance for the whole step (R1): re-run the store ablation; **store-on beats store-off by at least 3 floors in
median depth for the average player**, and the soak gets a player that uses what peeks reveal, so information
relics can show their value.

### 1. Make gold scarce again (fixes 1, 4; after step 0, since a price only matters once the item does)

- Cap the build multiplier's effect on gold (for example `1 + log2(multiplier)`), or make it multiply **score
  only** by retiring `buildPaidGold` (rules 101). The median run is already unconstrained before the multiplier
  grows large, so the cap alone will not be enough without the price and income changes below. Pick by soak,
  not by taste.
- **The combo is the main income**: gold for each rung climbed, plus a clear bonus by the best rung reached on the
  floor. Target: 40-60% of a careful run's gold comes from the combo. Then the solid part pays for the weak part.
- **Interest becomes a visible rule of the stop**, not a relic: 1 gold per 5 held at the stop, capped (Balatro's
  interest is the most-copied shop rule for a reason; it makes saving a choice).
- **Prices scale by act.** Acceptance (soak, careful and average players): at every stop the gold held is
  **1.0-2.0x the median relic price** in every act, and no player ends a run with more than about 2 stops' worth
  of unspent gold.

### 2. Give every stop a real choice (fixes 2)

- **Reroll**: 2 gold, +1 per reroll at this stop. **Sell**: half price, frees the slot, keeps nothing.
  These answer the most common complaint about comparable games, bad offers deciding the run (market review G1).
  **Hold** one shelf item to the next stop (call it something other than Lock, since the run already has
  Pin and Hold).
- Shelf: three relics drawn by **rarity** (common, uncommon, rare; roughly 70/25/5, rising by act), never a relic
  already held, and **at least one that works with something the player holds** (a tag match), the "bounded
  synergy" rule `docs/gameplay-depth/03-mutators-as-spine-relics-as-build.md` already argued for.
- Slots stay at four (it makes the build a plan, the Vampire Survivors finding the repo already cites); with
  Sell, a full build is a decision, not a dead end.
- **Thinning**, kept in play: a shelf item at an escalating price that the player spends on the board, for
  example a *Sweep* charge that clears one face-down pair of a chosen trait the moment it is pressed (a bomb that
  needs no flip). Slay the Spire's card removal, translated: in a memory game a cleaner board is less to remember,
  so this is the most meaningful buy the genre has (market review D2). A version that deals the coming floors
  with fewer pairs or traits would be a generation swap, which the owner rejected (`CLAUDE.md`, mutators); it is
  listed only as the owner's call.
- **Show what is next before the stop**: the coming floors' mutator, realm and any boss, so a buy is preparation
  (market review D6). The run already knows its schedule (`floor-mutator-schedule.ts`).
- Guard against **bypass** (market review G8): information relics and peeks together must not let a stocked
  player clear floors without remembering. Count it in the soak (pairs matched without a prior sighting).

### 3. Relics that change the flip (fixes 3)

Rewrite the pool so most relics act on one of the memory game's own decisions: **what you know** (information),
**where you flip** (position), **when you bank** (risk, through the combo and the cash-in prototype) and
**how you recover** (the miss bank). Rules for every relic: one trigger, one effect, a number a player can read,
and the board shows it working. Target **30-40 relics at launch** (Balatro shipped 150 jokers and Luck be a
Landlord about 170 symbols and items; this game's slot count and run length need fewer, but twelve is too
thin for the replay a $10 roguelite is judged on; the leaders' pool sizes are from memory, unverified).

Sketches to prove in the test hall before any is built (names are placeholders):

- Information: *Chalk Mark* (the first card flipped each floor stays marked with its element); *Echo Bell* (an Echo
  match shows one random hidden card for a beat); *Tallow Candle* and *Long Look* stay.
- Position: *Cartographer's Pin* (a match at the board's edge lights the opposite edge's card); *Heavy Hand*
  (Heavy pairs pay gold, and their extra miss cost is waived at Fever).
- Risk: *Gambler's Purse* (a combo banked past Sharp grants a life, a combo broken past Sharp costs one), the
  cash-in prototype (`tasks/back-to-the-base/01-cash-in.md`, `?combo2=1`) as relic text, not a default rule.
  Players take a gamble at about even odds only half the time and need 3:1 to 4:1 before most accept
  (Tomé et al. 2020, R10), so the win side must be priced well above the loss side, and the offer belongs on a
  streak, when players take more risk (R10).
- Recovery: *Deep Pockets* stays; *Second Wind* (the first miss each floor at Fever costs nothing, once a floor).
- Elements: the four Hearts become four **different** relics, each tied to its element's reaction on the board
  (Ember lights, Tide moves, Moss binds, Bone reveals), instead of four copies of +3%.
- Keep a few pure multipliers (the Halo, the Crown) as the rare "greed" pieces, not as most of the pool.

### 4. Traits become the build's suits (fixes 6)

Balatro's jokers read suits and hands; that is what makes a playing card worth noticing. Here, the relics read
**traits**: about a third of the pool keys on Echo, Heavy, Conduit or Stasis ("Heavy pairs pay 2 gold", "a Conduit
match counts as two combo links", "Stasis locks also hold a card face-up for a turn"). Then a trait mark is
worth remembering, because the player's build pays for it.

- The stop can sell an **inscription** charge, spent in play: mark a face-down pair you have already seen with the
  trait your build pays for (a build-shaping buy that costs no slot, and rewards remembering where that pair
  is). Dealing the next floor with more of one trait would be a generation swap the owner rejected; it is the
  owner's call, not part of this plan.
- Trait marks grow to read at 7 inches (`STEAM_READINESS.md` already flags this for the Deck); test them in the
  1280x800 fit contract.
- Keep four traits. Adding traits is not the fix; giving the four a reason is.

### 5. One upgrade path a player can name (fixes 5, 8)

- Keep **awakening** (automatic, shown on the clear, says what happened) and **fusion** (a deliberate buy).
- Fold camp **ranks** into rarity (a rare Long Look is the rank-3 one) and retire **blueprints/evolutions**: six
  recipes gated on two rank-3 camp relics, a boss-door blueprint and 30 gold, never exercised by the soak.
  Measure them first (add a soak player that tries them); retire them if a careful run reaches one in fewer than
  one run in five.
- Freeze the legacy shelves: older rules keep their branches for replays, but the new rules version is the one
  every new run uses, and new code does not extend the old branches.

### 6. The stop looks like a shop (fixes 7)

- Relics as **objects with art** (the local Z-Image/SDXL pipeline; disclose it, `STEAM_RELEASE_PLAN` SR-B6),
  rarity frames by colour and shape (colour-blind safe, as the trait palette already is), a price tag, a
  physical purchase (it flies to the build rail).
- A **synergy highlight**: an offer that works with a held relic or trait says so ("with your Cinder Heart").
- A **what-if line**: "Last floor this would have paid +240", read from the run's own history.
- One verb per action (Buy, Sell, Reroll, Fuse, Hold), Escape asks before leaving a stop with gold unspent and
  a relic affordable.

## Order of work (each step ships alone, measured by the soak before the next)

| Step | Task | Done when |
|---|---|---|
| ST-0 | Teach the soak to use what a peek and a lit card reveal (a memory model), and make the no-store ablation a standing report (`yarn soak --ablate-store`). Then rewrite the first relics to the step-0 checklist, starting with the four camp relics that already touch play. | The ablation prints store-on vs store-off depth per player; the target gap (3 floors, average player) is met before ST-4 adds content. |
| ST-1 | Add a soak player that tries evolutions; record gold held at each stop, the shelf's prices, and the stop at which the fourth relic was bought. | The report prints gold-at-stop / median price per act, per stop index. |
| ST-2 | Gold scarce: score-only multiplier, combo-led income, stop interest, act pricing (rules bump). | Gold-at-stop/price within 1.0-2.0 every act; `gate:warden-reach` unchanged within its tolerance; combo share 40-60%. |
| ST-3 | Reroll, Sell, Hold one, rarity shelf with one synergy pick (rules bump). | Hall rooms `stop-reroll`, `stop-sell`, `stop-hold`; soak counts each; invariant "gold never negative after reroll". |
| ST-4 | Relic pool rewrite to 30-40, about a third trait-keyed, Hearts made distinct. Prototype each in a hall room first. | Every relic has a hall room walked at two seeds, a census counter, a Codex row; soak pick rates show no relic under 3% or over 25% of picks among the careful and average players; with ~33 relics an even share is ~3%, so the low bar reads as half an even share, 1/(2N) of first purchases with N the relics the rules can shelve (`pickShareLow` in `scripts/soak-relic-value.ts`, which prints N and the threshold). |
| ST-5 | Inscription and Sweep charges at the stop (spent in play); trait marks sized for the Deck. | Fit contract at 1280x800 passes with marks legible; the soak shows trait-keyed relics picked. |
| ST-6 | Upgrade paths folded (ranks into rarity, evolutions measured then kept or retired). | One page in the Codex explains every way a relic grows. |
| ST-7 | The stop's new look: relic art, rarity frames, synergy highlight, what-if line, Escape confirm. | The playtest screenshots of the stop, checked by eye at 1600x900 and 1280x800. |
| ST-8 | Cold playtest (the October plan's six-then-twelve players): "which relic did you build around, and why?", plus the PENS questionnaire (R13) and whether they start another run unprompted. | At least 8 of 12 name a relic and the decision it changed; voluntary replay is the headline number. |

ST-8's headline number is read from each tester's own save, not from memory: the replay record (`src/shared/replay-record.ts`, `playerStats.replayRecord`) counts every finished run the profile records (a test-pace run or a pass-and-play table records none), the ones followed by another run (in the same session, within ten minutes, straight from the results screen) and the median seconds to the next run, and shows "Runs started again" on the Profile's Recent runs tab and on the e2e seam (`window.__memoryDungeonE2e.replayRecord()`).

**ST-8 is runnable without a developer (2026-12-03).** Each recorded run now keeps its relics with rarity, every relic's
triggers by floor and how it ended (`src/shared/playtest-run-log.ts`, `playerStats.playtestRuns`, the last 30 runs), and
Settings > About > Move progress > **Copy playtest report** copies a text plus a JSON block with that and the replay
record (`src/shared/playtest-report.ts`; `e2e/playtest-report.spec.ts` plays a run and checks the report against the
save). The steps, a printable score sheet and how to read the report for R6 and R13 are in
[`PLAYTEST_KIT_RESEARCH_RULES.md`](PLAYTEST_KIT_RESEARCH_RULES.md). What is left is finding the players.

**ST-1 and ST-2 result (rules 111, 2026-11-28, `scarce-gold-rules.ts`).** ST-1's report (`scripts/soak-economy-report.ts`,
printed by `yarn soak` and `--ablate-store`) split the rules-110 gold by source: about 54% came from the board (the
realm's harvests, vine cuts, douses and reactions, about 30 gold a floor), 37-40% from the floor clear, 5% from the
combo; stops opened holding 8-315x the median relic price by act, and the fourth relic was held from the second stop.
The realm's payouts are written into its rules and words ("+2 gold", "2-gold blooms"), so rules 111 leaves them and moves
the rest: the build multiplies score only; each combo rung pays 2 gold and the clear 3 per step of the floor's best rung
(no flat base); every stop pays interest (1 per 5 held, up to 10) and the reworked Interest Coin pays it on every
floor; prices are set against that purse (relics x9, supplies x5 the rules-110 figures) and climb by act (x1, x2, x3.5,
x4, Endless x5). On 200 paired seeds: gold held over the median relic price, by act, 1.04-1.81 for both informed players;
the combo 43-45% of the gold; the fourth relic held from the third stop; store-on minus store-off +4.58 floors
[3.57, 5.62] (average) and +8.91 (careful); stranded runs 0% and 0.5%. Unspent gold at a run's end: median 0.8 and 1.3
stops' worth, p90 2.1 and 2.9 (the careful player, its slots and ranks full, has little left to buy late).

**Where the research rules stand after rules 111 (`main` 47ad806e, 2026-11-28).** Re-measured on the pushed tree after
evolutions moved to rank 2 (a rank now costs nine times what it did; at rank 3 no soak player and no deep-census floor
saw one). `yarn soak --seeds=40 --check`: 0 violations across all eight players. Store ablation, 200 paired seeds:
+4.58 floors [3.56, 5.61] for informed-average, +8.70 [6.82, 10.65] for informed-careful. Relic value on a second seed
base (`--seed-base=777001`), both players pooled: no relic flagged, the depth relics +0.81 (Frenzy Dial) to +2.98
(Tallow Candle) floors, every CI above zero. Still open, for ST-4:
- **R7 per player.** The Frenzy Dial is flagged useless for the average player on both seed bases (+0.16 floors on the
  second): Flurry floors are rare and that player grabs little in them. The Tallow Candle came out dominant for one
  player on the second seed base (+2.81, CI above the next best). R7 holds pooled, not for each player.
- **R9.** The Tide Heart pays back in a median 3 floors (rule: 2); every other relic passes.
- **ST-2's bars.** About half of single stops fall inside 1-2x the median relic price; the careful player ends over the
  "about two stops of unspent gold" bar in 25% of runs. Evolutions stay at a flat 30 gold; they bind by rarity (a
  raging-door blueprint and two relics at rank 2), not by price - ST-6 decides whether they stay.
- **Measured by people, not the soak:** R4 (testers predict a relic from its text), R6 (they notice its chip), R8 (fun
  and power rated apart), R10 (no gamble is on the shelf yet; the design rules hold any future one to 3:1 on a streak),
  R13 (the replay record counts restarts; test-pace runs record none).

**Rules 112, relics on a streak (`relic-streak-rules.ts`, 2026-11-29).** Measured per player on both seed bases
(`yarn soak --relic-value`, 200 seeds; the report now prints R9 per player and an R10 section):
- **Tide Heart.** Every floor 4-8 deals Tide cards (200 of 200); what was rare was the miss (the careful player missed
  on one floor 4 in nine), so a shelf rule could not help. It now forgives a floor's first Tide miss (two before) and
  its first Tide match shows a face-down Tide pair. R9: median 1 floor (average), 2 (careful), on both bases.
  Shown pairs alone measured under a floor with an interval reaching zero; two misses forgiven plus the pair sat at
  the edge of dominant.
- **Frenzy Dial.** Every three matches in a row hold a life above the cap for the floor, up to two; every stop shelves
  it. Average player +1.35 / +1.25 floors (was +0.23 / +0.16).
- **Tallow Candle.** A floor's first three matches, not four: average player +1.47 / +1.41 (was +1.67 / +2.81, dominant
  on the second base).
- **Gambler's Purse (R10).** A floor cleared at Sharp or better holds three more lives above the cap on the next floor;
  a miss at Sharp or better costs a life more (waived, like a Heavy card's second try, when the bank cannot cover it, and
  not charged when another relic forgives the miss); shelved only after a floor cleared without a miss. Counted strictly
  (lives won that a miss then spent, against lives lost) 3.65 to 13 to 1 across players, buyers and seed bases; 7.9 to 40
  to 1 counting every life won. With two lives the strict count was 2.3-2.9 for the average player, so it wins three.
  Taken when offered: planned buyer 26-44%, random 14-26%, value 12-39%. Average player +1.36 / +1.30 floors.
- Per player on both bases no relic is flagged but the Bone Heart for the average player on the default base (+0.55,
  interval touching zero; it was -0.05 at rules 111).

**ST-3 result: rules 113, every stop a real choice (`stop-choice-rules.ts`, 2026-11-29).** Rules-112 soak runs replay
identically (eight players, 12 seeds each, hashed before and after).
- **Rarity shelf.** Three relics drawn common/uncommon/rare at 70/25/5 at the Gate, rising to 65/27/8, 60/28/12,
  55/30/15 and 50/30/20 in Endless; never a held relic (a held relic's ranks are sold beside it instead of taking a
  shelf place). Rare: the Minted Halo and Glass Crown (build-around, R4). Uncommon: the four Hearts, Tallow Candle,
  Second Wind and the Gambler's Purse (first made rare, it was shelved at 30 of 1,011 average-player stops against 130
  at rules 112; uncommon brings it to 64). Common: Deep Pockets, Long Look, Gilded Chain, Interest Coin, Frenzy Dial.
  When the run holds a relic, one of the three shares a tag with it (`RELIC_WORKS_WITH`: camp, element, combo, sight,
  mercy, hoard) whenever any candidate does: 89-98% of stops holding a relic per player (the rest hold only relics with
  no partner left in the pool, such as the Miser's Purse).
- **Reroll** costs the spec's 2 gold, +1 per reroll at the stop, scaled as relic prices were (x9, by act): 18, 27, 36 at
  the Gate. In the soak a first reroll is affordable at every stop for every player, and costs a median 16-21% of the
  purse a stop opens with (a relic: 72-84%). Use is not price-sensitive in the soak (the shoppers decide by die, the
  planned buyer by rule), so the price is argued from the purse, not tuned.
- **Sell** pays half the gold paid for the relic and its ranks (`relicPaid`), never half the current act's price; the
  slot frees, the ranks and an awakening go. A Deep Pockets sell-and-rebuy costs more than the shelf's first life.
- **Set aside** one shelf relic: it takes one of the next stop's three places and says so; a reroll keeps it.
- Measured (`yarn soak --seeds=40 --check`: 0 violations, eight players). Share of stops where each choice was used,
  `yarn soak` default seeds: informed-average rerolled 5.7%, sold 23.1%, set aside 77.8%; informed-careful 3.1%, 27.5%,
  85.6%; the shopping players rerolled 33-38% and sold 3-11% of stops. Set-aside is free, so it is used at most stops; a
  set-aside relic was bought at the next stop 12-33% of the time.
- Store ablation, 200 paired seeds: informed-average **+4.14 floors [3.22, 5.08]** (rules 112: +3.46 [2.60, 4.32]),
  informed-careful +9.50 [7.65, 11.32] (+9.03). Unspent gold at a run's end fell to a median 0.66 and 0.88 stops' worth
  (0.85 and 1.27; careful p90 2.93 to 1.55, runs over two stops' worth 26% to 3%). Not split: part of the gain is ranks
  always on sale beside a held relic (Deep Pockets purchases, ranks included, 134 to 282 for the average player), part
  the choices.
- `gate:warden-reach` passes (it plays without items, so only the bump's reseed moves it: median floor 40 at 10% and 15%
  misses, "warden cleared/fell" 98/0 and 68/6 at rules 113 against 95/0 and 74/3 at 112). Relic value (R7, store off, both seed bases): the bump alone reseeds every board,
  and the R7 tables of the bump-only tree and of rules 113 are identical row for row, so ST-3 adds no flag. The reseed
  does: on the default base the careful player's Tallow Candle, Long Look, Bone and Cinder Hearts now have intervals
  touching zero (gains +1.1 to +1.5); on `--seed-base=777001` the Tallow Candle and Bone Heart (average) and the Bone
  Heart and Long Look (careful). No relic is dominant anywhere. ST-4's pool rewrite should take these up.
  Flags that appear and vanish with a reseed mean 200 seeds sit at the noise floor for gains whose interval nears
  zero, so the rules-112 "no flag per player" was partly luck: rerun a flagged relic with `--relics=` at more seeds
  before tuning it. The Bone Heart has been flagged or borderline at 111, 112 and 113; treat it as real. The Tallow
  Candle went from dominant (rules 111) to flagged useless after the cut from four matches to three, which may be an
  overshoot.
- R9 and R10 at rules 113 (`--relic-value`, both seed bases): every relic pays back within two floors for both players
  (Tide Heart median 1 floor average, 2 careful); the Gambler's Purse wins at least 3.52 lives that a miss then spent
  per life it cost (gifted, average player; 7.5:1 counting every life won), and is taken at 50-55% of the planned
  buyer's streak stops.

**ST-4 result: rules 114, the relic pool (`relic-pool-rules.ts`, 2026-11-30).** Twenty relics built (eighteen new, the
Cinder and Bone Hearts reworked), each walked in a hall room; nine ship, eleven are held back.
- **Nine ship:** Lead Apron, Conduit Coil, Stasis Anchor (trait); the Cinder and Bone Hearts, Cartographer's Pin
  (board); Hot Streak, Blood Price, Mend Thread (risk). **Held back** (code kept, not offered, their hall rooms out of
  the hall until they ship): Heavy Mallet, Conduit Lens, Stasis Seal, Echo Bell, Echo Drum, Chalk Mark, Whisper Coin,
  Spyglass, Cornerstone, Keystone, Clean Sweep: measured useless or negative by the R7 flags, or diluting the store's
  gain. Store ablations, 200 paired seeds (store on minus off, floors; seed bases 31337 / 1000003):

  | Player | bump only | all 20 ready | the 9 shipped |
  |---|---|---|---|
  | informed-average | +4.63 / +4.55 | +3.04 / +3.36 | +4.10 / +4.98 |
  | informed-careful | +10.75 / +9.61 | +8.36 / +6.48 | +10.36 / +8.27 |
  | average | +2.06 / +2.43 | +0.70 / +1.04 | +1.43 / +2.17 |
  | careful | +5.42 / +5.59 | +2.33 / +1.58 | +4.30 / +2.56 |

  Bump only: at base 31337 the seam tree, at 1000003 every ready list emptied. Every relic ready dilutes the store for
  every player; the nine bring it back near the bump. Measured before the Mend Thread fix below.
- **Departures from the roster:** Chalk Mark shows the card's face, not its element; the Bone Heart fires on the first
  Bone card turned each floor; the Cornerstone pays 2 gold; "for a beat" became "until your next flip"; Hot Streak's
  loss is 3 gold (measured win:loss about 4.4:1 average, 9-10:1 careful); the Mend Thread arms after one miss; Blood
  Price pays on a miss that breaks the combo, once a floor.
- **Mend Thread** no longer counts a miss another relic forgave (Second Wind, the Tide Heart, a held life), so a free
  miss and a match cannot bank a life.
- **Gating.** `RELIC_POOL_READY` is not version-gated: a test freezes the rules-114 set at these nine, and a relic
  readied later needs a rules-version gate of its own.
- **ST-4's 30-40 is not met at launch:** 9 of 20 ship, so the shelf's pool is 21 relics (`storeRelicPool`, the N the
  relic-value report prints). The pick-share low bar reads as under 1/(2N) of first purchases: 2.38%.
- **The nine, measured after the Mend Thread fix** (`yarn soak --relic-value`, 200 seeds, default base / 777001; 0
  invariant violations on both). R7, store off, floors gained by a gift: informed-average Mend Thread +0.77 / +0.78,
  Cartographer's Pin +0.33 / +1.22, Bone Heart +0.11 / +1.01, Cinder Heart +0.26 / +0.59, Lead Apron +0.46 / +0.37,
  Conduit Coil -0.04 / +0.15, Stasis Anchor -0.38 / +0.24 (all but the Mend Thread flagged useless on at least one base);
  informed-careful Pin +2.58 / +3.10, Bone Heart +1.62 / +3.47, Mend Thread +1.59 / +2.26, Cinder +1.74 / +1.84, Lead
  Apron +0.77 / +1.32, Conduit Coil +1.14 / +1.51 (flagged on the default base), Stasis Anchor +1.06 / +0.70 (flagged on
  both). Pooled, only the Stasis Anchor is flagged on both bases (+0.34 / +0.47). Hot Streak pays +43 / +42 gold and
  Blood Price +17 / +17 (pooled). R9: the Lead Apron fails on both bases (median 5 floors; it pays in 82-83% of gifted
  runs, since it waits for a Heavy miss); Blood Price fails pooled on the default base (median 3) and for the careful
  player on both (4). R10: Hot Streak wins 4.71 / 4.58 gold per gold lost (average) and 9.71 / 9.79 (careful). Pick
  share (planned buyer, both players, both bases): Mend Thread 13-14%, Conduit Coil 10-11%, the Pin 8-9%, the Cinder
  Heart 4-6%, the Lead Apron 3-4%; LOW: Hot Streak and Blood Price 0% (rare or offered only on a streak, and the planned
  buyer passes them), the Stasis Anchor 1-2%, the Bone Heart 2-3% (LOW on 777001, and for the careful player on the
  default base); none over 25%.

**ST-5 result, the trait-mark half (2026-11-30, renderer only, no rules bump).**
- **The marks were not drawn in play.** The shape-and-count mark lived on the card back, and a face-down card has worn
  no trait since 2026-10-08 (`player-visible-board.ts`, called by `GameScreen`), so a face-up trait card showed only a
  coloured border. The would-be back mark measured 5-6 px (a dot) and 5x2 px (a bar) at 1280x800 on floor 60. The
  mark is now drawn on the face, below the art, in the trait's colour on a dark plate (`traitMarkLayout.ts`; the back
  keeps the same mark for a card that keeps its trait face down: an inscribed pair, the one exception rules 115 makes).
- **The bar** (`e2e/traitMarkLegibility.ts`, run by `ui-fit-contract.spec.ts` at 1280x800 on floors 4 and 60): the
  mark spans at least 22 px (0.1 inch on the Deck's 215 ppi, about 22 arcminutes at 40 cm, ANSI/HFES 100's preferred
  character height), every glyph is at least 9 px thick (Valve's smallest Deck text) and glyphs stand 4 px apart.
- **Measured at 1280x800, floor 60** (card 72-75 px wide): Conduit dot 24.7 px, Stasis bar 10.3x24.3, Heavy three bars
  10.5x24.6 (gap 4.7), Echo two dots 17.0 px (mark 38.6 px, gap 4.6). Floor 4 (card 120 px): 27-41 px marks. At
  1600x900 the marks grow with the card; on a 390x844 phone at floor 60 they are 16.6 px marks with 7 px bars.

**ST-5 result, the charges half: rules 115, the trait charges (`trait-charge-rules.ts`, 2026-11-30).** The marks' size for
the Deck is the other half, not here. Every stop shelves a **Sweep** (price 5 +2 a purchase, scaled like the bomb) and an
**Inscription** (4 +2), spent through the dock.
- **Sweep**: the player names a trait in a picker (a face-down card shows no trait, `player-visible-board.ts`, so there is no
  card to aim at, and aiming through one would leak its hidden trait); one face-down pair of that trait leaves the bomb's way (no turn, miss
  or score, never the floor's last pair, both cards must carry the trait; each trait greyed with "no face-down pair" when it cannot go, the tool with its reason). The pair is drawn
  from the seed (`pickRngIndex`) among the pairs of that trait the player has not turned a card of, so the half-known pair is
  left to be matched for its score and its link.
- **Inscription**: writes Echo, Conduit or Stasis onto a plain face-down pair both of whose cards the player turned this floor
  (a flip or a peek; the study does not count, or every pair would be "seen"). Probed four ways before offering: Echo pays a
  peek, Conduit scores traited neighbours and fires the Conduit Coil, Stasis locks a traited neighbour and is the only way the
  Stasis Anchor fires; none is ever worse than the plain pair. **Heavy is left out**: score does not end runs, so Heavy only
  adds a life at risk, and the Lead Apron only refunds that life. It never overwrites a trait. An inscribed pair is the one exception to the face-down rule: its backs show the trait the
  player wrote (`Tile.inscribed`, never set by a deal); a dealt trait stays on the face.
- Rules-114 runs replay exactly: 96 soak runs (eight players, 12 seeds, 24 floors) hash identical before and after, and
  `trait-charge-rules.test.ts` holds that a rules-114 run keeps no sighting and shelves no charge. Hall rooms `sweep`,
  `sweep-last-pair`, `sweep-no-pair`, `inscribe`, `inscribe-unseen`, `stop-trait-charges`.
- Measured on commit 70abb88b (after it only the bookkeeping, the Codex text and zero charges written at run creation changed;
  `a1b9433d` for rules 114). **Pick shares** (`--relic-value`,
  planned buyer, informed-average / informed-careful), rules 114 -> 115: default base Lead Apron 3/4% -> 4/4%, Conduit Coil
  11/11% -> 11/11%, Stasis Anchor 1/1% -> 2/2% (LOW); base 777001 Lead Apron 4/3% -> 3/2% (the careful share now LOW), Coil 10/11% -> 11/11%, Anchor
  2/1% -> 2/1% (LOW). The trait relics are picked, but the charges did not move their shares: no soak buyer values a relic by
  the charges it holds (the planned buyer ranks by what a relic acts on, the value buyer by store-off gains).
- **Store ablation** (200 paired seeds, `--legacy`, arms none/normal/no-charges): normal minus none, rules 114 -> 115:
  informed-average +4.10 -> +4.96 [4.00, 5.96], informed-careful +10.36 -> +7.76, average +1.43 -> +1.25, careful +4.30 ->
  +1.38; the no-charges arm at rules 115 reads +4.83, +7.79, +1.61, +1.85, so the move is the bump's reseed. **The charges
  themselves** (normal minus no-charges): +0.14 [-0.72, 0.95], -0.04, -0.36, -0.47 floors: nothing measurable. Sweeps spent
  0.8-2.0 a run by the informed players, inscriptions 0.6-1.3.
- **Bypass guard** (G8): pairs matched with a half never seen, 1% (informed-average) and 2% (informed-careful) with the
  charges and without them. It counts matched pairs, so it cannot see the Sweep itself: swept pairs were 0.4% (165 of 39,375)
  and 0.5% (397 of 76,198) of the pairs that left the board.
- `gate:warden-reach` passes (97/0 and 65/3 warden cleared/fell at 10% and 15% misses; 96/0 and 71/2 at rules 114).

**ST-6 result: rules 116, one upgrade path (`rarity-rank-rules.ts`, 2026-12-01).** Before numbers on 58802eaf (the content of
082aaee8 plus a soak player; its other players' runs hash identical to 082aaee8). The chaser's rules-116 rates and the price
  curves were measured on c772cb33 (evolutions still offered) and not rerun; the store ablation, relic value and the warden
  gate are on the final tip, 5e602f57, with evolutions retired.
- **Evolutions measured, then retired at rules 116.** A new soak player chases them (`evolvingSoakPlayer`: the raging door before every
  act boss, the next blueprint's ingredients and their ranks before anything else, set aside and rerolled for). At rules
  115, 200 seeds, default base / 1000003, runs that evolved: informed-careful 50% / 53%, careful 33% / 35%,
  informed-average 13% / 13%, average 1% / 2.5%. The planned buyers that do not chase: 0 of 200 for every player. Over the
  one-in-five bar for both careful players at rules 115. **At rules 116, with ranks folded into rarity and two ingredients held
  uncommon or rarer, the same chaser falls under it:** informed-careful 7.5% / 7.5%, careful 9% / 7%, informed-average
  5.5% / 5%, average 1% / 0%; a soft chaser (ingredients first, then the plan) 3.5% / 1.5% and 2.5% / 1.5% for the careful
  players. Uncommon and rare offers are seldom affordable (below), so two uncommon ingredients rarely meet. The planned buyers and the
  deep census evolved in no run, and `gate:deep-census` failed on it. So rules 116 retires them: no new run offers or applies
  one, the raging door pays the wild gold (12) instead of a blueprint, and older rules keep every branch. The recipe was not
  loosened to clear the bar. The `first_evolution` feat and the Evolve camp preference stay, for the owner to decide.
- **Ranks folded into rarity.** Long Look, Deep Pockets, Gilded Chain and the Tallow Candle (the only relics with ranks) are
  offered at the rarity the shelf draws them at: common rank 1, uncommon 2, rare 3. Each sits in its own rarity's bucket as
  before and the four share one place in each other bucket (at full weight in every bucket they halved the Minted Halo's,
  Glass Crown's and Blood Price's offers). Bought, a relic keeps the rank; no rank is sold; a held relic is never shelved
  (sold, it can come back rarer); a set-aside relic keeps its rarity; a rare Deep Pockets restores three misses under the old
  per-rank cap. **Price:** what that rank cost on its own at rules 115 (a rare Long Look 180 at the Gate). The three ranks'
  sum left rare offers never affordable as a stop opened (0 of 79) and uncommon ones 4%; this price 5% and 18%
  (informed-average, default base). Ranked offers bought, common/uncommon/rare, informed-average 241/27/0, informed-careful
  332/32/5. In practice ranks 2 and 3 are rare finds, not a path.
- **Store gain** (store on minus off, floors, 200 paired seeds, default base / 1000003): rules 115 -> 116 bump only (ranks
  still sold) -> 116 (5e602f57):

  | Player | rules 115 | bump only | rules 116 |
  |---|---|---|---|
  | informed-average | +4.96 / +4.16 | +4.86 / +4.42 | +4.76 / +4.36 |
  | informed-careful | +7.76 / +10.09 | +9.78 / +9.20 | +9.84 / +9.05 |
  | average | +1.25 / +2.27 | +0.99 / +2.12 | +1.18 / +2.27 |
  | careful | +1.38 / +2.19 | +5.55 / +3.71 | +4.33 / +5.08 |

  Against the bump alone the fold costs the plain careful player 1.2 floors on the default base (gains 1.4 on the other);
  every other player is within 0.2 either way. All of these sit inside each other's intervals. Unspent gold at a run's end:
  median 0.65-0.86 stops' worth, 0-1% of runs over two.
- **Relic value** (`--relic-value`, pooled): no relic dominant on either base; useless flags at 116 Stasis Anchor and
  Conduit Coil (default), Cinder Heart and Stasis Anchor (777001), against Stasis Anchor and Lead Apron, and Tide Heart,
  Cartographer's Pin, Stasis Anchor and Conduit Coil at 115. A ranked relic is gifted at rank 1. Pick shares of the ranked
  relics (planned buyer, informed-average / informed-careful): Deep Pockets 12/12%, Long Look 8/9%, Tallow Candle 5/7%,
  Gilded Chain 2/2% (LOW, as at 115).
- **Fusion has nothing to keep:** all four fusions were retired by rules 111 (the soak bought 0 at 115 and 116). Awakening
  is the Minted Halo's and the Glass Crown's. The Codex page **How a relic grows** names the two left: rarity and awakening; the evolutions page is gone.
- Rules-115 runs replay identically: 96 soak runs (eight players, 12 seeds, 24 floors) hash `bcedb300...637a` before and
  after, and `rarity-rank-rules.test.ts` pins a smaller hash. Hall rooms `stop-rarity-rank`, `stop-no-held-ranks`,
  `evolve-from-rarity`. `gate:warden-reach` passes on 5e602f57 (99/0 and 72/2 warden cleared/fell at 10% and 15% misses; 97/0 and 65/3
  at rules 115).

**ST-7 result: the stop looks like a shop (2026-12-02, renderer only, no rules bump).** Built on rules 116; nothing a
rule reads changed, so no replay moves.
- **Relics as objects.** Every relic the rules-116 shelf can offer (`storeRelicPool`, 21) has a painting: a local
  Z-Image-Turbo batch (`scripts/card-pipeline/relics.zimage.manifest.json`, two takes each, picks in
  `relics.zimage.picks.json`), positive-only prompts for one object in the card art's gold and teal on a plain slate
  ground, cut to 192x192 WebP (75 KB in all, `src/renderer/assets/ui/relics/`, `relicArt.ts`). They join the run preload
  (`preloadRelicArtImages`, beside the scene step's plates) and are disclosed in `ASSET_SOURCES.md` under SR-B6. A relic without a painting (a
  legacy or held-back one a run can still hold) shows its glyph in the same frame.
- **Rarity frames** (`StoreRelicArt`) say the rarity three ways: shape (common a plain square, uncommon cut corners, rare
  a doubled border with corner studs), pips (one round, two diamonds, three stars) and colour (stone, sky blue, amber,
  Okabe-Ito). The painting is rarity-neutral, since a ranked relic is offered at every rarity.
- **A price tag** on every offer and **one verb per button**: Buy, Set aside, Sell, Reroll (the price rides beside the
  verb). Evolve and Fuse were left as they were: evolutions are retired at rules 116 and every fusion by rules 111.
- **The build rail** (`StoreBuildRail`): the four relic slots at the top of the stop, always in view, each with its Sell.
  A bought relic **flies** from its offer to its slot (`StoreFlight`, 650 ms, an arc and a shrink); under reduced motion
  nothing flies and the slot is simply marked. On a phone the rail is one row of four.
- **Synergy**: an offer that works with a held relic (`worksWith`, ST-3's rule) carries "With your Cinder Heart" and a
  green edge. Traits are not matched: no rule says which relic a trait works with, and inventing one would be a rules
  change.
- **What-if** (`storeWhatIf.ts`), only where the run's record settles it exactly: the Glass Crown from the clean-floor
  streak the run always counts ("Your 3 clean floors in a row: every match would score ×1.75 from now"); Second Wind and
  the Mend Thread from the cleared floor's misses, silent when a held relic forgives misses. Every other relic shows no
  line: the run keeps no per-floor record of element matches, Fever matches or combo breaks to compute one from.
- **Escape asks** before leaving with gold unspent and a shelf relic affordable ("Leave the camp?", Keep shopping /
  Leave anyway); the Descend button never asks.
- New strings in all seven catalogs (local qwen3.8 27B drafts, reviewed against each catalog's terms). Checked by
  `StoreVault.test.tsx` and `e2e/store-look.spec.ts` (1600x900, 1280x800, 390x844; screenshots in
  `test-results/store-look/`).

ST-0 is first because nothing else matters until the store changes the run. ST-2 and ST-3 together are the minimum
that makes the store a decision. ST-4 is the content that makes it worth
coming back to. Everything ships behind a rules version, so the old shelves stay replayable.

## Held-back relics re-measured at rules 116, 2026-12-08

The question: ST-4 built twenty pool relics and held eleven back (Heavy Mallet, Conduit Lens, Stasis Seal, Echo Bell,
Echo Drum, Chalk Mark, Whisper Coin, Spyglass, Cornerstone, Keystone, Clean Sweep). Rules have moved to 116 since. Does
any of them now earn a place? Measurement only: nothing was readied, and `GAME_RULES_VERSION` is unchanged.

- **How.** `yarn soak --relic-value --include-held` (new, `scripts/soak-relic-value.ts`). Before this flag the report
  printed "pool of 0 relics" for these ids: it gifts only what a shelf can offer, and a held relic given to a run never
  acts. The flag adds the held relics (`heldBackRelics`) to phase A and R9. It readies them only for phase A's store-off
  runs (`withRelicsReady`) and restores the ready set afterwards. The shelf and phase B are unchanged, and the default
  output is unchanged.
- **Runs.** `--choice=off --seeds=200 --jobs=6 --players=informed-average,informed-careful`, on the default base
  (31337) and on `--seed-base=777001`. The held eleven ran with `--include-held --relics=<the 11>` and the nine
  shipped pool relics ran with `--relics=<the 9>`. 0 invariant violations, no shard failures.
- **Readying changes nothing else.** The base arm is identical with and without the held relics readied:
  informed-average 12.22 / 12.04 floors, informed-careful 18.61 / 19.89. Every held relic acts once given: R9 "ever
  paid" is 87-100%.
- **Reading the tables.**
  - Gains are paired, gifted at the first stop with the store off.
  - A gold relic is judged in gold earned (`soakRelicMeasure`). Its floors gain is exactly 0, because with the store off
    gold buys nothing.
  - The flags are relative to the relics in the same `--relics=` run (the eleven, or the nine), not to the whole pool.
  - R9 is the per-player median floors from the gift to first paying.


**Held back, informed-average** (default base 31337 / base 777001):

| Relic | judged by | mean gain | 95% CI | flag | R9 median (pass) | floors gain |
|---|---|---|---|---|---|---|
| heavy_mallet | gold | 14.82 / 14.10 | [13.77, 15.91] / [13.06, 15.14] | - / - | 2.0 (pass) / 2.0 (pass) | 0.00 / 0.00 |
| conduit_lens | floors | -0.09 / -0.24 | [-0.80, 0.60] / [-0.89, 0.38] | useless / useless | 1.0 (pass) / 1.0 (pass) | -0.09 / -0.24 |
| stasis_seal | gold | 24.59 / 23.64 | [22.88, 26.29] / [22.02, 25.32] | - / - | 1.0 (pass) / 1.0 (pass) | 0.00 / 0.00 |
| echo_bell | floors | 0.33 / 0.20 | [-0.26, 0.93] / [-0.35, 0.77] | useless / useless | 2.0 (pass) / 2.0 (pass) | 0.33 / 0.20 |
| echo_drum | floors | -0.06 / 0.27 | [-0.49, 0.38] / [-0.17, 0.71] | useless / useless | 5.0 (FAIL) / 4.0 (FAIL) | -0.06 / 0.27 |
| chalk_mark | floors | 0.34 / 0.42 | [-0.41, 1.08] / [-0.26, 1.11] | useless / useless | 1.0 (pass) / 1.0 (pass) | 0.34 / 0.42 |
| whisper_coin | floors | 0.24 / 0.50 | [-0.45, 0.94] / [-0.14, 1.14] | useless / useless | 1.0 (pass) / 1.0 (pass) | 0.24 / 0.50 |
| spyglass | floors | 0.28 / 0.30 | [-0.45, 1.00] / [-0.46, 1.05] | useless / useless | 1.0 (pass) / 1.0 (pass) | 0.28 / 0.30 |
| cornerstone | gold | 54.85 / 54.44 | [51.63, 58.11] / [51.19, 57.58] | - / - | 1.0 (pass) / 1.0 (pass) | 0.00 / 0.00 |
| keystone | floors | -0.09 / 0.18 | [-0.78, 0.63] / [-0.53, 0.87] | useless / useless | 1.0 (pass) / 1.0 (pass) | -0.09 / 0.18 |
| clean_sweep | gold | 14.45 / 14.36 | [13.52, 15.36] / [13.41, 15.30] | - / - | 1.0 (pass) / 1.0 (pass) | 0.00 / 0.00 |

**Held back, informed-careful** (default base 31337 / base 777001):

| Relic | judged by | mean gain | 95% CI | flag | R9 median (pass) | floors gain |
|---|---|---|---|---|---|---|
| heavy_mallet | gold | 25.77 / 27.03 | [23.70, 27.96] / [24.43, 29.75] | - / - | 2.0 (pass) / 2.0 (pass) | 0.00 / 0.00 |
| conduit_lens | floors | -0.33 / -1.24 | [-1.61, 0.99] / [-2.80, 0.32] | useless / useless | 1.0 (pass) / 1.0 (pass) | -0.33 / -1.24 |
| stasis_seal | gold | 42.21 / 46.12 | [38.79, 45.67] / [41.58, 50.89] | - / - | 1.0 (pass) / 1.0 (pass) | 0.00 / 0.00 |
| echo_bell | floors | 0.97 / 0.17 | [-0.23, 2.17] / [-1.11, 1.44] | useless / useless | 2.0 (pass) / 2.0 (pass) | 0.97 / 0.17 |
| echo_drum | floors | 0.32 / -0.20 | [-0.87, 1.47] / [-1.36, 0.97] | useless / useless | 6.0 (FAIL) / 6.0 (FAIL) | 0.32 / -0.20 |
| chalk_mark | floors | 0.10 / -0.41 | [-1.15, 1.36] / [-1.85, 1.04] | useless / useless | 1.0 (pass) / 1.0 (pass) | 0.10 / -0.41 |
| whisper_coin | floors | 0.91 / -0.41 | [-0.42, 2.23] / [-1.78, 1.00] | useless / useless | 1.0 (pass) / 1.0 (pass) | 0.91 / -0.41 |
| spyglass | floors | 0.16 / -0.64 | [-1.27, 1.67] / [-2.16, 0.96] | useless / useless | 1.0 (pass) / 1.0 (pass) | 0.16 / -0.64 |
| cornerstone | gold | 86.97 / 92.56 | [81.03, 93.06] / [85.09, 100.14] | - / - | 1.0 (pass) / 1.0 (pass) | 0.00 / 0.00 |
| keystone | floors | 1.07 / -1.12 | [-0.41, 2.54] / [-2.59, 0.35] | useless / useless | 1.0 (pass) / 1.0 (pass) | 1.07 / -1.12 |
| clean_sweep | gold | 26.43 / 28.98 | [24.82, 28.13] / [26.88, 31.19] | - / - | 1.0 (pass) / 1.0 (pass) | 0.00 / 0.00 |

**Shipped, informed-average** (default base 31337 / base 777001):

| Relic | judged by | mean gain | 95% CI | flag | R9 median (pass) | floors gain |
|---|---|---|---|---|---|---|
| lead_apron | floors | 0.72 / 0.55 | [0.42, 1.08] / [0.28, 0.86] | - / - | 5.0 (FAIL) / 5.0 (FAIL) | 0.72 / 0.55 |
| conduit_coil | floors | 0.38 / 0.92 | [-0.28, 1.04] / [0.28, 1.55] | useless / - | 2.0 (pass) / 2.0 (pass) | 0.38 / 0.92 |
| stasis_anchor | floors | 0.57 / -0.09 | [-0.08, 1.23] / [-0.70, 0.54] | useless / useless | 2.0 (pass) / 2.0 (pass) | 0.57 / -0.09 |
| cinder_heart | floors | 0.74 / 0.54 | [0.07, 1.38] / [-0.08, 1.19] | - / useless | 1.0 (pass) / 1.0 (pass) | 0.74 / 0.54 |
| bone_heart | floors | 1.54 / 1.42 | [0.84, 2.27] / [0.75, 2.10] | - / - | 2.0 (pass) / 2.0 (pass) | 1.54 / 1.42 |
| cartographers_pin | floors | 1.92 / 1.32 | [1.16, 2.71] / [0.57, 2.07] | - / - | 1.0 (pass) / 1.0 (pass) | 1.92 / 1.32 |
| hot_streak | gold | 28.24 / 27.26 | [26.24, 30.21] / [25.33, 29.16] | - / - | 1.0 (pass) / 1.0 (pass) | 0.00 / 0.00 |
| blood_price | gold | 14.74 / 14.29 | [13.76, 15.74] / [13.32, 15.31] | - / - | 2.0 (pass) / 2.0 (pass) | 0.00 / 0.00 |
| mend_thread | floors | 1.05 / 0.94 | [0.69, 1.46] / [0.60, 1.33] | - / - | 2.0 (pass) / 2.0 (pass) | 1.05 / 0.94 |

**Shipped, informed-careful** (default base 31337 / base 777001):

| Relic | judged by | mean gain | 95% CI | flag | R9 median (pass) | floors gain |
|---|---|---|---|---|---|---|
| lead_apron | floors | 1.51 / 0.90 | [0.76, 2.46] / [0.35, 1.59] | - / - | 5.0 (FAIL) / 6.0 (FAIL) | 1.51 / 0.90 |
| conduit_coil | floors | 2.31 / 1.01 | [0.86, 3.70] / [-0.46, 2.59] | - / useless | 2.0 (pass) / 2.0 (pass) | 2.31 / 1.01 |
| stasis_anchor | floors | 1.85 / 0.14 | [0.21, 3.55] / [-1.35, 1.72] | - / useless | 2.0 (pass) / 2.0 (pass) | 1.85 / 0.14 |
| cinder_heart | floors | 2.85 / 0.24 | [1.31, 4.38] / [-1.33, 1.82] | - / useless | 1.0 (pass) / 1.0 (pass) | 2.85 / 0.24 |
| bone_heart | floors | 2.82 / 1.02 | [1.20, 4.46] / [-0.58, 2.65] | - / useless | 2.0 (pass) / 2.0 (pass) | 2.82 / 1.02 |
| cartographers_pin | floors | 3.19 / 2.40 | [1.66, 4.80] / [0.66, 4.11] | - / - | 1.0 (pass) / 1.0 (pass) | 3.19 / 2.40 |
| hot_streak | gold | 54.64 / 59.61 | [50.99, 58.44] / [55.00, 64.21] | - / - | 1.0 (pass) / 1.0 (pass) | 0.00 / 0.00 |
| blood_price | gold | 19.63 / 20.39 | [17.96, 21.32] / [18.37, 22.43] | - / - | 3.0 (FAIL) / 4.0 (FAIL) | 0.00 / 0.00 |
| mend_thread | floors | 2.33 / 1.85 | [1.52, 3.23] / [1.16, 2.67] | - / - | 2.0 (pass) / 2.0 (pass) | 2.33 / 1.85 |

**Recommendation.** The bar: for at least one informed player, the gain's 95% interval is above zero on both bases, and
that player's R9 median is at most 2.

| Relic | Clears the bar? | Why |
|---|---|---|
| Cornerstone | yes, in gold | +55 / +54 gold (average), +87 / +93 (careful), R9 1. That is twice Hot Streak's +28 / +27. |
| Stasis Seal | yes, in gold | +25 / +24 gold (average), +42 / +46 (careful), R9 1. About Hot Streak's level. |
| Heavy Mallet | yes, in gold | +15 / +14 gold (average), +26 / +27 (careful), R9 2. About Blood Price's level. |
| Clean Sweep | yes, in gold | +14 / +14 gold (average), +26 / +29 (careful), R9 1. About Blood Price's level. |
| Echo Bell | no | +0.33 / +0.20 floors (average), +0.97 / +0.17 (careful). Every interval reaches 0. |
| Whisper Coin | no | +0.24 / +0.50, +0.91 / -0.41. Every interval reaches 0. |
| Chalk Mark | no | +0.34 / +0.42, +0.10 / -0.41. Every interval reaches 0. |
| Spyglass | no | +0.28 / +0.30, +0.16 / -0.64. Every interval reaches 0. |
| Keystone | no | -0.09 / +0.18, +1.07 / -1.12. Every interval reaches 0. |
| Conduit Lens | no | Negative on both bases for both players (-1.24 careful on 777001). |
| Echo Drum | no | Every interval reaches 0, and it fails R9 (median 4-6 floors; it pays in 87-90% of runs). |

- **Floors relics.** None of the seven held floors relics clears the bar. Each one is flagged useless for both players
  on both bases, as at rules 114. Keep them held.
- **The four gold relics clear the bar only in gold.** A gift of gold always reads above zero in gold: every gold relic,
  shipped or held, passes that part. A gold pass therefore says the relic pays, and pays quickly. It does not say the
  gold turns into depth.
- **Why the gold relics are not ready to ship.** ST-4 held them for diluting the store, and a store-off gift cannot see
  dilution: at 114, every relic ready cost the informed-average store gain 1.1-1.6 floors.
- **The next measurement for the gold candidates.** The Cornerstone first, then the Stasis Seal. Run a store ablation
  (`yarn soak --ablate-store`) with the candidate readied, against the nine. That script has no `--include-held` yet:
  ready the candidate in a scratch branch, or reuse `withRelicsReady`. A candidate can be readied behind its own
  rules gate only if the store's floors gain holds, for every player, within the nine's intervals.
- **The Cornerstone also pays more gold than any shipped relic.** Check that it does not crowd the shelf (pick share
  under 25%) before readying it.
- **For scale: four of the nine shipped relics fail this bar too.**
  - The Lead Apron fails R9 (median 5-6).
  - The Cinder Heart, Conduit Coil and Stasis Anchor have an interval reaching 0 on one base for each player.
  - Blood Price passes only for the average player: the careful player's R9 is 3 / 4.
  - The bar is strict. It is a necessary test, not a sufficient one, in both directions.

## The four gold relics on the shelf: store ablation at rules 116, 2026-12-08

The question left by the section above: the Cornerstone, Stasis Seal, Heavy Mallet and Clean Sweep pay only in gold, so a
store-off gift cannot show whether that gold helps. Readied on the shelf one at a time, does the store's gain hold, and
does the shelf actually sell them? Measurement only: nothing was readied, and `GAME_RULES_VERSION` is unchanged (116).

- **How.** `yarn soak --ablate-store --ready=<id>` (new, `scripts/soak-store-ablation.ts`). It readies the named
  held-back relics for that run only, using the `--include-held` mechanism (`withRelicsReady`). Every shard readies them
  too, and the ready set is restored afterwards. `--ready` (or `--pick-shares`, used for the baseline) adds each
  shelvable relic's share of first purchases in the `normal` arm, against ST-4's bars. Without either flag the output is
  unchanged. Tested in `run-soak-relics.test.ts`.
- **Runs.** 200 paired seeds, cap 60 floors, `informed-average` and `informed-careful` (the report's default players;
  `--legacy` was not added), seed bases 31337 and 1000003. Each base has a baseline (the shipped nine) and the four
  candidates readied alone, Cornerstone first. 0 invariant violations, no shard failures.
- **Sanity.** On every base, the store-off arm (`none`) is the same run, seed by seed, in all five configurations, so
  readying moves only the shelf. Each readied relic reached the shelf and acted:
  - offered at 156-304 stops,
  - affordable at 73-107 of them,
  - bought 11-17 times,
  - triggered 35-292 times.

  So a low share means the buyer passed it, not that it was never shelved.

**Store on minus store off, floors cleared** (mean of the per-seed paired difference, seeded bootstrap 95% interval;
base 31337 / base 1000003):

| Readied | informed-average | informed-careful |
|---|---|---|
| baseline (the nine) | +4.76 [3.92, 5.66] / +4.36 [3.40, 5.36] | +9.84 [7.95, 11.77] / +9.05 [7.13, 11.12] |
| + Cornerstone | +4.99 [4.01, 6.08] / +4.53 [3.55, 5.49] | +9.34 [7.63, 11.06] / +9.86 [7.91, 11.80] |
| + Stasis Seal | +4.82 [3.95, 5.67] / +4.66 [3.66, 5.67] | +9.45 [7.67, 11.29] / +10.20 [8.17, 12.31] |
| + Heavy Mallet | +4.89 [4.02, 5.82] / +5.00 [4.03, 6.04] | +9.26 [7.46, 11.10] / +8.78 [6.91, 10.64] |
| + Clean Sweep | +4.75 [3.88, 5.65] / +4.50 [3.63, 5.39] | +10.95 [9.10, 12.92] / +8.59 [6.60, 10.63] |

**The same store-on run against the baseline's store-on run, floors** (paired by seed: candidate readied minus the nine;
base 31337 / base 1000003). A direct read of dilution:

| Readied | informed-average | informed-careful |
|---|---|---|
| Cornerstone | +0.22 [-0.76, 1.19] / +0.17 [-0.74, 1.09] | -0.51 [-2.25, 1.21] / +0.81 [-0.86, 2.46] |
| Stasis Seal | +0.05 [-0.82, 0.89] / +0.30 [-0.72, 1.32] | -0.40 [-2.34, 1.59] / +1.15 [-0.55, 2.75] |
| Heavy Mallet | +0.13 [-0.66, 0.91] / +0.65 [-0.23, 1.54] | -0.58 [-2.42, 1.21] / -0.28 [-2.00, 1.34] |
| Clean Sweep | -0.01 [-0.97, 0.91] / +0.14 [-0.83, 1.15] | +1.11 [-0.90, 3.13] / -0.46 [-2.34, 1.37] |

**Pick share of the readied relic** (R14: its share of the planned buyer's first purchases in the `normal` arm, ranks not
counted). With the relic readied, N = 22 shelvable, so the LOW bar is 1/(2N) = 2.27%; HIGH is over 25%. Base 31337 / base
1000003:

| Readied | informed-average | informed-careful | Bar | Bought / affordable stops |
|---|---|---|---|---|
| Cornerstone | 1.17% / 1.42% | 1.50% / 0.97% | LOW on all four | 11-18% |
| Stasis Seal | 1.38% / 1.33% | 1.39% / 1.06% | LOW on all four | 11-18% |
| Heavy Mallet | 1.49% / 1.64% | 1.15% / 1.16% | LOW on all four | 15-18% |
| Clean Sweep | 1.21% / 1.67% | 0.98% / 1.18% | LOW on all four | 12-14% |

Several shipped relics were already LOW before this test (baseline, N = 21, bar 2.38%, 31337):

- Hot Streak, Blood Price, the Minted Halo and the Glass Crown at 0%.
- The Tide Heart and Second Wind at 0-1%.
- The Gilded Chain, the Interest Coin and the Stasis Anchor at 2%.
- The Bone Heart at 2% for the careful player.

These are listed as pre-existing. Only the readied relic's bar is judged here.

**Decision: ready nothing.**

- **The rule.** A candidate passes only if, readied alone:
  - its store gain does not fall below the baseline's 95% interval for either player on either base, **and**
  - its pick share is within the bars.
- **The gain holds for all four.** No candidate's mean falls below the baseline's lower bound. Every paired difference
  against the nine has an interval spanning 0. The lowest is the Heavy Mallet for the careful player: -0.58 / -0.28.
  No dilution was detected at this resolution: the paired intervals are about ±0.9 floors (average) and ±1.8
  (careful). A small per-relic cost is not ruled out. One eleventh of the 114-era dilution (1.1-1.6 floors with all
  eleven ready) would be about 0.1-0.15 floors, far below what 200 seeds can see. This run does not explain the 114
  figure.
- **All four fail the pick-share bar on every player and base.** Each is about 1-1.7% of first purchases against 2.27%.
  The planned buyer ranks relics by what they act on: lives, knowledge, mistakes, then gold. It takes a gold relic
  only when nothing above it is affordable. This is how Hot Streak and Blood Price ship at 0%.
- **This is a statement about the soak's buyer as much as about the relics.** None of the four measurably hurts the store,
  and none is bought often enough by a buyer that ranks gold below survival. Under this buyer the share bar could not
  have passed a gold relic. Whether to change the bar or the buyer is the owner's call. Readying them as they stand
  would add four more LOW relics to a shelf that already has ten (nine for the average player). A relic that only pays gold earns a place when the gold visibly turns into
  something. Two possible shapes:
  - a price or rule that makes the buyer prefer it (for example the Cornerstone paying in misses at a stop);
  - a buyer that values gold by what it later buys.
- **No combined run.** No candidate passed alone, so no combined `--ready=a,b` run was made. Their hall rooms stay
  out of the hall. `GAME_RULES_VERSION`, the ready lists and the frozen rules-114 test are unchanged.
- **Reproduce.**

  ```
  yarn soak --ablate-store --seeds=200 --jobs=6 --seed-base=<31337|1000003> [--pick-shares | --ready=<id>]
  ```

  Each run took about 4-5 minutes at 6 jobs, with the VM's load average 28-36.


## Two new relics at rules 117, 2026-12-08

The competitor gap (`COMPETITOR_GAPS_2026-12-08.md`, sections 3 and 4) asks the pool to grow with new rule-bending
relics, since readying the held-back ones failed (the two sections above). Two new relics were built behind a new rules
gate, `GAME_RULES_VERSION` 117, in `src/shared/relic-pool-wayfinding.ts`. Each is a mechanic block
(`src/mechanics/compass_needle`, `src/mechanics/scouts_cord`). Rules 116 and older never shelve, gift or fire either:
a replay hash of 8 players x 12 seeds x 24 floors at rules 116 is identical before and after the change.

- **Designs.** A first brainstorm came from the local model (Qwen3.8 27B through the `local-llm` MCP), held to ST-4's
  rules: act on knowledge, mistakes or the board's rules, not on gold; no random light (Chalk Mark, Whisper Coin and the
  Spyglass measured useless); visible on the board. Three candidates were shortlisted:
  - **Compass Needle** (knowledge, common). When the first card of a turn shares a row or a column with its partner, the
    partner lights until the next flip. It is the one card that decides the turn, shown at the moment it is picked, and
    only where the board's lines put it. No floor limit, like the Cartographer's Pin. Skipped for a Flurry's taps in the
    study, where every face shows.
    Known behaviour at rules 117: a Zone's close replays its turns through `flipTile` (`zone-rules.ts`), so each replayed
    turn's first card can light its partner too. Those turns are already decided, so the light only shows, and a small
    part of the measured gain may come from what the informed players see in it. Fixed at rules 118 (the section
    "Rules 118" below): the Needle stands aside on a Zone's replayed turns, and it still passes when re-measured.
  - **Scout's Cord** (mistakes, common). Until the first match after a floor's study, a miss costs nothing, two a floor.
    It bends when a miss starts to count: the opening of a floor is free to explore. A pair grabbed in a Flurry (made
    while the study's clock runs) does not close it. It forgives before Second Wind (`poolMissWaiver` in `miss-bank.ts`).
  - The third (from the brainstorm's Gravedigger's Spade, Plumb Line and Tally Stick) was judged weaker than these two
    and not built.
- **Soak.** The informed players see the Needle's light (`memory.see`). While the Cord is open they scout: they turn
  unknown cards rather than take a pair they already know (`informedFirst` in `run-soak.ts`). Invariant: a Needle light
  is a card with a partner on its row or column, read on the board as the action began; a Zone's replayed turns are
  skipped, since earlier replayed turns change the board under them (from rules 118 a light there is a violation).
- **Hall.** Two rooms for the Needle (`compass-needle`, `compass-needle-every-turn`). The Cord is held back, so its block
  names where it is checked (`relic-pool-wayfinding.test.ts`).

**Relic value** (`yarn soak --relic-value --include-held --relics=compass_needle,scouts_cord --choice=off`, 200 paired
seeds, cap 60 floors; floors gained when gifted at the first stop with the store off; base 31337 / base 777001):

| Relic | informed-average | informed-careful | R9 (median payback, paid) |
|---|---|---|---|
| Compass Needle | +1.55 [0.81, 2.27] / +0.95 [0.34, 1.55] | +3.57 [1.89, 5.25] / +5.97 [4.08, 7.91] | 1 floor, 100%: pass |
| Scout's Cord | +0.50 [-0.22, 1.22] / +0.26 [-0.51, 1.03] | +1.14 [-0.57, 2.90] / +1.91 [0.39, 3.40] | 5 (average) and 8-9 (careful) floors, 74-78%: FAIL |

For scale, on base 31337: Mend Thread +0.93 / +1.34 and the Cartographer's Pin +0.72 / +1.39 (average / careful).
Limited to two lights a floor, the Needle gained only +0.67 / +0.23 on base 31337: the careful player spent it on
partners it already knew. So it has no limit.

**Store ablation** (`yarn soak --ablate-store --ready=<id>`, 200 paired seeds, the two informed players; base 31337 /
base 1000003). Store on minus store off, floors:

| Readied | informed-average | informed-careful |
|---|---|---|
| baseline (the nine) | +4.70 [3.77, 5.67] / +5.33 [4.34, 6.39] | +8.14 [6.19, 10.24] / +9.45 [7.51, 11.46] |
| + Compass Needle | +4.62 [3.64, 5.68] / +5.33 [4.38, 6.30] | +8.52 [6.47, 10.69] / +10.13 [8.10, 12.21] |
| + Scout's Cord | +4.33 [3.40, 5.27] / +4.67 [3.68, 5.68] | +8.73 [6.76, 10.85] / +8.62 [6.84, 10.38] |

The candidate's store-on run against the baseline's, paired by seed: the Needle -0.08 / -0.01 (average) and +0.38 /
+0.68 (careful); the Cord -0.38 / -0.66 and +0.58 / -0.83. Every interval spans 0. The store-off arm is the same run,
seed by seed, in every configuration. 0 invariant violations. G8 (pairs left with no half remembered at the turn’s start) moves by a point at most: with the Needle 17% / 18%
(average) and 16% / 16% (careful), against the baseline’s 17% / 17% and 16% / 16%.

**Pick share** (R14, first purchases in the `normal` arm; N = 22 shelvable, bar 2.27% to 25%):

| Readied | informed-average | informed-careful | Offered / affordable / bought (average, careful) |
|---|---|---|---|
| Compass Needle | 7% / 9% | 7% / 8% | 173-374 / 88-126 / 61-97 |
| Scout's Cord | 4% / 3% | 3% / 3% | 188-326 / 87-127 / 30-40 |

**Decision: the Compass Needle goes on the shelf; the Scout's Cord is built and held back.**

- **Compass Needle: passes.** It gains floors for both players on both bases (pooled +2.56 [1.62, 3.50] and +3.46
  [2.48, 4.49]), pays back in a median 1 floor, keeps the store's gain within the baseline's interval, and takes 7-9% of
  first purchases. `WAYFINDING_POOL_READY` = `['compass_needle']`; the shelf grows from 21 to 22 at rules 117.
- **Scout's Cord: fails.** Its pick share is within the bars, and it does not hurt the store. But its floors for the
  average player are not separable from 0 on either base, and it fails R9: a player who remembers the study takes a
  match before the Cord's misses come, so a quarter of holders never use it. It stays built, held back, with these
  numbers, like the held-back relics above. A shape that might pass: a Cord that stays open for the first N turns
  rather than until the first match.
- **On the shelf.** The Needle has its painting for the stop (ST-7): a brass compass from the local Z-Image-Turbo batch
  (`relics.zimage.manifest.json`, seed 71210, take c03 in `relics.zimage.picks.json`). The rules bump reseeds every
  floor schedule, so the ledger notes that quote the census got a rules-117 line each.
- **In the browser.** Both Needle rooms boot into play (`e2e/test-hall.spec.ts`, headless WebGL), and turning the G in
  `/?hallRoom=compass-needle` lights its partner on screen with no page error. The light reads the board's own
  `columns`, the same field the renderer lays the cards by, so a row or column in the rules is one on screen.
- **Survival.** `yarn gate:warden-reach` passes at rules 117 (10% misses: median floor 40, 97 Warden clears; 15%: median 40).
- **Reproduce.**

  ```
  yarn soak --relic-value --include-held --relics=compass_needle,scouts_cord --choice=off --seeds=200 --seed-base=<31337|777001> --players=informed-average,informed-careful
  yarn soak --ablate-store --seeds=200 --seed-base=<31337|1000003> [--pick-shares | --ready=compass_needle | --ready=scouts_cord]
  ```

  The ablations were run from a frozen copy of the tree with `WAYFINDING_POOL_READY` empty, so the baseline is the nine.
  Each run took 3-4 minutes at 6 jobs, with the VM's load average 17-22.

## Rules 118: the Needle's Zone fix and three more rule-bending relics, 2026-12-09

The relic pool still stood at 22 against Replicat's 80 or more (`COMPETITOR_GAPS_2026-12-08.md`). Rules 118
(`GAME_RULES_VERSION` 118) does two things in `src/shared/relic-pool-wayfinding.ts`, each gated on the rules version, so
rules 117 and older replay unchanged: a replay hash of 8 players x 12 seeds x 24 floors at rules 117 (store on, and with
the Needle gifted) and at rules 116 is identical before and after the change.

- **The Zone fix.** A Zone's close replays its turns through `flipTile` (`zone-rules.ts`), and at rules 117 each
  replayed turn's first card could light its partner (the caveat in the section above). `playTurn` now marks the run
  `zoneReplaying` while it replays, and from rules 118 (`COMPASS_NEEDLE_ZONE_GUARD_FROM`) the Needle stands aside on those
  turns. The new hall room `compass-needle-zone` ignites a Zone and plays three pairs in it with no Needle light; the
  Needle's soak invariant counts a light on a Zone's replayed turn at 118 as a violation. Mason's Square and the
  Lodestone stand aside there too.
- **Three new relics,** each a mechanic block (`src/mechanics/plumb_line`, `masons_square`, `lodestone`), all common,
  none paying gold, none on a timer:
  - **Plumb Line** (mistakes). A miss whose two cards share a row or a column costs nothing, two a floor
    (`PLUMB_LINE_FREE_MISSES`). It asks where to guess: when the first card's partner is unknown, guess along its lines.
    Read with the Needle, a dark line says the partner is elsewhere.
  - **Mason's Square** (knowledge). A match lights the two face-down cards at the other two corners of the rectangle its
    cards make, until the next flip. Where it shows is fixed by where the pair lay, so a player can read it before
    matching. A pair on one row or column lights nothing. Unlike the Cartographer's Pin it needs no edge, and unlike the
    Tallow Candle and the lantern it reaches across the board rather than to the neighbours.
  - **Lodestone** (knowledge, answering a mistake). Once a floor, a miss arms it, and the first card of the next turn
    lights its partner wherever it lies. Long Look lights the partners of the two cards just missed; the Lodestone lets
    the player choose which card to ask about.
  - Rejected before building: a combo keeper (the Echo Drum measured useless), random lights (Chalk Mark, Whisper Coin
    and the Spyglass measured useless), and gold relics (they fail R14, the section on the four gold relics).
- **Soak.** The informed players use them as a player would (`run-soak.ts`, each change gated on the relic being live, so
  the base arm stays seed-identical): while the Lodestone is armed they open a turn on a card whose partner they do not
  know; with the Plumb Line open they guess the second card along the first card's row or column. The gains below
  depend on those choices. Invariants: a Plumb Line free miss is two cards on one row or column; a Mason's Square light
  follows a match and lights two face-down cards at most. The Lodestone's floor limit and gate are held by unit tests
  and its hall room.
- **Hall.** `masons-square` and `lodestone` (one pair per suit on a 4x2 board, since a match pops same-suit cards), and
  `compass-needle-zone`. The Plumb Line is held back, so its block names where it is checked
  (`relic-pool-wayfinding.test.ts`).

**Relic value** (`yarn soak --relic-value --include-held --relics=compass_needle,plumb_line,masons_square,lodestone
--choice=off`, 200 paired seeds, cap 60; floors gained when gifted at the first stop with the store off; base 31337 /
base 777001; store off: average 11.71 / 11.45 floors, careful 19.15 / 19.35):

| Relic | informed-average | informed-careful | Pooled | R9 (median payback, average / careful) |
|---|---|---|---|---|
| Compass Needle (re-measure) | +1.88 [1.20, 2.57] / +2.07 [1.40, 2.78] | +4.60 [3.10, 6.18] / +3.50 [1.80, 5.25] | +3.24 / +2.78 | 1 / 1, paid 100%: pass |
| Plumb Line | +2.33 [1.66, 3.04] / +2.08 [1.49, 2.69] | +5.57 [3.94, 7.23] / +4.16 [2.74, 5.67] | +3.95 / +3.12 | 3 / 4, paid 99-100%: FAIL |
| Mason's Square | +2.15 [1.43, 2.92] / +2.32 [1.51, 3.16] | +4.13 [2.44, 5.86] / +3.15 [1.44, 4.92] | +3.14 / +2.73 | 1 / 1, paid 100%: pass |
| Lodestone | +1.32 [0.61, 2.06] / +1.53 [0.81, 2.23] | +1.08 [-0.38, 2.58] / +0.74 [-0.91, 2.35] (useless) | +1.20 [0.42, 2.02] / +1.14 [0.21, 2.01] | 2 / 2, paid 100%: pass |

**Store ablation** (`yarn soak --ablate-store [--pick-shares | --ready=<id>]`, 200 paired seeds, the two informed
players; base 31337 / base 1000003). Store on minus store off, floors. The store-off arm is the same run, seed by seed, in
every configuration (11.71 / 11.73 average, 19.15 / 18.70 careful), so a row's difference from another is the paired
difference of their store-on runs. 0 invariant violations in every run.

| Shelf | informed-average | informed-careful |
|---|---|---|
| without the Needle (N = 21) | +4.29 [3.42, 5.22] / +4.61 [3.68, 5.57] | +10.50 [8.58, 12.43] / +10.52 [8.62, 12.44] |
| rules 118 shelf, the Needle on it (N = 22) | +6.01 [4.94, 7.10] / +5.15 [4.17, 6.20] | +11.60 [9.48, 13.64] / +10.52 [8.64, 12.43] |
| + Mason's Square (N = 23) | +5.59 [4.55, 6.67] / +6.29 [5.14, 7.46] | +11.80 [9.80, 13.81] / +11.29 [9.32, 13.31] |
| + Lodestone (N = 23) | +5.54 [4.47, 6.66] / +5.83 [4.67, 7.04] | +10.79 [8.87, 12.70] / +10.99 [9.06, 12.94] |
| + both (N = 24) | +5.92 [4.85, 7.06] / +5.29 [4.18, 6.47] | +10.54 [8.60, 12.53] / +11.10 [9.14, 13.14] |

**Pick share** (R14, first purchases in the `normal` arm; bar 1/(2N) to 25%: 2.27% at N = 22, 2.17% at 23, 2.08% at 24):

| Readied | Compass Needle | Mason's Square | Lodestone |
|---|---|---|---|
| the Needle alone | 7% / 8% (average), 7% / 7% (careful) | - | - |
| + Mason's Square | 8% / 8%, 7% / 7% | 7% / 7%, 6% / 6% | - |
| + Lodestone | 8% / 9%, 8% / 7% | - | 7% / 7%, 6% / 7% |
| + both | 7% / 7%, 7% / 6% | 8% / 6%, 7% / 6% | 6% / 7%, 6% / 6% |

**Decision: Mason's Square and the Lodestone go on the shelf, the Needle stays, the Plumb Line is built and held back.
The shelf grows from 22 to 24 at rules 118.**

- **Compass Needle: still passes at 118** with the Zone fix: it gains floors for both players on both bases, pays back in
  a median 1 floor, and readied against the shelf without it the store's gain rose (+6.01 / +5.15 against +4.29 / +4.61
  for the average player) at 7-9% of first purchases.
- **Mason's Square: passes.** It gains floors for both players on both bases, pays back in a median 1 floor, keeps the
  store's gain within the shelf's interval on both bases, and takes 6-8% of first purchases.
- **Lodestone: passes pooled, with a caveat the owner can reverse.** R7 is judged pooled (the rules-113 note: "R7 holds
  pooled, not for each player"), and pooled it gains +1.20 / +1.14 floors with both intervals above zero; the average
  player gains on both bases. The careful player's intervals reach zero on both bases (flagged useless): it misses
  rarely and knows most partners already. Readied, the careful player's store gain on base 31337 is 0.81 floors under
  the shelf's (1.06 with both readied), inside the shelf's interval; on base 1000003 it is 0.47 over. It pays back in a
  median 2 floors (R9: 2) and takes 6-7% of first purchases. If the owner wants R7 per player, unready it
  (`WAYFINDING_POOL_READY`) and move its hall room's walks to `checkedElsewhere`.
  **The owner ruled on 2026-12-09: keep it.** R7 stays judged pooled, as at rules 113.
- **Plumb Line: fails R9.** It gains the most floors of the three, but its first free miss falls a median 3 (average)
  or 4 (careful) floors after the stop (R9: 2). It stays built, held back, like the Scout's
  Cord. Its numbers are in its block's ledger note.
- **On the shelf.** Both have paintings for the stop (ST-7) from the local Z-Image-Turbo (`relics.zimage.manifest.json`,
  seeds 71220 and 71230, take c01 of each in `relics.zimage.picks.json`). The rules bump reseeds every floor schedule,
  so the ledger notes that quote the census got a rules-118 line each.
- **Survival.** `yarn gate:warden-reach` passes at rules 118 (10% misses: median floor 40, 98 Warden clears, 0 fell; 15%:
  median 40, 74 cleared, 3 fell).
- **Reproduce.**

  ```
  yarn soak --relic-value --include-held --relics=compass_needle,plumb_line,masons_square,lodestone --choice=off --seeds=200 --seed-base=<31337|777001> --players=informed-average,informed-careful
  yarn soak --ablate-store --seeds=200 --jobs=6 --seed-base=<31337|1000003> [--pick-shares | --ready=masons_square | --ready=lodestone | --ready=masons_square,lodestone]
  ```

  The ablations ran from two frozen copies of the tree: one with `WAYFINDING_POOL_READY` empty (the shelf without the
  Needle, and `--ready=compass_needle`), one with it `['compass_needle']` (the rest). Each run took 3-4 minutes at 6
  jobs, with the VM's load average 20-30.

## Rules 119: the kindling relics, a family that bends the combo and the pop, 2026-12-09

The rules-117 and -118 relics are all lights and free misses. Rules 119 (`GAME_RULES_VERSION` 119) adds a new family,
`kindling` (`src/shared/relic-pool-kindling.ts`), whose relics change what the combo and the chain's pop do, so a run
holding one plays differently rather than seeing more. Every change is gated on the rules version and on the relic
being ready and held (`poolRelicLive`), so rules 118 and older replay unchanged: a replay hash of 8 players x 12 seeds x
24 floors at rules 116, 117 and 118 (store on; no gift, and each of the Needle, Mason's Square, the Lodestone and the
three new relics gifted) is identical before and after the change. That full set ran on the tree with the relics built
but none ready; on the final tree (the Bellows ready, the Fuse Cord's reaction pair in) no gift, the Needle, the Bellows
and the Fuse Cord were hashed again, and match. The three new relic-ledger keys of the soak report
are stripped before hashing (they are new report fields, not new play); the rules-118 gift of the Bellows, readied,
hashes the same as no gift.

- **Three new relics,** each a mechanic block (`src/mechanics/bellows`, `fuse_cord`, `powder_keg`), all common, none
  paying gold, none on a timer:
  - **Bellows** (knowledge). From Warm, the combo's heat perks (`combo-heat-perks.ts`: the afterglow lights beside a
    match, the wider break at Blazing and Inferno) count one stage hotter. Cold stays cold, Legendary caps. It rewards
    keeping a combo alive from the third link, where the base perks start only at Hot.
  - **Fuse Cord** (lives). The floor's first match pops one rung higher on the ladder (none as Clean, Clean as Sharp,
    Sharp as Fever); on a realm floor, where the pop is the reaction's, a reaction it sets off takes one pair more. It
    asks which known pair to open the floor on.
  - **Powder Keg** (lives, a gamble offered on a streak). At Fever a pop may take two more pairs, and a miss at Fever
    costs one more.
  - Rejected before building (the local model's brainstorm was mostly duplicates): Cold Iron (cold misses free, hot
    misses dearer; the probe showed cold misses are rare, so it would only cost), Zone relics (the soak plays a Zone at
    random, so they cannot be measured fairly), a suit-keyed free miss (Second Wind, the Lead Apron), a combo keeper
    (the Echo Drum measured useless), a three-card turn (the Gambit token).
- **Soak.** The informed players open a floor on the known pair with the most face-down same-element cards beside it
  while the Fuse Cord is unspent (`fuseCordOpening`); the Bellows and the Keg need no choice. Invariants: a Bellows light
  follows a match at Warm or hotter and lights face-down cards; a Fuse Cord pop answers the floor's first match, once; a
  Powder Keg acts only at Fever, by its own numbers; and the miss-cost invariant counts the Keg's dearer miss. The rules-118
  Mason's Square invariant now accepts a turned pair that ends `removed` (popped in the same action): the rules-119
  reseed met one such match on base 31337, a false positive, not a rule change.
- **Hall.** `bellows` (a match at Warm lights a card, a miss puts the combo out, a cold match lights nothing). The Fuse
  Cord and the Powder Keg are held back, so their blocks name where they are checked (`relic-pool-kindling.test.ts`).

**Relic value** (`yarn soak --relic-value --include-held --relics=bellows,fuse_cord,powder_keg --choice=off`, 200 paired
seeds, cap 60; floors gained when gifted at the first stop with the store off; base 31337 / base 777001; store off:
average 12.52 / 11.76 floors, careful 19.09 / 18.63; 0 invariant violations):

| Relic | informed-average | informed-careful | Pooled | R9 (median payback, average / careful) |
|---|---|---|---|---|
| Bellows | +0.70 [0.04, 1.37] / +0.89 [0.20, 1.56] | +2.10 [0.42, 3.85] / +1.13 [-0.40, 2.72] | +1.41 [0.48, 2.32] / +1.01 [0.17, 1.89] | 1 / 1, paid 100%: pass |
| Fuse Cord | -0.54 [-1.29, 0.24] / +0.19 [-0.52, 0.91] | -0.38 [-1.94, 1.19] / +0.07 [-1.54, 1.62] | -0.46 / +0.13 | 5 / 7 and 5 / 9, paid 8-10%: FAIL |
| Powder Keg | -0.42 [-0.84, -0.03] / -0.23 [-0.56, 0.10] | +0.07 [-1.14, 1.38] / -0.53 [-1.66, 0.62] | -0.18 / -0.38 | 4 / 4 and 5 / 5.5, paid 3-8%: FAIL |

The report flags the Bellows `dominant` (over twice the median relic's gain with its interval above the next-best
mean); with the two others near zero that says little, and it is not one of ST-4's bars.

**Store ablation** (`yarn soak --ablate-store [--pick-shares | --ready=bellows]`, 200 paired seeds, the two informed
players; base 31337 / base 1000003). Store on minus store off, floors; the store-off arm is the same run in both
configurations (12.52 / 12.27 average, 19.09 / 18.75 careful).

| Shelf | informed-average | informed-careful |
|---|---|---|
| rules 118 shelf at rules 119 (N = 24) | +5.72 [4.75, 6.70] / +4.92 [3.94, 5.92] | +10.53 [8.69, 12.51] / +9.78 [7.87, 11.88] |
| + Bellows (N = 25) | +5.54 [4.57, 6.58] / +4.76 [3.83, 5.73] | +9.59 [7.68, 11.51] / +9.19 [7.33, 11.20] |

**Pick share** (R14, bar 1/(2N) = 2.00% at N = 25 to 25%): the Bellows takes 6% / 7% of first purchases (average) and
5% / 6% (careful). The rules-118 relics on the plain shelf: the Needle 7% / 7%, Mason's Square 7% / 6%, the Lodestone
7% / 7% (average).

**Decision: the Bellows goes on the shelf; the Fuse Cord and the Powder Keg are built and held back. The shelf grows
from 24 to 25 at rules 119.**

- **Bellows: passes, with the Lodestone's caveats.** R7 holds pooled on both bases (both intervals above zero) and for
  the average player on both; the careful player gains on 31337 but his interval reaches zero on 777001. It pays back in
  a median 1 floor. Readied, the store's gain stays inside the shelf's interval for both players on both bases, but it
  is lower in all four cells (0.16-0.94 floors). It takes 5-7% of first purchases. If the owner wants R7 per player or a
  store gain that does not dip, unready it (`KINDLING_POOL_READY`) and move its hall room's walks to `checkedElsewhere`.
- **Fuse Cord: fails R7 and R9.** A first match whose pop the higher rung widens is rare, since a pop needs both halves
  of a pair inside the element's region; only 8-10% of holders ever saw it act. Adding a pair to a realm reaction did not
  change that.
- **Powder Keg: fails R7 and R9, and loses as a gamble.** Its design ratio is three wins per loss (`winPerLoss: 3`);
  measured over 60 gifted runs per informed player (base 31337), the dearer Fever miss cost 114 and 102 lives while the
  wider pop took 1 and 6 pairs. A Fever pop seldom has a third same-element pair left in the region to take.
- **On the shelf.** The Bellows has a painting for the stop (ST-7) from the local Z-Image-Turbo
  (`relics.zimage.manifest.json`, seed 71250, take c03 in `relics.zimage.picks.json`; the first prompt, seed 71240, drew
  a cannon). The rules bump reseeds every floor schedule, so the ledger notes that quote the census got a rules-119 line
  where their tests asked for one.
- **Survival.** `yarn gate:warden-reach` passes at rules 119 (10% misses: median floor 40, 96 Warden clears, 0 fell;
  15%: median 40, 76 cleared, 2 fell).
- **Reproduce.**

  ```
  yarn soak --relic-value --include-held --relics=bellows,fuse_cord,powder_keg --choice=off --seeds=200 --jobs=6 --seed-base=<31337|777001> --players=informed-average,informed-careful
  yarn soak --ablate-store --seeds=200 --jobs=6 --seed-base=<31337|1000003> [--pick-shares | --ready=bellows]
  ```

  The plain-shelf ablation ran with `KINDLING_POOL_READY` empty, the `--ready=bellows` one readies it itself.

## Rules 120: the workshop relics, three that act often, 2026-12-09

The relics of rules 117 to 119 answer events a run meets a few times a floor at best (a lined miss, the floor's first
match, Warm). Rules 120 (`GAME_RULES_VERSION` 120) adds a family, `workshop` (`src/shared/relic-pool-workshop.ts`), built
for triggers a run meets every floor, chosen by a probe before any design (store off, base 31337, floors 4-8): the
informed players peek 0.5-2.6 times a floor and match a peeked card about once; they make two matches in a row of one
element 2.3-2.4 times a floor; every run meets a match-rule floor (the Gate) by floor 4 or 5. Bombs (0.03-0.23 a floor),
shuffles (none) and early misses (0.1-0.7) were too rare to build on; the Fold (from floor 11) and Layers (never by floor
16) fail R9 by construction. Every change is gated on the rules version and on the relic being ready and held
(`poolRelicLive`), so rules 119 and older replay unchanged: a replay hash of 8 players x 12 seeds x 24 floors at rules
116 to 119 (store on; no gift, and each of the Needle, Mason's Square, the Lodestone and the Bellows gifted), with the
three new relic-ledger keys stripped, is identical line for line before and after the change (21 lines, on the tree
with the relics built and none ready). On the final tree (the Loupe and the Spade ready) no gift, the Needle
and the Bellows hash again as before, and each of the three new relics gifted at rules 116-119 hashes exactly as an
inert gift does (at 116-118 the same as the Bellows gifted there; at 119 the three agree with one another).

- **Three new relics,** each a mechanic block (`src/mechanics/jewelers_loupe`, `gravediggers_spade`, `almanac`), all
  common, none paying gold, none on a timer:
  - **Jeweler's Loupe** (knowledge). The first two peeks of each floor also light the peeked card's partner until the
    next flip. A peek now has a relic seam (`onPeek` in `relic-pool-hooks.ts`; `applyPeek` calls `onPoolPeek`). It
    turns a peek from one card into a pair found, so it asks where to spend the peeks.
  - **Gravedigger's Spade** (lives). Two matches in a row of one element take the nearest pair of that element whose two
    cards lay face down as the turn began off the board, twice a floor: no turn, no score, no power counted (it uses the
    bomb's `takePairOffBoard`, keeping `powersUsedThisRun`), and the match's own light comes off the pair it takes. It
    never takes the floor's last pair, never through the Fold's wall (rooms read from the turn's starting board, since a
    restless floor can move cards inside the turn), never a card the turn itself dealt (Colossus), never while a Hold is
    up or a Zone replays. A miss, or its own dig, starts the row again. It asks which element to chain. The turn seam hands it
    the dig (`PoolMatchContext.takePair`): a relic module importing `board-power-actions.ts` closes an import cycle back
    to `relic-pool-rules.ts` that broke the app's boot in the browser (unit tests did not see it; the hall-room boot did).
  - **Almanac** (knowledge). On a floor with a match rule, a turn's first card lights the cards it pairs with under that
    rule (Opposites, Element pairs, Triples, Sequences) until the next flip, three times a floor.
  - Rejected before building: a peek refund (the players end floors with 1.4-3.0 peeks unspent, so it would pay back at
    once and gain nothing), more combo-link or free-miss relics (measured useless, or too rare early for R9), relics on
    bombs or shuffles (dead triggers). The local model's brainstorm came back truncated once and declined once.
- **Soak.** The informed players prefer, among known pairs, one of the Spade's row element while it has digs left
  (`spadeRowSuit`), and while the Almanac has lights left on a rule floor other than Sequences they open on a card they
  do not know. The Almanac's first version scouted on Sequences too, where a card opened out of order cannot be claimed:
  measured over 60 runs of the average player, its Sequences misses rose from 61 to 91; that was its one retune, made on
  base 31337 only, with 777001 left as the confirmation. Invariants (in each block's `soak.ts`): a Loupe light answers a
  peek and shows the peeked card's own partners; a Spade dig follows a match of the same element and takes one
  face-down pair of it, gone after the action; an Almanac light answers a turn's first card on a rule floor and shows its
  own partners. The reaction invariant (a primed streak's reaction) subtracts the Spade's dug pairs. Two false positives
  found by the census soak were fixed in the invariant, not the rule: on Element pairs a match re-keys the leftover halves
  into a pair, and on Layers a dug card's cell can take the card beneath it.
- **Hall.** `jewelers-loupe` (two peeks show a partner, the third does not) and `gravediggers-spade` (a row of two Ember
  matches digs the nearest Ember pair; the next Ember match starts a new row). The Almanac is held back, so its block
  names where it is checked (`relic-pool-workshop.test.ts`).

**Relic value** (`yarn soak --relic-value --include-held --relics=jewelers_loupe,gravediggers_spade,almanac --choice=off`,
200 paired seeds, cap 60; floors gained when gifted at the first stop with the store off; base 31337 / base 777001; store
off: average 12.45 / 11.93 floors, careful 18.31 / 19.18; 0 invariant violations):

| Relic | informed-average | informed-careful | Pooled | R9 (median payback, average / careful) |
|---|---|---|---|---|
| Jeweler's Loupe | +0.60 [-0.07, 1.29] / +1.45 [0.85, 2.03] | +4.16 [2.38, 6.00] / +4.15 [2.19, 6.13] | +2.38 [1.43, 3.38] / +2.80 [1.76, 3.83] | 2 / 2 on both, paid 100%: pass |
| Gravedigger's Spade | +0.54 [-0.17, 1.24] / +0.63 [-0.01, 1.27] | +1.64 [0.07, 3.35] / +1.57 [-0.26, 3.35] | +1.09 [0.21, 1.98] / +1.10 [0.14, 2.02] | 1 / 1 on both, paid 100%: pass |
| Almanac | -0.36 [-1.11, 0.34] / +0.21 [-0.48, 0.89] | +1.41 [-0.14, 2.89] / +0.34 [-1.24, 1.89] | +0.52 [-0.31, 1.38] / +0.27 [-0.57, 1.14] | 1 / 1 and 2 / 2, paid 100%: pass |

The report flags the Loupe `dominant` (its pooled gain is over twice the median relic's, interval above the next-best
mean); that is not one of ST-4's bars, and readied it is not a dominant pick (below).

**Store ablation** (`yarn soak --ablate-store --pick-shares [--ready=<ids>]`, 200 paired seeds, the two informed
players; base 31337 / base 1000003). Store on minus store off, floors; the store-off arm is the same run in every
configuration (12.45 / 12.19 average, 18.31 / 20.03 careful). The plain shelf ran from a frozen copy of the tree with
`WORKSHOP_POOL_READY` empty.

| Shelf | informed-average | informed-careful |
|---|---|---|
| rules 119 shelf at rules 120 (N = 25) | +5.67 [4.60, 6.79] / +5.04 [4.05, 6.06] | +10.86 [8.88, 12.93] / +8.27 [6.42, 10.11] |
| + Jeweler's Loupe (N = 26) | +4.84 [3.78, 5.88] / +5.61 [4.58, 6.67] | +10.60 [8.77, 12.51] / +8.67 [6.78, 10.61] |
| + Gravedigger's Spade (N = 26) | +5.16 [4.10, 6.23] / +4.88 [3.85, 5.95] | +9.64 [7.81, 11.55] / +7.42 [5.58, 9.38] |
| + both (N = 27) | +4.62 [3.67, 5.64] / +4.62 [3.62, 5.63] | +10.63 [8.72, 12.65] / +8.38 [6.43, 10.31] |

**Pick share** (R14, bar 1/(2N) = 1.85% at N = 27 to 25%), both readied: the Loupe takes 3% / 4% of first purchases
(average) and 4% / 3% (careful); the Spade 8% / 10% (average) and 10% / 11% (careful). Readied alone (N = 26, bar 1.92%):
the Loupe 5% / 7% and 4% / 6%, the Spade 10% / 11% and 10% / 11%.

**Decision: the Jeweler's Loupe and the Gravedigger's Spade go on the shelf; the Almanac is built and held back. The
shelf grows from 25 to 27 at rules 120** (`WORKSHOP_POOL_READY`).

- **Jeweler's Loupe: passes.** R7 holds pooled on both bases and for the careful player on both; the average player's
  interval reaches zero on 31337 only (+0.60 [-0.07, 1.29]) and is above it on 777001. It pays back in a median 2 floors.
  Readied, the store's gain stays inside the shelf's interval for both players on both bases, and it takes 3-7% of first
  purchases.
- **Gravedigger's Spade: passes pooled, with the Lodestone's and the Bellows' caveat.** R7 holds pooled on both bases
  (both intervals above zero); per player only the careful player on 31337 clears zero. It pays back in a median 1 floor.
  Readied, the store's gain stays inside the shelf's interval in all four cells, and it takes 8-11% of first purchases.
  If the owner wants R7 per player, unready it (`WORKSHOP_POOL_READY`) and move its hall room's walks to
  `checkedElsewhere`.
- **Both together:** each cell stays inside the shelf's interval, but the average player's on 31337 only just (+4.62
  against a lower bound of 4.60, a mean 1.05 floors lower). On 1000003 the drop is 0.42. A 27-relic shelf dilutes each
  stop's offer; the soak's buyer takes the Spade often, and its gain gifted is smaller than the Loupe's. (Corrected
  2026-12-09, "Shelf dilution at 27 relics" below: at 400 paired seeds on two bases the 27-relic shelf's gain is not
  below the 21-relic shelf's; the 1.05-floor gap was the 25-relic shelf drawing high on those 200 seeds.)
- **Almanac: fails R7.** It pays back at once (every run meets a rule floor on floor 4 or 5), but pooled its gain is
  +0.52 [-0.31, 1.38] / +0.27 [-0.57, 1.14], and the average player's is -0.36 / +0.21. A run meets a rule floor only
  every few floors, and three lights there do not change the run.
- **On the shelf.** Both have paintings for the stop (ST-7) from the local Z-Image-Turbo (`relics.zimage.manifest.json`,
  seeds 71260 and 71270, takes c02 and c03 in `relics.zimage.picks.json`). The soak test that wants every ready relic
  bought by a soak player within 8 seeds now names Hot Streak (uncommon, under the pick-share bar since rules 116) among
  the relics that may need the buyer that wants only it: with 27 on the shelf no soak player bought it in 12 seeds.
- **Survival.** `yarn gate:warden-reach` passes at rules 120 (10% misses: median floor 40, 94 Warden clears, 0 fell;
  15%: median 40, 63 cleared, 5 fell).
- **Reproduce.**

  ```
  yarn soak --relic-value --include-held --relics=jewelers_loupe,gravediggers_spade,almanac --choice=off --seeds=200 --jobs=6 --seed-base=<31337|777001> --players=informed-average,informed-careful
  yarn soak --ablate-store --seeds=200 --jobs=6 --seed-base=<31337|1000003> --pick-shares [--ready=jewelers_loupe,gravediggers_spade]
  ```

  The plain-shelf ablation and the `--ready` ones ran with `WORKSHOP_POOL_READY` empty (the `--ready` runs ready the
  named relics themselves). On the final tree (both ready, the blocks' soak invariants in) the relic-value runs on both bases
  and the plain ablation on both bases were run again: the same numbers to the last digit, 0 invariant violations.

### Soak violations chased, 2026-12-10 (rules 120 and the loom branch's 121)

Three invariant violations turned up in the rules-121 measurement runs (the loom relics' branch, d08de5fd, where the
shelf was still main's 27). One was a shipped bug, fixed at rules 122; two need a relic that is held back, and are
listed here as preconditions for readying it.

- **A Sleeper woke still vined: fixed at rules 122** (`SLEEPER_WAKES_CLEAN_FROM`, `sleeper-rules.ts`; 121 is the loom
  branch's number). The soak's "arena holds cover complete cohorts of at least two pairs: vined exposed a single pair"
  (informed-careful, Deep Pockets gifted, seed 1790633, floor 28). It reaches players on main: the same board replayed
  at rules 120 ends with one vined pair alone. The chain: a Sleeper matched on a short chain sleeps; the magpie
  (`magpie-rules.ts`) takes it back on a miss, face down, and it stays on the sleeping list; vines take it into a cohort
  of three pairs; a pop takes it and the other two pairs, the vines still on the removed cards; the turn's hold policy
  sees nothing held; then `applySleeperTurn`, after the realm, wakes the pair face down with `vined` still set. From
  rules 122 a woken card comes back free of frost, snow, vines, bloom and fuse. Hall room `sleeper-wakes-unheld`
  (the Spade digs the vined Sleeper on the turn it wakes); red before the fix at every walk, green after. Not changed,
  for the owner: a Sleeper the magpie took back keeps its place on the sleeping list. If a pop or a dig then takes it,
  it comes back at its wake turn; if it is still face down then, it counts as kept down
  (`sleepersKeptDownThisFloor`) though nothing kept it down.
  **Resolved at rules 124** (the owner's ruling, 2026-12-11): when the magpie steals a sleeping Sleeper back face
  down, the card leaves the sleeping list (`SLEEPER_STOLEN_LEAVES_LIST_FROM`, `sleeper-rules.ts`, applied at the theft
  in `turn-mismatch-rules.ts`). It no longer comes back at its wake turn after a pop or a dig took it, and its wake
  turn no longer counts it kept down. Rules 123 and older replay as before (opening shelves and whole soak runs at 120,
  122 and 123 hash the same before and after). Hall rooms `magpie-stolen-sleeper` (the bird steals it, the wake turn
  passes with nothing woken or kept down) and `magpie-stolen-sleeper-popped` (a chain's pop then takes it; it stays
  gone), both played with a real magpie and red at 123 on every walk; soak invariant "a Sleeper the magpie takes back
  sleeps no more (rules 124)". `sleeper-wakes-unheld` stays at 122 and no longer claims the magpie, which it does not play.
- **Spade and Kinship Knot (held back, rules 121 branch).** "the Gravedigger's Spade took 25-3-A,25-6-B, not one pair"
  (all held-back relics readied, informed-average, seed 2226178, floor 25). The Knot pairs two cards of one element
  and re-keys their old partners into a pair, as an Element-pairs floor does; the Spade then digs that new pair, which
  is right. The dug cells then take what lay beneath them (a Layers floor), so the invariant can no longer see the
  re-keyed cards, and it falls back to their old, different keys. With every held-back relic but the Knot readied the
  run is clean, and on main Element pairs never meets Layers (`dealMatchRule` deals Opposites on a two-deck floor).
  **Before the Knot is readied:** the Spade's invariant must judge one pair by the keys the dig saw (for example, the
  two cards being the leftover halves of the turned pair), not by the keys the cards had when the turn began.
- **Lead Apron and Powder Keg (the Keg is held back).** "a miss costs the tries it charged, as far as the bank covers
  them: paid 2 of 3" (Heavy Mallet gifted, all held-back readied, informed-average, seed 2218259, floor 15, d08de5fd;
  main's tree with its held-back relics readied plays that seed clean for both informed players). A Heavy miss at Fever
  is charged 2; the Apron's `missCost` takes it to 1 and the Keg's adds 1 back, so the bank pays 2. The Apron's
  `onMiss` records its spared life only when `charged < chargedBase`, which the Keg's extra life hides (2 is not under 2),
  so the trigger the invariant counts is missing. The Heavy Mallet plays no part. **Before the Keg is readied:** the
  Apron must compare the final charge against what it would have been without the Apron (or record its own step).

## Shelf dilution at 27 relics, 2026-12-09

Rules 117 to 120 grew the shelf from 21 relics to 27, one family at a time, and each relic was judged alone against the
shelf before it on 200 paired seeds. At rules 120 the store's gain for the average player on base 31337 came in at +4.62
floors, against +5.67 for the rules-119 shelf (25 relics), so the question was whether the pool's growth itself thins the
store. It does not, measured here; no rules changed.

**Method.** Every shelf was played on the current rules (120), so only the pool differs. `yarn soak --ablate-store
--unready=<ids>` (new, measurement only: `withRelicsUnready` in `scripts/soak-relic-value.ts`, the counterpart of
`--ready`, tested in `run-soak-relics.test.ts`) takes shipped pool relics off the ready set in every shard. 400 paired
seeds on bases 31337 and 1000003, the two informed players, store on and off. The shelves:

- 21 (rules 116): `--unready=compass_needle,masons_square,lodestone,bellows,jewelers_loupe,gravediggers_spade`
- 24 (rules 118): `--unready=bellows,jewelers_loupe,gravediggers_spade`
- 25 (rules 119): `--unready=jewelers_loupe,gravediggers_spade`
- 26 without the Spade: `--unready=gravediggers_spade`
- 27 (rules 120): no flag

Checks on the instrument:

- The store-off arm is identical seed by seed across every shelf. A shelf difference is therefore the store-on runs
  alone, `normal(x) - normal(21)` paired by seed.
- The first 200 seeds reproduce the rules-120 rows to the last digit. That covers +4.62 [3.67, 5.64] for 27, +5.67
  [4.60, 6.79] / +5.04 [4.05, 6.06] for the rules-119 shelf, and +4.84 [3.78, 5.88] for "+ Loupe".
- There were 0 invariant violations in 16,000 runs.

**Decision rule, fixed before the numbers were read.** The dilution counts as real for a player only if the
27-against-21 paired interval, pooled over both bases (800 pairs), excludes zero, and its mean has the same sign on each
base. The per-cell intervals are reported too. Four cells, each read at 95%, give about one chance in five that some
cell excludes zero by luck.

**Store gain** (store on minus off, floors, 95% bootstrap interval; base 31337 / base 1000003 / pooled):

| Shelf | informed-average | informed-careful |
|---|---|---|
| 21 (rules 116) | +4.77 [4.11, 5.43] / +4.33 [3.69, 5.00] / +4.55 [4.08, 5.03] | +10.28 [8.98, 11.59] / +8.77 [7.35, 10.14] / +9.52 [8.56, 10.48] |
| 24 (rules 118) | +5.67 [4.94, 6.39] / +5.28 [4.60, 6.01] / +5.48 [4.98, 5.99] | +10.72 [9.38, 12.05] / +8.91 [7.51, 10.36] / +9.81 [8.86, 10.77] |
| 25 (rules 119) | +5.41 [4.71, 6.14] / +4.75 [4.03, 5.45] / +5.08 [4.58, 5.59] | +10.11 [8.76, 11.51] / +8.83 [7.48, 10.21] / +9.47 [8.53, 10.44] |
| 26, no Spade | +5.21 [4.50, 5.92] / +5.06 [4.33, 5.81] / +5.13 [4.63, 5.66] | +10.32 [8.97, 11.71] / +9.11 [7.75, 10.48] / +9.71 [8.70, 10.67] |
| 27 (rules 120) | +5.03 [4.35, 5.74] / +4.51 [3.83, 5.25] / +4.77 [4.26, 5.27] | +10.67 [9.28, 12.07] / +8.06 [6.68, 9.45] / +9.37 [8.38, 10.35] |

**Paired difference against the 21-relic shelf** (store-on floors, same seed; base 31337 / base 1000003 / pooled):

| Shelf | informed-average | informed-careful |
|---|---|---|
| 24 | +0.90 [0.10, 1.68] / +0.95 [0.17, 1.74] / **+0.92 [0.39, 1.49]** | +0.44 [-0.91, 1.74] / +0.15 [-1.26, 1.54] / +0.29 [-0.68, 1.25] |
| 25 | +0.64 [-0.20, 1.48] / +0.42 [-0.37, 1.24] / +0.53 [-0.03, 1.10] | -0.17 [-1.54, 1.21] / +0.06 [-1.35, 1.49] / -0.05 [-1.02, 0.93] |
| 26, no Spade | +0.44 [-0.33, 1.17] / +0.73 [-0.10, 1.56] / +0.58 [0.04, 1.13] | +0.04 [-1.40, 1.49] / +0.34 [-0.96, 1.67] / +0.19 [-0.78, 1.18] |
| 27 | +0.26 [-0.54, 1.06] / +0.18 [-0.62, 0.99] / **+0.22 [-0.36, 0.79]** | +0.39 [-0.94, 1.72] / -0.70 [-2.22, 0.75] / **-0.16 [-1.17, 0.84]** |

**Verdict: the 27-relic shelf does not dilute the store against the 21-relic shelf.** All four cells include zero, and so
do both pooled intervals. The rules-120 alarm came from comparing two 200-seed samples:

- The rules-119 shelf (25 relics) drew high on base 31337's first 200 seeds: +5.67 there, +5.16 on the next 200.
- The 21-relic shelf itself gives +5.00 and +3.67 for the average player on the two halves of base 1000003.

A one-floor gap between two shelves on 200 seeds is within that noise.

**Post hoc, not a trigger.** These contrasts were not planned, so they are reported and not acted on:

- The rules-118 shelf (24 relics: the Needle, Mason's Square, the Lodestone) raised the average player's store gain by
  +0.92 [0.39, 1.49] pooled, with the same sign on both bases.
- The three relics after it gave that back. 27 against 24 is -0.70 [-1.31, -0.12] for the average player and -0.45
  [-1.47, 0.60] for the careful one.
- No one relic carries the loss:
  - 25 against 24 (the Bellows): -0.40 [-0.96, 0.14] average, -0.34 [-1.25, 0.63] careful.
  - 27 against 26 (the Spade): -0.36 [-0.90, 0.16] average, -0.35 [-1.31, 0.60] careful.
  - 27 against 25 (the workshop pair): -0.31 [-0.89, 0.26] average, -0.10 [-1.07, 0.86] careful.
- Each of these three single-step intervals includes zero.

**Why the gain holds: the six were swapped in one for one, and it is not a gold effect.** Figures are for the store-on
arm, both bases pooled, per run of the average player, from 21 to 24, 25 and 27. The careful player moves the same way.

- **Fewer of the old relics on offer, not fewer relics.**
  - All six additions are common, so the common bucket grew from 10 to 16. Cinder Heart is common since its rules-114
    rework; uncommon is 8 and rare 3.
  - Offers of the ten old commons fell from 10.07 a run to 8.52, 7.77 and 6.91. The six new ones made up the difference
    (0, 2.56, 3.09, 3.92), so the common bucket's total stayed at 10.1-11.1 offers a run.
  - Per 100 runs: stops it was offered at / affordable at / runs that bought it, 21 then 27:
    - Long Look: 128/60/37, then 97/38/17
    - Cartographer's Pin: 107/52/39, then 64/31/27
    - Cinder Heart: 113/47/23, then 69/30/11
    - Deep Pockets: 101/51/61, then 88/35/46
    - Mend Thread: 68/44/57, then 48/29/39
  - The uncommon bucket's draws barely change. Per 100 runs: Hot Streak 20 then 21 offers, the Gambler's Purse 22
    then 21, Moss Heart 49 then 48, Second Wind 57 then 55, Stasis Anchor 57 and 57, Bone Heart 57 then 53, Tide Heart 60 then 52.
  - The one large drop among them is the Tallow Candle (155, then 121). It is ranked (rules 116), and away from its rarity it shares
    one place with the other ranked relics in the common bucket, which the new commons now crowd.
- **The buyer buys as many relics, and swaps old for new.**
  - Relics a run: 4.96, 5.02, 4.99, 4.97. Purchases a run: 12.78, 13.34, 13.13, 12.94.
  - First purchases by what the relic acts on, 21 against 27: lives 2.12 / 2.04, knowledge 1.91 / 2.18, mistakes 0.24 /
    0.17, gold 0.19 / 0.13.
  - The planned buyer ranks lives first. The Spade acts on lives at the common price, so at 27 it is the relic the
    average player most often buys first (93 of 800 runs, against Mend Thread 91 and Deep Pockets 76; at 21 those two
    led with 130 and 129). Runs that bought it at all: 42 of 100 for the average player, 58 for the careful one. It
    takes the place of Deep Pockets, Mend Thread and the Frenzy Dial. Its gain when gifted is among the smallest of the
    six: +1.09 / +1.10 pooled, beside the Bellows' +1.41 / +1.01 and the Lodestone's +1.20 / +1.14. The Needle, Mason's
    Square and the Loupe gain +2.4 to +3.2.
  - That is the "buys worse relics" mechanism, at most. It is a property of the soak's fixed buyer order as much as of the
    shelf, and its effect is not separable from zero (27 against 26 above).
- **Not gold.**
  - Gold earned a run: 1082, 1145, 1117, 1082.
  - Gold on arrival at stops 0-4 (median): 84/178/203/238/240 at 21 and 84/178/205/235/245 at 27.
  - Gold at the end: 130 against 124. Rerolls 0.20 against 0.19, sells 1.24 against 1.29.
- **The pick-share bar barely moves with the pool.**
  - The same ten relics are under 1/(2N) at 21, 24 and 27: the Gilded Chain, the Interest Coin, the Tide and Bone Hearts,
    Second Wind, the Stasis Anchor, Hot Streak, Blood Price, the Minted Halo and the Glass Crown. The Lead Apron sits on
    the line.
  - None is over 25%.
  - Six of the ten are gold, score or rare relics, which the buyer's order (lives, knowledge, mistakes, gold, score)
    leaves unbought whatever the pool's size. The other four are uncommons: the Tide and Bone Hearts, Second Wind and
    the Stasis Anchor. They act on knowledge or mistakes, are affordable at 33-43% of their offers, and lose to the
    commons ahead of them in the buyer's order or price (a pick share near 1-2%).

**Hot Streak's exemption.** `POOL_SOAK_SELDOM_BOUGHT` in `run-soak-relics.test.ts` stays, and its comment now gives the
measured cause:

- Hot Streak is offered only on a streak, and it acts on gold, which the planned buyer ranks below lives, knowledge and
  mistakes.
- At 21 relics the average player already took it in 1 run of 100 (offered 20, affordable 11). At 27: offered 21,
  affordable 12, still 1 in 100.
- The pool's growth did not cause this, so removing relics would not lift it. Only a buyer that values gold, or a
  different Hot Streak, would.

**Survival.** No rules changed, so `gate:warden-reach` stands as it passed at rules 120.

**Growth plan for the pool.**

1. **No cap is needed for dilution's sake at 27.** The measured cost of six more relics is +0.22 / -0.16 floors against
   21, both indistinguishable from zero. Where the gain moves, it moves with which relics were added, not how many.
2. **Judge each addition against the shelf before it, on 400 paired seeds on two bases, pooled.** Use `--unready` on the
   current tree rather than a frozen copy, and read the pooled interval. 200-seed single-base comparisons swing about a
   floor between shelves that do not differ.
3. **Stop filling the common bucket.** All six additions landed there, so every new common thins the ten old ones; Long
   Look's offers fell by a quarter and the Pin's by two fifths. A relic that asks the run to build around it belongs in
   uncommon (8) or rare (3), whose draws (25-30% and 5-20% of places by act) are shared by fewer relics. A family that
   adds three commons at once should measure them together, as here, as well as alone.
4. **Watch the planned buyer, not only the shelf.** Its fixed order buys a common lives relic ahead of a stronger
   knowledge one (the Spade), and almost never buys gold. A new lives relic needs its gifted gain to be at least that of Deep
   Pockets and Mend Thread, or it may lower the store's measured gain by being bought first.
5. **Past about 30 shelvable relics, before growing further** (a judgement, not a measurement), one of these needs
   measuring first:
   - a fourth shelf place at stops from the second act on;
   - a draw weighted toward relics not yet shown this run.

   Either would be built and measured behind a flag the way `--unready` is, and either would need a new rules version, a hall
   room and replay hashes. Neither was built now, because no dilution was found to fix.

**Reproduce** (each about 7 minutes with `--jobs=7` on the VM):

```
yarn soak --ablate-store --seeds=400 --jobs=7 --seed-base=<31337|1000003> --players=informed-average,informed-careful [--unready=<ids>] --json=<out>.json
```

The command prints each shelf's store gain (normal minus none). The paired difference between two shelves is folded from
two `--json` files: per seed and player, `floorsCleared` of the `normal` arm on shelf x minus that on the 21-relic shelf
(the `none` arms are identical), then `bootstrapMean` (`scripts/soak-store-ablation.ts`) over the 400 seeds of a base,
or over the 800 of both bases pooled. The per-relic offer and purchase counts come from the same files (`relicLedger`,
`stops`, `stopChoice`) of the `normal` arm.

## The ban list, 2026-12-10

Competitor gap 4 (`COMPETITOR_GAPS_2026-12-08.md`): Replicat lets a player ban up to ten items from its pool. The shelf
holds 27 relics at rules 120 and keeps growing, so the ban list is built now (`src/shared/relic-ban-rules.ts`, mechanic
block `inventory.relic_bans`).

**What the player sees.** The Collection has a sixth section, Relics. It lists every relic a stop's shelf can offer, and
each card is the toggle: press to ban, press again to lift the ban. The rail badge reads "3/9 banned". A press the rules
would refuse is disabled, and its card says why: "Ban list full (9)" or "Keeps its rarity". The setup sheet says how many
relics are banned, so a run never starts with a list the player forgot. The Codex has an entry, "Banned relics".

**Why the Collection and not the setup sheet.** The sheet is a short modal of run choices (camp, Depth, vows, pace). A
27-card list would swamp it. The Collection already lays out a fitted grid of cards with a state chip, which is the shape
a ban list needs. Replicat keeps its ban list in its collection too. The list is a standing profile preference
(`SaveData.relicBans`) that every solo run and retry takes, so it is set once rather than once per run.

**The rules** (held in `legalRelicBans`, which `createNewRun` applies; the Collection only mirrors them):
- **Bannable:** only a relic the run's shelf can offer at some floor, the streak-only gambles included (`stopShelfPool`).
  A held-back relic cannot be banned. There is no per-relic "seen" record in the profile, so every shelvable relic is
  bannable from the first run.
- **Cap:** a third of that pool, never more than ten (`RELIC_BAN_LIMIT`). That is nine of 27 at rules 120. The cap reaches
  ten once the pool reaches 30.
- **Rarities:** off a streak, each rarity keeps at least three relics the shelf can draw at it, and one of its own. A
  ranked relic counts in every bucket (`rarity-rank-rules.ts`). Three draws of one rarity can therefore still fill the
  shelf without falling back to another rarity. At rules 120 this keeps one of the three rares (Minted Halo, Blood Price,
  Glass Crown) unbannable.
- **Where it acts:** a banned relic is left out of the shelf's candidates in one place (`stopShelfCandidates`). The
  opening shelf, its ranks, every reroll and the works-with swap all draw from that same list. The store is the only
  way a run gains a shelvable relic at rules 120 (the Miser's Purse is a Curio's, not the shelf's), so "never on the
  shelf" means "never held".
- **Before rules 113** (the rarity shelf) there is no list. A share key or a hand-built state naming one bans nothing.

**No rules bump, and the hashes are unchanged.** An empty list is stored as no field at all, on the run, in the save and in
the share key, and it filters nothing, so every existing run draws as before. This was checked by hashing, before and
after the change:
- the opening shelf, the offer ranks and two rerolls for 150 seeds x 6 floors x streak on/off, each on rules 54, 58,
  100, 109, 112-120;
- whole soak runs (average, wild, informed-average) on rules 113, 116, 118 and 120;
- the field set of a new run.

All hashes were identical. Only a run that bans something draws differently, and no run before this change had a list.
`GAME_RULES_VERSION` stays 120 and no baseline was reseeded.

**The share key** carries the list as a segment before the seed: `md1:classic:120:b<hex>:<seed>`, one bit per relic in
`RELIC_BAN_ORDER`. That order is append-only and its prefix is pinned in a test. The segment sits there on purpose. Every
build before this one reads keys with an unanchored pattern that ends at the seed. It would ignore a trailing segment and
play the seed with every relic on the shelf: a different run under the same key. With the segment before the seed, that
pattern finds no key and refuses it, which the test checks with the old pattern copied literally. A run without bans writes
exactly the key it always did. A shared run takes its bans from the key only, never from the receiver's profile. Carrying
the list in the key was preferred to marking the run unshareable: the seed stays reproducible, and the key stays short (at
most 11 hex digits).

**The record: a banned run stays on it.** A ban is variety, not power, and Replicat keeps banned runs on its record. It is
also open to every player alike, the way the camp preference is. The measurement below shows a small gain for the careful
player from a random list. It is about one floor, an eighth of what the store itself adds, and nothing for the average
player. That is the owner's to revisit if the global board ever shows banned runs pulling away.

**Measured** (`yarn soak --ablate-store --arms=none,normal,banned`, 400 paired seeds on each of bases 31337 and 1000003,
the two informed players). The `banned` arm is the normal store on a run started with a ban list. `--bans=10` draws a
random legal list per seed from its own die (`soakRelicBans`); clamped to the cap, that is nine relics on every run. The
second list, `--ban-list=`, is the nine weakest by the earlier pick shares (Hot Streak, Blood Price, Minted Halo, Tide
Heart, Second Wind, Gilded Chain, Interest Coin, Stasis Anchor, Bone Heart): the list a player would pick to concentrate
the shelf. A ten-relic list is not legal on a 27-relic pool, so nine, the legal maximum, was measured.

Instrument checks:
- The `none` and `normal` arms reproduce the shelf-dilution rows to the last digit: +5.03 / +4.51 floors (average) and
  +10.67 / +8.06 (careful); pooled +4.77 [4.27, 5.28] and +9.37 [8.42, 10.35].
- There were 0 invariant violations in 9,600 runs, including the new "a banned relic is never on a stop's shelf".

Banned minus normal, floors cleared, paired by seed (95% bootstrap; base 31337 / base 1000003 / pooled over 800 pairs):

| List | informed-average | informed-careful |
|---|---|---|
| Random, 9 relics | +0.49 [-0.33, 1.33] / +0.31 [-0.52, 1.15] / **+0.40 [-0.18, 0.99]** | +0.54 [-0.89, 1.95] / +1.73 [0.28, 3.16] / **+1.13 [0.10, 2.12]** |
| Weakest nine | -0.29 [-1.06, 0.49] / -0.10 [-0.84, 0.61] / **-0.19 [-0.72, 0.34]** | +0.69 [-0.89, 2.24] / +0.70 [-0.87, 2.22] / **+0.70 [-0.34, 1.79]** |

Relics bought per run barely move (average 4.97 to 4.93, careful 6.32 to 6.20). Gold left at the end rises by 3-9.

**Verdict: bans do not break the store.** No list lowers the store's gain for either player; every interval for the
average player spans zero. The decision rule of the dilution study is that the pooled interval excludes zero and both
bases agree in sign. By that rule, a random nine-relic list is a real gain for the careful player: +1.13 floors, about 12%
of the store's +9.37. The weakest-nine list, the one built to concentrate the shelf, gains less and is not separable from
zero. The likely reason: a random list mostly removes commons (16 of the 27), so the relics left at each rarity are
offered more often. This was not tested further. Revisit the cap only if the global record shows banned runs pulling ahead.

**Checked by:**
- `relic-ban-rules.test.ts`: the cap and the rarities; the share key and the old pattern refusing it; an empty list
  drawing as none; 300 seeds x 3 floors with rerolls never shelving a banned relic, while the same stops without the list
  shelve them hundreds of times.
- The soak's banning player (`SOAK_PLAYERS.banning`, a full random legal list every run) and its invariant.
- Three hall rooms (`relic-bans`, `-deep`, `-endless`): a stop and four rerolls at the Gate, in the deep and in Endless,
  each walked at its own seed and at the two reseeds.
- `e2e/relic-bans.spec.ts`: bans two relics in the Collection, reads them on the setup sheet, and finds them on the run.

**Reproduce:**

```
yarn soak --ablate-store --arms=none,normal,banned --seeds=400 --jobs=6 --seed-base=<31337|1000003> --players=informed-average,informed-careful [--bans=10 | --ban-list=<ids>] --json=<out>.json
```

The pooled rows fold both `--json` files per seed and player: `floorsCleared` of `banned` minus `normal`, then the
bootstrap over 800 pairs.

## Rules 123 (built as 121): the loom relics, uncommons that bend a pair or show one, 2026-12-09

**Renumbered.** This family was built and measured as rules 121 on its own branch (`d08de5fd`). Main went from 120 to
122 (the Sleeper-wake fix) without it, so the family's gate is rules 123 (`LOOM_POOL_FROM`), and 121 was never a shipped
number. The figures in this section are the rules-121 measurements, kept as measured. The Pendulum ships at 123 (see
"Rules 123: the Pendulum on the shelf" below); the Knot and the Chain stay held back.

The shelf-dilution study ends by asking new relics to stay out of the common bucket. Rules 121 (`GAME_RULES_VERSION`
121) adds a family, `loom` (`src/shared/relic-pool-loom.ts`), of three uncommons, each with an effect the board shows:

- **Kinship Knot** (lives). Once a floor, on a floor with no match rule, two cards of one element match although their
  pictures differ. Their two old partners become a pair (the Element pairs re-key, `rekeyElementPair`) and light until
  the next flip. It asks which card to guess with: one of the first card's element.
- **Pendulum** (knowledge). Every third card turned on a floor lights its partner until the next flip, four times a
  floor. It asks which card to turn on the beat: one whose partner is not known.
- **Surveyor's Chain** (knowledge). A match whose two cards share a row or a column lights the face-down cards between
  them until the next flip (a turn of two cards; a Triples three has no one line). It asks which known pair to take
  first: the one with the most unknown cards between.

Rejected before building: more free-miss relics (Plumb Line and Scout's Cord failed R9: misses are rare early), cards
that move, random or periodic lights, pop and gold relics. Each relic is gated on the rules version and on being ready
and held (`poolRelicLive`). The Knot's re-key is a new seam (`kinPairs` in `relic-pool-hooks.ts`, read by
`tilesMatchOnBoard` in the turn and the flip).

**Decision rule, fixed before the 400-seed numbers were read.** A relic ships only if it passes every bar of the brief:

- **R7:** pooled over both players and both bases (1,600 pairs), the gifted gain's 95% interval is above zero. Per-player
  results are reported, as for the Lodestone, the Bellows and the Spade.
- **R9:** for both players, the median payback is at most 2 floors.
- **Lives:** a lives relic's pooled gifted gain must be at least Deep Pockets' and Mend Thread's from the same runs.
- **Store gain:** readied, the store's gain stays inside the 27-relic shelf's interval (average +4.77 [4.26, 5.27],
  careful +9.37 [8.38, 10.35], pooled over both bases). Because rules 121 reseeds every floor, the 27-relic shelf is also
  measured at 121 and the paired difference is reported.
- **Pick share:** per player, pooled over both bases, between 1/(2N) and 25%. Either player under 1/(2N) fails it, the
  reading the four gold relics were held to at rules 116.

One retune per relic was allowed, on base 31337 only, from a 100-seed probe. Base 1000003 was left for confirmation.

**The probe and the one retune** (100 seeds, base 31337 only):
- **Pendulum:** passed R7 and R9 as built.
- **Surveyor's Chain:** gained nothing (-1.03 pooled). Its 19 invariant violations were a real bug: it fired on a Triples three, whose three cards have no one line. The rule now answers only a turn of two cards. That is a fix, not a retune.
- **Kinship Knot:** gained floors (+2.23) but paid back in a median 5 floors. Its one retune was a soak player that spends the tie early, opening on an unknown card that has a kin to tie to. It lowered the gain to +0.63 and still paid back in 4-5 floors, so it was reverted.
- **The Knot's invariant:** its one violation was a false positive. A pop took the two re-keyed partners, then a Spiral ring sealed and dealt fresh cards into their cells. The invariant now accepts a tied pair left with two cards or with none, never with one.

**Relic value** (`yarn soak --relic-value --include-held --relics=kinship_knot,pendulum,surveyors_chain,deep_pockets,mend_thread --choice=off`, 400 paired seeds, cap 60, floors gained when gifted at the first stop with the store off; base 31337 / base 1000003 / pooled; store off: average 12.36 / 11.77 floors, careful 19.61 / 19.07; 0 invariant violations in 9,600 runs):

| Relic | informed-average | informed-careful | Both players | R9 median payback (paid) |
|---|---|---|---|---|
| Kinship Knot | +1.58 [1.07, 2.09] / +2.42 [1.90, 2.92] / +2.00 [1.64, 2.35] | +3.57 [2.36, 4.78] / +3.54 [2.34, 4.79] / +3.55 [2.72, 4.41] | +2.57 / +2.98 / **+2.77 [2.32, 3.25]** | 5 / 5 floors (82-90%): **fail** |
| Pendulum | +2.48 [1.88, 3.10] / +3.37 [2.72, 4.01] / +2.92 [2.48, 3.38] | +7.35 [5.80, 8.87] / +7.91 [6.43, 9.34] / +7.63 [6.56, 8.71] | +4.92 / +5.64 / **+5.28 [4.68, 5.87]** | 1 / 1 floor (100%): pass |
| Surveyor's Chain | +0.00 [-0.49, 0.46] / +0.14 [-0.37, 0.66] / +0.07 [-0.28, 0.41] | -0.08 [-1.17, 1.01] / +0.97 [-0.11, 2.10] / +0.45 [-0.36, 1.24] | -0.04 / +0.56 / **+0.26 [-0.16, 0.69]** | 2 / 2 floors (97-100%): pass |
| Deep Pockets (reference) | +0.83 / +0.87 / +0.85 [0.68, 1.03] | +1.59 / +2.12 / +1.85 [1.49, 2.25] | **+1.35 [1.15, 1.57]** | 2 / 2 |
| Mend Thread (reference) | +0.91 / +0.97 / +0.94 [0.75, 1.13] | +1.76 / +2.26 / +2.01 [1.64, 2.41] | **+1.47 [1.26, 1.70]** | 2 / 2 |

The report flags the Pendulum `dominant`. That is not one of ST-4's bars, as with the Bellows and the Loupe.

**Store ablation** (`yarn soak --ablate-store --pick-shares [--ready=pendulum]`, 400 paired seeds, the two informed players; store on minus store off, floors; base 31337 / base 1000003 / pooled). The store-off arm is identical seed by seed in both shelves. The Knot and the Chain were not ablated, because each had already failed R9 or R7.

| Shelf at rules 121 | informed-average | informed-careful |
|---|---|---|
| 27 relics (the rules-120 shelf) | +3.95 [3.30, 4.60] / +5.31 [4.57, 6.04] / +4.63 [4.13, 5.13] | +10.71 [9.19, 12.26] / +9.34 [7.96, 10.81] / +10.03 [8.96, 11.09] |
| + Pendulum (N = 28) | +4.49 [3.78, 5.20] / +5.68 [4.96, 6.42] / +5.09 [4.57, 5.62] | +10.04 [8.59, 11.48] / +10.27 [8.73, 11.89] / +10.15 [9.07, 11.21] |
| Paired difference, + Pendulum minus 27 (store-on floors) | +0.54 [0.09, 1.00] / +0.38 [-0.08, 0.87] / +0.46 [0.12, 0.81] | -0.67 [-1.59, 0.24] / +0.93 [0.04, 1.82] / +0.13 [-0.49, 0.78] |

**Pick share** (R14, N = 28, bar 1/(2N) = 1.79%): the Pendulum takes 1.14% / 0.93% (21 of 1,839 and 17 of 1,829 first purchases) for the average player, pooled 1.04%. For the careful player it takes 0.94% / 0.83% (22 of 2,346 and 19 of 2,302), pooled 0.88%. Both players are under the bar on both bases.

**Decision: no loom relic goes on the shelf; all three are built and held back. The shelf stays at 27 at rules 121** (`LOOM_POOL_READY` is empty). (Superseded at rules 123 for the Pendulum: see "Rules 123: the Pendulum on the shelf".)

- **Kinship Knot: fails R9.** It is the strongest lives relic measured, about twice Deep Pockets and Mend Thread gifted, so the lives bar holds. But the tie answers a guess: a player who remembers well seldom turns two unknown cards of one element. The median payback is 5 floors for both players, and 10-18% of the gifted runs never used it.
- **Pendulum: fails the pick-share bar only.** It gains the most floors of any relic measured since ST-4, pays back at once, and readied it keeps the store's gain. The pooled means sit inside the 27-relic shelf's interval at rules 120 for both players, and the paired difference against the 27-relic shelf at 121 is +0.46 [0.12, 0.81] (average) and +0.13 [-0.49, 0.78] (careful). But the soak's planned buyer ranks a knowledge relic behind lives, and an uncommon costs 9: it buys the Pendulum in about 1% of first purchases. The same thing holds back the four gold relics. Two of the brief's rules conflict here: new relics must be uncommon or rare, yet an uncommon knowledge relic cannot reach 1/(2N) with this buyer. That is the owner's call. The choices are to lower the bar for uncommons and rares (whose draw is 25% or 5% of places), to have the buyer weigh measured value, or to shelve the Pendulum as a common. Readying it needs only `LOOM_POOL_READY = ['pendulum']` and a hall room. The room's draft walks the floor's first two cards (no light), the third (its partner lights) and the sixth.
- **Surveyor's Chain: fails R7.** Pooled +0.26 [-0.16, 0.69]. It fires and pays back in 2 floors. The likely reason it gains nothing (not measured) is that the cards between a match in line are mostly ones the player has already seen.
- **Survival.** The reseed at rules 121 keeps `yarn ship:check` green, including the survival gate (`sim-survival --rates 0.1,0.15 --check`). Twelve ledger notes that quote the census gained a rules-121 line, and Stasis Anchor (uncommon, under the pick-share bar) joined Hot Streak among the relics a soak test may buy with the buyer that wants only it.
- **Replay.** A replay hash of 8 players × 12 seeds × 24 floors at rules 116 to 120 was taken before the change and again on the final tree. Store on; no gift, and each of the six relics shipped since 117 gifted; the three new relic-ledger keys stripped. Both hashes have 35 lines and they are identical, so rules 120 and older replay unchanged.
- **Reproduce.**

  ```
  yarn soak --relic-value --include-held --relics=kinship_knot,pendulum,surveyors_chain,deep_pockets,mend_thread --choice=off --seeds=400 --jobs=4 --seed-base=<31337|1000003> --players=informed-average,informed-careful --json=<out>.json
  yarn soak --ablate-store --seeds=400 --jobs=4 --seed-base=<31337|1000003> --players=informed-average,informed-careful --pick-shares [--ready=pendulum] --json=<out>.json
  ```

  The pooled intervals and the paired difference are folded from the `--json` files the way the shelf-dilution section describes (`bootstrapMean`). All runs were on the final tree.

## Pick share and the buyer (2026-12-10)

The question: ST-4's pick-share bar asks each shelvable relic to take between 1/(2N) and 25% of first purchases in the
store ablation. Does it fail good relics because of the soak's buyer rather than because of the relics? The planned buyer
ranks relics by what they act on: lives, then knowledge, mistakes, gold and score. Two kinds of relic fail the bar under it:

- The four gold candidates (Cornerstone, Stasis Seal, Heavy Mallet, Clean Sweep) take 1-1.7% of first purchases.
- The Pendulum is an uncommon knowledge relic (rules 121, held back). It gains +5.28 floors when gifted and pays back in
  1 floor, but takes about 1% of first purchases against a 1.79% bar.

This is measurement only. No relic was readied and no rule changed. Every run is on **rules 121** (the loom branch,
`d08de5fd`), with the 27-relic shelf. Main has since moved to rules 122 (a Sleeper-wake fix). These figures were not
re-measured there.

**How.**

- **The value buyer.** `yarn soak --ablate-store --buyer=value` is new and measurement only (`scripts/soak-store-ablation.ts`,
  `plannedValues` in `run-soak.ts`). It is the same planned buyer with one change: it ranks relics by a measured value
  table (`ABLATION_BUYER_VALUES`) instead of by what they act on. Everything else is kept:
  - the miss first when the bank is two below its cap;
  - the blueprint's ingredients;
  - rerolls, sells and set-asides, where "a relic it wants" means a value of at least 0.5 floors (the `useless` line of
    `flagRelicValues`);
  - consumables.

  It is not the one-relic `value` buyer of `--relic-value`'s phase B. The default (`--buyer=category`) is byte-identical:
  stdout and `--json` of a small ablation match the tree before the change, and the 400-seed category run on base 31337
  reproduces the rules-121 runs seed for seed.
- **The value table.** `yarn soak --relic-value --include-held --choice=off --seeds=200 --seed-base=777001`, per player.
  Base 777001 lies outside the ablation's two bases, so the table is not fitted to the seeds it is tested on.
  - A floors relic is worth its paired floors gained when gifted at the first stop with the store off. The careful
    player's intervals are about ±1.5 floors, so the middle of its order is partly noise.
  - A gold relic is worth the gold it earned when gifted, times the store's average floors per gold spent. That rate is
    the category buyer's store gain over the gold it spent, on the 27-relic shelf with both test bases pooled: 4.63 floors
    for 944 gold (0.49 per 100 gold) for the average player, and 10.02 for 1,978 (0.51) for the careful one.
  - A score relic is worth 0.
- **The table at a glance.**
  - Pendulum leads both tables: 2.64 for the average player, 7.57 for the careful one.
  - The floors relics follow at 0.34-2.20 (average; the Stasis Anchor alone at 0.00) and 0.64-4.72 (careful).
  - The gold relics sit at 0.07-0.31 (average) and 0.10-0.55 (careful).
  - The two tables disagree in the middle. The careful player's table ranks the Tide and Bone Hearts 4th and 6th; the
    average player's ranks them near the bottom, and the other way round for Second Wind and the Lead Apron.
- **A cross-check of the gold rate that was not used.** A store-on gift (`--gift-arm=normal`, new) of every gold relic
  reads -0.29 to -2.10 floors. That is no evidence of worth: the same gift costs Deep Pockets +0.14 / -0.69 and Mend
  Thread -0.10 / -1.93, because a gift fills a slot the buyer would have filled, and each interval is about ±1.2-2 floors.
  The Pendulum shows how a store-off table overstates what a relic adds once the store runs: +2.64 / +7.57 store-off
  against +0.80 / +0.99 store-on.
- **Break-even for gold.** For a gold relic to rank at the median floors relic, the store would have to turn its gold into
  floors at 3 to 5 times its average rate. That is 3.0x (Interest Coin) and 3.5x (Cornerstone) for the average player,
  and 4.3x and 5.3x for the careful one.
- **The decision rule**, fixed before the value-buyer numbers were read
  (`/mnt/d/agent-work/memory-dungeon/2026-12-10-buyer/decision-rule.txt`):
  1. A relic is LOW because of the buyer if it is LOW under the category buyer and within the bars under the value buyer,
     for both players.
  2. The value buyer counts as a fair comparison only if it is not a worse shopper. Its paired store-on floors minus the
     category buyer's must have an upper bound above 0 for both players.
  3. A candidate would pass under the value buyer if its share is within the bars for both players and its shelf's store
     gain stays inside the 27-relic shelf's interval under the same buyer.
  4. The bar measures the buyer if at least half of the category-LOW relics leave LOW under the value buyer, or the LOW
     set changes by more than half.

  The rule for gold was amended after the store-on gift and the category folds were read, and before any value-buyer
  number. That amendment says in advance that the gold relics' LOW under the value buyer follows from the table.
- **Runs.** 400 paired seeds on bases 31337 and 1000003, informed-average and informed-careful, store on and off, pooled
  over both bases (800 pairs). Three category runs were reused from the rules-121 section, which played them on the same
  tree: the 27-relic shelf on base 1000003, and + Pendulum on both bases. Thirteen were played new, each at `--jobs=6`:
  - Five category runs. One of them re-plays the 27-relic shelf on base 31337 and matches the earlier file seed for seed.
    They started at load 19.8-49.7, and the store-on gift ran beside all five.
  - Eight value runs, each started below load 24 (21.7-24.0).
- **Instrument checks.** There were 0 invariant violations in 25,600 ablation runs. The store-off arm is identical seed by
  seed across both buyers and all four shelves. `--buyer=value` gives the same runs at `--jobs=1` and `--jobs=2`.

**Store gain** (store on minus off, floors, 95% bootstrap interval; base 31337 / base 1000003 / pooled):

| Buyer | Shelf | informed-average | informed-careful |
|---|---|---|---|
| category | 27 | +3.95 [3.30, 4.60] / +5.31 [4.57, 6.04] / **+4.63 [4.13, 5.13]** | +10.71 [9.19, 12.26] / +9.34 [7.96, 10.81] / **+10.03 [8.96, 11.09]** |
| category | + Pendulum | +4.49 [3.78, 5.20] / +5.68 [4.96, 6.42] / **+5.09 [4.57, 5.62]** | +10.04 [8.59, 11.48] / +10.27 [8.73, 11.89] / **+10.15 [9.07, 11.21]** |
| category | + gold four | +4.47 [3.79, 5.17] / +5.69 [4.95, 6.44] / **+5.08 [4.58, 5.59]** | +9.77 [8.30, 11.20] / +10.59 [9.03, 12.20] / **+10.18 [9.08, 11.28]** |
| category | + all five | +4.76 [4.08, 5.50] / +5.63 [4.89, 6.40] / **+5.20 [4.68, 5.72]** | +9.79 [8.30, 11.27] / +9.81 [8.34, 11.33] / **+9.80 [8.72, 10.89]** |
| value | 27 | +5.77 [4.88, 6.71] / +7.00 [6.16, 7.90] / **+6.39 [5.73, 7.01]** | +11.39 [9.89, 13.00] / +11.04 [9.50, 12.55] / **+11.22 [10.15, 12.35]** |
| value | + Pendulum | +6.12 [5.21, 7.08] / +7.64 [6.81, 8.55] / **+6.88 [6.21, 7.55]** | +12.69 [11.00, 14.35] / +12.04 [10.52, 13.59] / **+12.37 [11.22, 13.50]** |
| value | + gold four | +5.30 [4.52, 6.06] / +5.98 [5.17, 6.79] / **+5.64 [5.08, 6.25]** | +12.27 [10.55, 13.99] / +11.23 [9.63, 12.80] / **+11.75 [10.59, 12.92]** |
| value | + all five | +6.35 [5.50, 7.21] / +6.22 [5.36, 7.07] / **+6.29 [5.69, 6.94]** | +12.31 [10.75, 13.90] / +11.82 [10.33, 13.35] / **+12.07 [10.92, 13.18]** |

**Value buyer minus category buyer** (store-on floors, the same shelf and seed; base 31337 / base 1000003 / pooled):

| Shelf | informed-average | informed-careful |
|---|---|---|
| 27 | +1.82 [0.94, 2.69] / +1.70 [0.83, 2.62] / **+1.76 [1.15, 2.38]** | +0.68 [-0.78, 2.16] / +1.70 [0.41, 2.95] / **+1.19 [0.27, 2.17]** |
| + Pendulum | +1.63 [0.70, 2.55] / +1.96 [1.07, 2.85] / **+1.79 [1.13, 2.43]** | +2.65 [1.17, 4.15] / +1.77 [0.44, 3.12] / **+2.21 [1.24, 3.22]** |
| + gold four | +0.82 [0.04, 1.59] / +0.29 [-0.56, 1.12] / **+0.56 [-0.01, 1.14]** | +2.50 [1.01, 4.02] / +0.65 [-0.75, 2.00] / **+1.57 [0.53, 2.60]** |
| + all five | +1.58 [0.73, 2.40] / +0.60 [-0.30, 1.48] / **+1.09 [0.48, 1.73]** | +2.52 [0.97, 4.02] / +2.01 [0.64, 3.39] / **+2.27 [1.24, 3.31]** |

**Each shelf against the 27-relic shelf, the same buyer** (store-on floors, paired by seed; pooled over both bases):

| Buyer | Shelf | informed-average | informed-careful |
|---|---|---|---|
| category | + Pendulum | +0.46 [0.12, 0.81] | +0.13 [-0.49, 0.78] |
| category | + gold four | +0.45 [-0.09, 1.00] | +0.15 [-0.86, 1.17] |
| category | + all five | +0.57 [0.01, 1.11] | -0.23 [-1.23, 0.79] |
| value | + Pendulum | +0.50 [-0.04, 1.03] | +1.15 [0.32, 2.00] |
| value | + gold four | **-0.75 [-1.42, -0.07]** (31337 -0.47 [-1.43, 0.49], 1000003 -1.03 [-1.99, -0.11]) | +0.53 [-0.50, 1.56] |
| value | + all five | -0.10 [-0.78, 0.59] | +0.85 [-0.30, 1.95] |

**(a) Pick share on the current shelf** (N = 27, bar 1.85%; pooled over both bases; first purchases: category 3,640 /
4,657, value 3,922 / 5,189; average / careful):

| Relic | category | value | Relic | category | value |
|---|---|---|---|---|---|
| Deep Pockets | 9.42% / 9.92% | 6.27% / **1.56%** | Second Wind | **0.58% / 0.49%** | 6.78% / **1.68%** |
| Gilded Chain | **1.59% / 1.29%** | **1.30% / 0.98%** | Gambler's Purse | 2.83% / 2.92% | **1.40%** / 1.98% |
| Long Look | 4.07% / 3.56% | 6.99% / 8.67% | Lead Apron | **1.79% / 1.61%** | 4.11% / **1.06%** |
| Tallow Candle | 3.10% / 3.01% | 8.98% / 4.10% | Conduit Coil | 5.77% / 6.33% | **0.99%** / 4.59% |
| Cinder Heart | 2.25% / 2.06% | **0.56%** / 5.86% | Stasis Anchor | **1.43% / 1.16%** | **0.20% / 0.94%** |
| Tide Heart | **0.88% / 0.77%** | **0.59%** / 7.36% | Cartographer's Pin | 6.43% / 5.97% | 2.98% / 5.16% |
| Moss Heart | 5.96% / 7.43% | 6.65% / 4.20% | Hot Streak | **0.19% / 0.15%** | **0.18% / 0.12%** |
| Bone Heart | **1.32% / 1.31%** | **0.38%** / 6.92% | Blood Price | **0.05% / 0.02%** | **0.05% / 0.00%** |
| Minted Halo | **0.25% / 0.26%** | **0.18% / 0.13%** | Mend Thread | 8.52% / 9.64% | 8.67% / **1.43%** |
| Frenzy Dial | 8.19% / 8.93% | 9.23% / 7.07% | Compass Needle | 5.16% / 5.15% | 8.72% / 8.46% |
| Glass Crown | **0.05% / 0.04%** | **0.08% / 0.04%** | Mason's Square | 5.14% / 4.83% | 7.93% / 8.42% |
| Interest Coin | **1.43% / 0.88%** | **1.27% / 1.31%** | Lodestone | 5.08% / 4.47% | **1.22%** / 2.47% |
| Bellows | 4.89% / 4.10% | 3.72% / 2.56% | Jeweler's Loupe | 4.48% / 3.82% | 4.74% / 8.86% |
| Gravedigger's Spade | 9.15% / 9.86% | 5.81% / 4.05% | | | |

Bold is LOW. No relic is HIGH under either buyer.

- **LOW under both buyers, for both players (7).** The four shipped gold relics, the two score relics and the Stasis
  Anchor. These are the bottom of both orders: the Anchor's table value is 0.00 for the average player.
- **LOW under category only.** Four relics are LOW under the category buyer and within the bars for one player under the
  value buyer: the Tide Heart and the Bone Heart (careful), and Second Wind and the Lead Apron (average). They are the
  relics on which the two tables disagree.
- **LOW under value only.** The value buyer makes LOW relics of its own:
  - for the average player, the Cinder Heart, the Gambler's Purse, the Conduit Coil and the Lodestone;
  - for the careful player, Deep Pockets and Mend Thread, which the category order puts first.
- **Relics bought, rerolls and sells.** The value buyer buys more relics per run (5.39 against 4.98 for the average
  player, 7.27 against 6.47 for the careful one), rerolls a little more for the average player (0.28 against 0.18; 0.17
  and 0.18 for the careful one) and sells more (1.67 and 3.38 a run, against 1.27 and 2.60).

**(b)-(d) The candidates' pick shares** (pooled; average / careful; bar 1.79% with the Pendulum alone, 1.61% with the gold
four, 1.56% with all five):

| Shelf | Relic | category | value | Per 100 runs: offered / affordable / runs bought (category → value) |
|---|---|---|---|---|
| + Pendulum | Pendulum | **1.04% / 0.88%** | 6.24% / 6.93% | average 46/15/5 → 45/17/31; careful 82/17/5 → 77/18/46 |
| + gold four | Cornerstone | **0.77% / 0.68%** | **1.00% / 0.76%** | average 45/25/4 → 47/25/5; careful 72/24/4 → 74/27/5 |
| + gold four | Stasis Seal | **0.47% / 0.53%** | **0.50% / 0.46%** | average 39/20/2 → 42/19/2; careful 69/21/3 → 67/20/3 |
| + gold four | Heavy Mallet | **0.63% / 0.72%** | **0.71% / 0.48%** | average 40/21/3 → 44/23/3; careful 67/21/4 → 66/22/3 |
| + gold four | Clean Sweep | **0.69% / 0.47%** | **0.60% / 0.61%** | average 44/22/3 → 42/21/3; careful 73/23/3 → 69/22/4 |
| + all five | Pendulum | 1.70% / **1.46%** | 6.41% / 6.82% | average 50/16/8 → 45/17/32; careful 87/18/9 → 80/18/45 |
| + all five | Cornerstone, Seal, Mallet, Sweep | **0.43-0.91%** | **0.41-1.07%** | each bought in 2-5 runs of 100 under either buyer |

The gold candidates' shares here (0.4-1.1%) are below the rules-116 figures (1-1.7%). The pool is larger now (31 relics
against 22), so each one is offered less.

**Reading the decision rule.**

- **Rule 2: the value buyer is fair.** It is a better shopper than the category buyer on every shelf. On the current
  shelf it adds +1.76 [1.15, 2.38] floors for the average player and +1.19 [0.27, 2.17] for the careful one, pooled. Every
  pooled interval is above zero except "+ gold four" for the average player, at +0.56 [-0.01, 1.14].
- **Rule 1: no relic is LOW "because of the buyer" for both players at once.** The reason is that the two players' value
  tables disagree about the middle of the shelf. For one player, four category-LOW relics leave LOW.
- **Rule 4 is not met, for either player.**
  - Of the 11 category-LOW relics, 2 leave LOW for each player; 7 of the 11 stay LOW under both buyers.
  - The value buyer's LOW set differs from the category buyer's by 6 of its 13 members for the average player (2 leave,
    4 enter; 46%) and by 4 of its 11 for the careful player (2 leave, 2 enter).
  - What moves is the middle of the list: relics either order ranks low.
- **The Pendulum passes under the value buyer** (rule 3).
  - Its share is 6.24% / 6.93% alone and 6.41% / 6.82% with all five.
  - Its shelf's store gain under the value buyer is +6.88 / +12.37 against +6.39 [5.73, 7.01] / +11.22 [10.15, 12.35] for the 27
    relics. That is inside for the average player and above the top of the interval for the careful one.
  - Its paired difference against the 27 under the same buyer is +0.50 [-0.04, 1.03] (average) and +1.15 [0.32, 2.00]
    (careful).
  - Its share rises by construction, since the table ranks it first. Its gain is the part that is not circular: under
    either buyer, a shelf with the Pendulum is at least as deep as one without it.
- **The gold four stay LOW under both buyers** (rule 3 fails). This was stated before the runs: their measured value is
  a third to a fifth of the median floors relic's. Under the value buyer the gold four also cost the average player
  -0.75 [-1.42, -0.07] floors against the 27 (-0.47 and -1.03 on the two bases), and their shelf's gain (+5.64) falls
  below the 27's interval. That is post hoc, but it is the first measured sign of gold relics diluting a shelf. Under the
  category buyer the same contrast is +0.45 [-0.09, 1.00]. The careful player's is +0.53 [-0.50, 1.56].

**Conclusion: the bar measures the buyer's order and the relic together.**

- **What a relic's share is.** It is where the buyer ranks the relic, times how often the shelf offers it affordably. It
  is not a measure of the relic's worth. Change the ranking and the middle of the LOW list changes (4 to 6 relics): the
  category buyer's LOW relics include knowledge and mistakes relics its order buries, and the value buyer's include
  common lives relics its table ranks low.
- **The Pendulum fails only because of the buyer.** It is held back by the category order and nothing else. A buyer that
  ranks it by its measured gain buys it in a third to a half of runs, and the store gains as much or more with it on the
  shelf.
- **The gold four fail on worth.** Valued by what their gold buys at the store's average rate, they are worth 0.07-0.55
  floors. A buyer that knew this would still pass them, and one did. A gold relic needs a store that turns its gold
  into floors at 3 to 5 times the average rate before any buyer should prefer it. Under the value buyer the four also
  measurably thin the shelf for the average player.
- **What the bar is.** As a ship gate, the pick-share bar is a property of the soak's buyer as much as of the shelf. It is
  read best as "the buyer we model would ever take this", next to R7 (gifted gain) and the store gain, which measure
  worth. Whether to keep the bar, judge it under the value buyer, or exempt a relic that passes R7, R9 and the store gain
  (the Pendulum) is the owner's call. Nothing was readied here. (Later: the Pendulum is readied on a branch with that exemption; see "Rules 123: the Pendulum on the shelf".)

**Reproduce** (each ablation about 12-25 minutes at `--jobs=6` on the VM under load 22-50; each `--relic-value` run over an hour):

```
yarn soak --relic-value --include-held --relics=<the 27>,pendulum,cornerstone,stasis_seal,heavy_mallet,clean_sweep --choice=off --seeds=200 --jobs=6 --seed-base=777001 --players=informed-average,informed-careful --json=<out>.json
yarn soak --relic-value --include-held --relics=<gold relics>,deep_pockets,mend_thread,pendulum,cartographers_pin --gift-arm=normal --choice=off --seeds=200 --jobs=4 --seed-base=777001 --players=informed-average,informed-careful --json=<out>.json
yarn soak --ablate-store --seeds=400 --jobs=6 --seed-base=<31337|1000003> --players=informed-average,informed-careful --pick-shares --buyer=<category|value> [--ready=pendulum | --ready=cornerstone,stasis_seal,heavy_mallet,clean_sweep | --ready=pendulum,cornerstone,stasis_seal,heavy_mallet,clean_sweep] --json=<out>.json
```

The pooled intervals, the paired differences and the pooled pick shares are folded from the `--json` files the way the
shelf-dilution section describes (`bootstrapMean`, `pickShareLow`). The fold and the table's script are kept with the
runs in `D:\agent-work\memory-dungeon\2026-12-10-buyer\` (`fold.ts`, `table.ts`).

**Invariant violations met on the way.** These are not in the ablations, which had none, and none of them comes from the
value buyer.

- A store-on gift run (informed-careful, Deep Pockets gifted, seed 1790633, floor 28) broke "arena holds cover complete
  cohorts of at least two pairs: vined exposed a single pair". It was on the shipped shelf and is passed on for a fix.
- A first version of `--gift-arm=normal` readied every held-back relic and so put all 19 on the shelf. Two violations
  appeared there only: a Gravedigger's Spade dig that took two cards that were not one pair, and a miss charged 3 tries
  that paid 2. They involve unshipped relics on a contaminated shelf. The flag now readies only the gifted relic, for its
  own run.

## Rules 123: the Pendulum on the shelf, 2026-12-10

Prepared on a branch for the owner's yes; not merged. Rules 123 (`GAME_RULES_VERSION` 123) is the loom family renumbered
from its branch's 121 (main took 122), with the Pendulum ready (`LOOM_POOL_READY = ['pendulum']`). The shelf grows to 28.
The Kinship Knot (R9; and the Spade-with-Knot dig on a Layers floor still to chase) and the Surveyor's Chain (R7) stay held
back.

**Why the pick-share bar does not hold it back.** It passes R7 (+5.28 [4.68, 5.87] floors gifted, pooled, rules 121), R9
(payback 1 floor) and the store's gain. Its LOW under the category buyer is the buyer's order, not its worth ("Pick share
and the buyer" above). So ST-4's bar now has a named exemption, `PICK_SHARE_JUDGED_BY_VALUE` in
`scripts/soak-relic-value.ts`: a shipped relic listed there is judged under `--buyer=value`. Both reports (the store
ablation's and `--relic-value`'s) still print its share and, under the category buyer, mark it `LOW, exempt` rather than `LOW` (under the value buyer a LOW stays LOW); HIGH is never exempt.
The entry names its evidence. `run-soak-relics.test.ts` pins the list to `['pendulum']`, ready, on the shelf, and valued in
both buyer tables. ST-4's "buys every ready pool relic" test lets an exempt relic, like a rare one, be bought by a buyer
that wants only it. A new entry needs the owner's word and all of: R7 and R9 pass, the store's gain with it stays inside or
above the shelf's interval under both buyers, and its share under the value buyer is within the bars for both players.

**Re-measured at rules 123.** The decision rule was written before any number was read
(`D:\agent-work\memory-dungeon\2026-12-10-pendulum\decision-rule.txt`): the Pendulum shelf's pooled store gain is compared
with the 27-relic shelf's pooled interval, same buyer, per player; below it stops the ship, above it passes but is flagged.
400 paired seeds on bases 31337 and 1000003, informed-average and informed-careful, store on and off. The 27-relic shelf is
`--unready=pendulum` on the same tree. Eight runs on a frozen copy of the rules commit (`1c074f7c`), `--jobs=6`, two at a
time; 12,800 runs, 0 invariant violations; the store-off arm identical seed by seed across buyers and shelves.

**Store gain** (store on minus off, floors, 95% bootstrap interval; base 31337 / base 1000003 / pooled):

| Buyer | Shelf | informed-average | informed-careful |
|---|---|---|---|
| category | 27 | +4.12 [3.42, 4.82] / +5.53 [4.81, 6.28] / **+4.82 [4.32, 5.33]** | +9.95 [8.60, 11.27] / +10.59 [9.13, 12.06] / **+10.27 [9.28, 11.28]** |
| category | + Pendulum | +4.47 [3.77, 5.16] / +5.36 [4.65, 6.09] / **+4.92 [4.41, 5.41]** (inside) | +10.66 [9.15, 12.14] / +9.80 [8.35, 11.20] / **+10.23 [9.21, 11.24]** (inside) |
| value | 27 | +5.44 [4.63, 6.26] / +5.84 [5.03, 6.70] / **+5.64 [5.10, 6.21]** | +10.97 [9.48, 12.48] / +11.47 [9.89, 13.09] / **+11.22 [10.12, 12.25]** |
| value | + Pendulum | +6.21 [5.34, 7.11] / +7.08 [6.20, 8.03] / **+6.65 [6.00, 7.29]** (**above** the 27's interval) | +12.14 [10.44, 13.86] / +12.03 [10.42, 13.71] / **+12.09 [10.94, 13.20]** (inside) |

**+ Pendulum minus 27** (store-on floors, the same buyer and seed; base 31337 / base 1000003 / pooled):

| Buyer | informed-average | informed-careful |
|---|---|---|
| category | +0.35 [-0.12, 0.83] / -0.17 [-0.58, 0.26] / **+0.09 [-0.22, 0.41]** | +0.71 [-0.24, 1.65] / -0.80 [-1.71, 0.14] / **-0.04 [-0.69, 0.64]** |
| value | +0.77 [0.05, 1.56] / +1.24 [0.53, 1.97] / **+1.00 [0.49, 1.51]** | +1.17 [0.03, 2.34] / +0.56 [-0.59, 1.69] / **+0.86 [0.04, 1.71]** |

**The Pendulum's pick share** (N = 28, bar 1/(2N) = 1.79%; base 31337 / base 1000003 / pooled; per 100 runs offered /
affordable / runs bought):

| Buyer | informed-average | informed-careful |
|---|---|---|
| category | 1.12% / 0.93% / **1.03%** LOW, exempt; 46 / 18 / 5 | 1.16% / 0.75% / **0.96%** LOW, exempt; 75 / 17 / 6 |
| value | 6.60% / 6.28% / **6.44%** ok; 44 / 19 / 31 | 7.21% / 6.74% / **6.98%** ok; 75 / 17 / 46 |

**Reading.** No cell falls below the 27-relic shelf's interval, so the rule does not stop the ship. Under the category buyer
the Pendulum changes nothing (+0.09 and -0.04 paired): that buyer seldom takes it. Under the value buyer the shelf with it is
deeper for both players (+1.00 [0.49, 1.51] and +0.86 [0.04, 1.71] paired), and for the average player its pooled gain is
above the 27's interval: flagged, as the rule says, and read as a gain. These agree with the rules-121 figures in "Pick
share and the buyer".

**Replay.** Rules 122 and older replay unchanged. A hash of the opening shelf and its ranks (150 seeds x 6 floors x streak
on and off), the shelf pool, whole soak runs (9 players x 4 seeds x 45 floors) and two gifts of loom relics (inert below
123), at rules 119, 120, 121 and 122, with the loom ledger keys stripped, is identical line for line on main (`1823ed4c`)
and on the rules-123 tree with the Pendulum ready (13 lines each). At 123 every line differs, and the pool holds the
Pendulum. The ban list's share-key order (`RELIC_BAN_ORDER`) gains the three loom ids at its end; no earlier bit moves.

**Also shipped with it.** A hall room, `pendulum` (`src/mechanics/pendulum/hall.ts`): the third card lights its partner, the
sixth on a miss, the ninth on a turn's first card, the twelfth (the fourth swing), and the fifteenth shows nothing; walked at
its seed and the reseeds. Store art (`relic-pendulum.webp`, Z-Image-Turbo seed 71280, take c01). The Codex lists it with the
pool relics (`relicPoolCodexText`; `ENCYCLOPEDIA_VERSION` 157).

**The reseed and the tests.** Fourteen ledger notes gained a rules-123 census line. The rules-116 ranked-relic soak test
(four fixed seeds, every player) bought no uncommon or rare ranked relic at 123, against one at 122; it now plays four to
twelve seeds until one is bought. Over twelve seeds both rules buy 8 (122: 25 / 7 / 1 common / uncommon / rare; 123: 25 /
6 / 2), but uncommon ranked offers shown fell from 73 to 64 (30 to 21 over four seeds). That may be the Pendulum taking
uncommon shelf places from the ranked relics, not only the reseed; it was not measured further.

**Reproduce.**

```
yarn soak --ablate-store --seeds=400 --jobs=6 --seed-base=<31337|1000003> --players=informed-average,informed-careful --pick-shares --buyer=<category|value> [--unready=pendulum] --json=<out>.json
```

The fold (`fold.ts`), the hash script (`hash.ts`) and their outputs are kept in `D:\agent-work\memory-dungeon\2026-12-10-pendulum\`.

## Rules 125: the Knot and the Chain redesigned, 2026-12-12

Prepared on a branch; not merged. Rules 125 (`GAME_RULES_VERSION` 125) redesigns the loom family's two held-back
uncommons behind their own gate (`LOOM_RETIED_FROM` in `relic-pool-loom.ts`; the Pendulum keeps `LOOM_POOL_FROM`, 123).
Both are measured at 400 paired seeds on two bases and both stay held back, so the shelf stays at 28 and rules 125 changes
nothing a player meets until one is readied: the Surveyor's Chain passes R7, R9 and the store's gain but not the pick-share
bar for the careful player under either buyer; the Kinship Knot, retuned twice, fails R9 for the careful player. The decision rule, and an addendum on what counts as payback written after the 100-seed probes and before any
400-seed number, are in `D:\agent-work\memory-dungeon\2026-12-12-loom\decision-rule.txt`.

**The two redesigns.**

- **Surveyor's Chain** (R7 failed at 121: +0.26 [-0.16, 0.69] pooled). Old rule: a match whose cards share a row or column
  lights the face-down cards between them. New rule: every match lights the nearest face-down card in its two cards' rows
  and columns that no one has turned since the study, until the next flip. Retuned once, from two cards to one.
- **Kinship Knot** (R9 failed at 121: a median 5 floors). Old rule: once a floor, on a floor with no match rule, two cards
  of one element match and their old partners become a pair. New rule: once a floor, two matches in a row of one element
  tie a knot: a spent miss goes back in the bank, or, with the bank full, the floor's next miss costs nothing. The old rule's
  seam (`poolKinPairs` in the turn and flip transitions) is gone, and with it the Spade-with-Knot dig on a Layers floor that
  the rules-123 notes left to chase.

**The Chain's hypothesis, tested.** The task's guess was that the old Chain showed cards the player already knew. Measured
with a probe on the soak's informed players (100 seeds, base 31337, gifted at the first stop): of the cards the old Chain
lit, 48-51% were already in the player's memory; the Pendulum's were 66-69% known and it is the strongest relic on the
shelf, Mason's Square's 36-37%. Known cards were not what held the old Chain back; volume was: it lit 233 and 465 cards
(average, careful) in 100 runs each. The new rule at two cards a match lit 2,518 and 4,073, 34% and 40% known, nine to
eleven times as many. A control with the "not turned since the study"
filter switched off (one card a match, measurement only) gained +2.56 [1.22, 4.04] floors pooled against +2.27 [1.06, 3.54]
with it (100 seeds): the filter does not carry the gain; firing on every match does. The filter stays, since it keeps the
light off a card the player has just turned, but the honest reading is that the old Chain failed on volume, not on showing
known cards.

**Probes (100 paired seeds, base 31337, informed-average / informed-careful / pooled, floors gained gifted at the first
stop, store off; R9 median floors, average / careful).** Deep Pockets and Mend Thread, the shelf's two miss relics, as the
reference: +1.27 [0.71, 1.99] and +1.31 [0.74, 2.02] pooled, R9 2 / 2.

| Probe | Relic and rule | average | careful | pooled | R9 |
|---|---|---|---|---|---|
| 1 | Chain, two cards a match | +3.29 [1.98, 4.67] | +10.75 [7.68, 13.91] | +7.02 [5.30, 8.83] | 1 / 1 |
| 3 | Chain, one card a match (retune 1) | +1.16 [0.04, 2.32] | +3.37 [1.18, 5.58] | +2.27 [1.06, 3.54] | 1 / 1 |
| 6 | Chain, one card, filter off (control) | +1.01 [-0.10, 2.10] | +4.12 [1.68, 6.75] | +2.56 [1.22, 4.04] | 1 / 1 |
| 2 | Knot, a miss back below the cap only | +0.19 [-0.51, 0.92] | +1.51 [0.08, 3.07] | +0.85 [0.07, 1.72] | 2 / 3 |
| 4 | Knot, + a free miss held on a full bank (retune 1) | +0.32 [-0.62, 1.27] | +3.06 [0.81, 5.37] | +1.69 [0.45, 2.94] | 2 / 4 |
| 5 | Knot, + the full-bank tie renews the shelf's oldest miss (retune 2) | +0.32 [-0.62, 1.27] | +3.06 [0.81, 5.37] | +1.69 [0.45, 2.94] | 1 / 1 |

Probe 1's Chain at two cards was dominant (above every shelf relic), so it was cut to one. Probes 1 and 3 carried Knot
runs with invariant violations (an invariant too strict about a match that loses a pair to the Sleeper or the magpie, and a
free miss on a Zone's replayed turn); both were fixed before probe 4 and their Knot rows are not used.

**Why the Knot stays held back.** The careful player keeps a full bank, so a tie seldom has a miss to put back; retune 1
held a free miss for the floor's next miss instead, and its first saved miss came a median 4 floors after the gift (R9 needs
2). Retune 2 also renewed the oldest grant on a full bank and logged that as the Knot's payment: it moved R9 to 1 / 1, but
every run's floors, gold and score came out digit for digit the same as retune 1 (the count of misses does not change when
a renewed grant replaces one), so the pass was a logging change, not a payback. It was reverted, and by the decision
rule's addendum payback is the first miss the Knot actually puts back or saves. With both retunes spent, the Knot stays
held back. Its redesigned rule stays behind the rules-125 gate so the
relic-value soak can gift it with `--include-held`.

**400 paired seeds, two bases.** Run on a frozen copy of the rules-125 commit with the Chain readied (`128c919c`; the
value-buyer runs on the Chain's shelf on `eb3901c3`, which adds only its `ABLATION_BUYER_VALUES` entry and test pins),
`--jobs=6`, two at a time. 0 invariant violations in 21,600 runs (with the value-table run below). The store-off arms are identical seed by seed across buyers and shelves.

**R7 and R9** (gifted at the first stop, store off; floors gained, 95% bootstrap interval, bases 31337 and 1000003 pooled;
R9 median floors from the gift to the first payment, the share of holders it ever paid in brackets):

| Relic | informed-average | informed-careful | both players | R9 average / careful |
|---|---|---|---|---|
| Surveyor's Chain | +0.92 [0.53, 1.29] | +2.86 [2.00, 3.71] | **+1.89 [1.42, 2.35]** pass | 1 (100%) / 1 (100%) pass |
| Kinship Knot | +0.52 [0.17, 0.85] | +1.60 [0.84, 2.39] | **+1.06 [0.64, 1.49]** pass | 2 (98%) / **4** (100%) FAIL |
| Deep Pockets (reference) | +0.83 [0.67, 1.00] | +1.76 [1.42, 2.12] | +1.29 [1.10, 1.49] | 2 / 2 |
| Mend Thread (reference) | +0.88 [0.72, 1.05] | +1.92 [1.56, 2.30] | +1.40 [1.19, 1.60] | 2 / 2 |

Per base, pooled over both players: the Chain +2.10 [1.45, 2.80] (31337) and +1.68 [1.02, 2.33] (1000003); the Knot +1.14
[0.52, 1.78] and +0.97 [0.39, 1.58]. Every per-player interval sits above 0 for both relics. The Knot's careful-player
median is 4 floors on both bases, so it stays held back as the probes said.

**Store gain** (store on minus off, floors; base 31337 / base 1000003 / pooled). The 28-relic shelf is `--unready=surveyors_chain`
on the same tree; the stop rule compares the shelf with the Chain against the 28's pooled interval, same buyer, per player:

| Buyer | Shelf | informed-average | informed-careful |
|---|---|---|---|
| category | 28 | +4.14 [3.41, 4.89] / +4.93 [4.22, 5.67] / **+4.54 [4.02, 5.05]** | +10.54 [9.10, 12.02] / +9.93 [8.52, 11.37] / **+10.23 [9.22, 11.23]** |
| category | + Chain | +4.53 [3.79, 5.29] / +4.97 [4.24, 5.71] / **+4.75 [4.20, 5.28]** (inside) | +10.43 [9.02, 11.90] / +9.55 [8.15, 11.00] / **+9.99 [8.94, 11.00]** (inside) |
| value | 28 | +6.03 [5.20, 6.91] / +6.57 [5.65, 7.52] / **+6.29 [5.68, 6.94]** | +12.03 [10.43, 13.67] / +11.91 [10.30, 13.53] / **+11.97 [10.81, 13.15]** |
| value | + Chain | +5.99 [5.17, 6.82] / +7.07 [6.11, 7.99] / **+6.53 [5.89, 7.19]** (inside) | +12.24 [10.58, 13.94] / +11.20 [9.65, 12.85] / **+11.72 [10.55, 12.89]** (inside) |

**+ Chain minus 28** (store-on floors, the same buyer and seed; base 31337 / base 1000003 / pooled):

| Buyer | informed-average | informed-careful |
|---|---|---|
| category | +0.39 [0.01, 0.76] / +0.04 [-0.36, 0.45] / **+0.21 [-0.07, 0.47]** | -0.11 [-0.92, 0.70] / -0.37 [-1.30, 0.58] / **-0.24 [-0.85, 0.39]** |
| value | -0.04 [-0.83, 0.75] / +0.50 [-0.24, 1.22] / **+0.23 [-0.29, 0.78]** | +0.21 [-1.06, 1.50] / -0.71 [-1.81, 0.42] / **-0.25 [-1.13, 0.59]** |

**The Chain's pick share** (N = 29, bar 1/(2N) = 1.72%; base 31337 / base 1000003 / pooled; per 100 runs offered /
affordable / runs bought):

| Buyer | informed-average | informed-careful |
|---|---|---|
| category | 0.82% / 1.00% / **0.91%** LOW; 44 / 16 / 4 | 0.56% / 0.69% / **0.63%** LOW; 70 / 14 / 4 |
| value | 5.44% / 5.27% / **5.35%** ok; 43 / 16 / 27 | 0.87% / 0.73% / **0.80%** LOW; 82 / 15 / 5 |

**Why the Chain stays held back.** It passes R7, R9 and the store's gain under both buyers (every cell inside the
28-relic shelf's interval; paired, it neither adds nor costs floors). Like the Pendulum it is LOW under the category buyer
for both players, so its only road to the shelf was the Pendulum's exemption (`PICK_SHARE_JUDGED_BY_VALUE`). The rule for
that was written before the value-buyer numbers (the decision rule's second addendum): the share under the value buyer
within the bars for both players. The average player's 5.35% passes; the careful player's 0.80% does not. So it stays held
back. A likely cause, not tested: the value buyer's careful-player entry for the Chain is +1.51 [-0.26, 3.41] floors (the
table's way: `--relic-value`, 200 seeds, base 777001), which ranks it about twentieth of the careful player's 29, while the
400-seed two-base figure is +2.86 [2.00, 3.71], which would rank it near the Frenzy Dial. Raising the entry to the larger
figure and re-running would be measuring the buyer until it passes, so it was not done; the owner may judge whether the
value table's 200-seed entries are precise enough to decide a shelf place. The Chain has one retune left.

**Buyer table.** `ABLATION_BUYER_VALUES` (`scripts/soak-store-ablation.ts`, measurement only) gains the Chain's entry,
1.76 (average) and 1.51 (careful), so a later readying can be judged under the value buyer without re-measuring it.

**Replay.** Rules 124 and older replay unchanged. The hash of the opening shelf and its ranks (150 seeds x 6 floors x
streak on and off), the shelf pool, whole soak runs (10 players x 4 seeds x 45 floors) and gifts of the three loom relics,
at rules 120, 123 and 124, with nothing stripped, is identical line for line before (`44fcf47e`) and after (the final
tree): 45 lines. At 125 the opening shelves and the pool hash as at 124 (the shelf is unchanged), and whole runs
differ through the rules-125 reseed. The re-key seam the rules-123 Knot needed (`poolKinPairs` in the turn and flip transitions) is gone; at
123 and 124 it was never live, so removing it moves no hash. `RELIC_BAN_ORDER` already held both loom ids; the ban cap
stays 9 (28 relics at 125, as at 123 and 124). No starting kit names a loom relic.

**What else changed.** The two blocks (`src/mechanics/kinship_knot`, `src/mechanics/surveyors_chain`) carry the new nodes,
edges (the Knot now modifies the miss bank, not the match rule), ledger notes and soak invariants: a Knot life answers a
second match in a row of one element inside the cap or forgives one later miss; a Chain light lies in a matched card's row
or column on a card not turned since the study. Both stay `checkedElsewhere` in the hall (no run can hold them):
`relic-pool-loom.test.ts` walks them through the real turn seam, flip seam and miss bank. A hall room for the Chain
(`surveyors-chain`) was written, walked at its seed and the reseeds and booted in the browser while it was readied; it
was removed with the readying, and can be restored from the branch history. Store art for the Chain was rendered
(Z-Image-Turbo seed 71290, four takes, take c03 picked) and kept out of the repo for the same reason; the takes are in
`D:\agent-work\memory-dungeon\2026-12-12-loom\art\out\`. Codex copy for both bodies is new (`ENCYCLOPEDIA_VERSION` 159),
drafted into the six catalogs by `yarn i18n:fill`. Fifteen ledger notes gained a rules-125 census line: the census
players never shop, so the figures move with the rules-125 reseed alone, the same with the Chain on the shelf or off it.

**Reproduce.**

```
yarn soak --relic-value --include-held --relics=surveyors_chain,kinship_knot,deep_pockets,mend_thread --choice=off --seeds=400 --jobs=6 --seed-base=<31337|1000003> --players=informed-average,informed-careful --json=<out>.json
yarn soak --ablate-store --seeds=400 --jobs=6 --seed-base=<31337|1000003> --players=informed-average,informed-careful --pick-shares --buyer=<category|value> [--unready=surveyors_chain] --json=<out>.json
```

The second command's shelf with the Chain needs it readied (`LOOM_POOL_READY`); `--ready=surveyors_chain` does the same
for one ablation. The decision rule, the probes, the folds (`fold.ts`, `fold-rv.ts`), the hash script (`hash.ts`) and
their outputs are kept in `D:\agent-work\memory-dungeon\2026-12-12-loom\`.

## Rules 126: the harvest relics, uncommons that reap a pair, 2026-12-14

Prepared on a branch; not merged. Rules 126 (`GAME_RULES_VERSION` 126) adds a family of three uncommon relics, harvest
(`relic-pool-harvest.ts`, gate `HARVEST_POOL_FROM`), measured at 400 paired seeds on two bases. The Scythe passes every ST-4 bar and is on the shelf, which grows to 29; the Sickle and the Gleaner's Basket fail the lives bar after their one retune and are held back. The decision
rule was written before any rules-126 number was read and is kept with the probes in
`D:\agent-work\memory-dungeon\2026-12-14-relics\decision-rule.txt`.

**Why this shape.** The brief: triggers a run meets early and on every floor, no permanent power, no softer miss rule, no
change to the miss bank, and none of the three ways earlier relics failed (lighting cards the player already knew, paying
late, paying only in gold). Two more constraints came from the earlier sections. An uncommon knowledge relic cannot reach
the 1/(2N) pick share under the soak's planned buyer, which ranks lives first (the Pendulum and the Surveyor's Chain); an
uncommon lives relic can (Moss Heart takes 6-7%). And taking a pair off the board with no turn counts as lives (the Spade's
and the pops' convention in `relic-design-rules.ts`). So all three harvest relics take pairs. Each takes "the nearest pair
you have not turned since the study": both cards face down, neither turned since the floor's study, never the floor's last
pair, respecting a Fold room's layers. The pair leaves with no turn, no score, no streak and no power used, like a Spade
dig. The filter keeps the reap off pairs the player was about to match from memory; the Surveyor's Chain control at rules
125 showed such a filter does not carry the gain, but here it decides what the relic is for: the pair you have not found.

- **Scythe**: every second match you make on a floor reaps one, three times a floor.
- **Sickle**: a match whose two cards share a row or a column reaps one, three times a floor.
- **Gleaner's Basket**: a match of two cards you had not turned since the study reaps one, three times a floor.

Rejected before building: a relic that reaps on a miss (a softer miss); one that reaps a known pair (no gain, the player
had it); a reap that scores (gold and score relics fail pick share); a reap a floor with no cap (dominant at deep boards,
as the Chain at two cards was).

The soak's informed players were taught the two relics a player can steer before the probe: with the Sickle a known pair
in line is matched first, with the Basket a known pair whose cards are both fresh. The Scythe needs no steering. The soak's
reaction invariant ("a reaction spends a primed streak") counted pairs that leave with no reaction only for the Spade; it
now counts the harvest reaps too (`DIGGING_RELICS` in `run-soak.ts`). Before that fix the first smoke run showed 24
violations, after it none.

**Probes (100 paired seeds, base 31337, both informed players pooled, gifted at the first stop, store off).** Probe 1:
Scythe (every third match, three a floor) +1.25 [0.09, 2.43], Sickle (two a floor) +1.48 [0.21, 2.71], Gleaner's Basket
(two a floor) +1.50 [0.29, 2.72], against Deep Pockets +1.42 and Mend Thread +1.52; R9 1 / 1 for all. All three sat at or
under the lives bar, so each spent its one retune on volume: the Scythe every second match, the Sickle and the Basket three
a floor (probe 2: +2.31, +2.42, +2.39). No further retune.

**400 paired seeds, two bases.** Run on a frozen copy of the rules-126 commit (`9e223101`), `--jobs=6` for the relic value and `--jobs=5` for the store ablations (rerun after a reboot), two at a time, niced.
0 invariant violations in the 9,600 relic-value runs, and 2 in the 6,400 store-ablation runs, both a false alarm of an older invariant (below).

**R7 and R9** (gifted at the first stop, store off; floors gained, 95% bootstrap interval, bases 31337 and 1000003 pooled,
1,600 pairs; R9 median floors from the gift to the first pair reaped, the share of holders it ever paid in brackets, the
same on each base but for the Sickle's 99% for the average player on base 1000003):

| Relic | informed-average | informed-careful | both players | R9 average / careful | Lives bar |
|---|---|---|---|---|---|
| Scythe | +1.51 [1.16, 1.86] | +2.82 [1.99, 3.64] | **+2.17 [1.71, 2.66]** pass | 1 (100%) / 1 (100%) pass | pass |
| Sickle | +0.78 [0.43, 1.12] | +1.54 [0.69, 2.38] | **+1.16 [0.73, 1.62]** pass | 1 (99%) / 1 (100%) pass | **FAIL** |
| Gleaner's Basket | +1.31 [0.94, 1.68] | +1.78 [1.00, 2.56] | **+1.54 [1.11, 1.98]** pass | 1 (100%) / 1 (100%) pass | **FAIL** |
| Deep Pockets (reference) | +0.94 [0.77, 1.11] | +2.02 [1.63, 2.41] | +1.48 [1.27, 1.71] | 2 / 2 | |
| Mend Thread (reference) | +1.08 [0.90, 1.27] | +2.20 [1.81, 2.62] | +1.64 [1.42, 1.88] | 2 / 2 | |

The lives bar asks a lives relic's pooled gain to reach both references' point estimates. The Sickle (+1.16) and the
Basket (+1.54) fall under Mend Thread (+1.64), so both are held back after their one retune; their store ablations were
not run. By base, pooled over both players: Scythe 2.80 (31337) and 1.53 (1000003), Basket 2.06 and 1.02, Sickle 1.79 and
0.53. The Sickle fires only on matches in line, which the average player makes too seldom; the Basket's freshness test
stops firing once a floor's cards have been turned, which is most of a floor for the careful player.

**Store gain** (category buyer; store on minus off, floors; base 31337 / base 1000003 / pooled). The 28-relic shelf is the
shipped one on the same tree; the stop rule compares the shelf with the Scythe (`--ready=scythe`) against the 28's pooled
interval, per player (the verdicts read by hand from the pooled cells):

| Shelf | informed-average | informed-careful |
|---|---|---|
| 28 | +4.91 [4.19, 5.60] / +4.89 [4.20, 5.63] / **+4.90 [4.39, 5.40]** | +10.76 [9.39, 12.18] / +8.82 [7.49, 10.20] / **+9.79 [8.80, 10.75]** |
| + Scythe | +5.16 [4.44, 5.86] / +4.73 [4.04, 5.47] / **+4.95 [4.44, 5.46]** (inside) | +10.47 [9.11, 11.90] / +8.63 [7.25, 10.06] / **+9.55 [8.55, 10.57]** (inside) |

**+ Scythe minus 28** (store-on floors, same seed): +0.25 [-0.24, 0.76] / -0.16 [-0.70, 0.38] / **+0.04 [-0.32, 0.42]**
(average) and -0.28 [-1.31, 0.73] / -0.19 [-1.19, 0.77] / **-0.24 [-0.95, 0.48]** (careful): the shelf neither gains nor
loses floors with it.

**The Scythe's pick share** (category buyer, N = 29, bar 1/(2N) = 1.72%, HIGH over 25%; base 31337 / base 1000003 /
pooled): informed-average 4.93% / 4.46% / **4.70%** ok, informed-careful 6.06% / 5.82% / **5.94%** ok. Per 100 runs it is
offered in 39 and 75 runs, affordable when offered in 17 and 16, and bought in 21 and 34. Unlike the uncommon knowledge
relics (the Pendulum, the Chain) it needs no exemption: the planned buyer ranks lives first.

**The Scythe is readied** (`HARVEST_POOL_READY = ['scythe']`): it passes R7 for both players on its own (every per-player
interval above 0), R9, the lives bar (+2.17 against +1.48 and +1.64), the store gain and the pick share. The rule's "two or
more pass" clause did not arise. The value buyer's table (`ABLATION_BUYER_VALUES`) gains no Scythe entry: those are
200-seed figures on base 777001, a run not made here; a later value-buyer ablation needs one first.

**Two invariant alarms, both false.** The store ablations stopped one careful run each, on floor 57 (the 28-relic shelf on
base 31337, seed 388, and the Scythe's shelf on base 1000003, seed 286; the first held no harvest relic, and in the second
the alarm is about the magpie and the void, not the Scythe). Both tripped "a Sleeper the magpie takes back sleeps no more (rules 124)". On those misses the
void spew reused the cells of a sleeping pair, so that pair had no cards left; the check's "its cards face down now" was an
`every` over no cards, which is true, and it took the vanished pair for the one the magpie stole. The check now needs the
pair to have cards (`run-soak.ts`, with a case in `run-soak.test.ts`); replayed, both runs play on with no violation (to
floors 57 and 60). The two stopped runs count a floor or four short in the tables above, at most 0.01 floors on any mean.
Whether a Sleeper whose cells the void reused should stay on the sleeping list at all is a rules question left open.

**Replay.** Rules 125 and older replay unchanged. The rules-123 hash script (opening shelf and ranks, the shelf pool,
whole soak runs, loom gifts) at rules 120, 123, 124 and 125 is identical line for line before (`cce18a6a`) and after (both with the family held, `9e223101`, and on
the final tree with the Scythe readied),
once the three new keys of the run's relic ledger (`scythe`, `sickle`, `gleaners_basket`, always 0 before 126) are
stripped. `RELIC_BAN_ORDER` gains the three ids at its end; the shelf holds 29 relics at 126 and the ban cap stays 9. No starting kit names a harvest relic.

**What else changed.** Three blocks (`src/mechanics/scythe`, `sickle`, `gleaners_basket`) carry the nodes, edges, ledger
notes, census exemptions and soak invariants: a reap answers a match on its trigger and takes one face-down pair not
turned since the study. The Scythe has a hall room (`scythe`: the first match reaps nothing, the second reaps the E pair, the nearest one not turned, the third nothing), walked at its seed and the reseeds; the Sickle and the Basket stay `checkedElsewhere`, since no run can hold them. `relic-pool-harvest.test.ts` readies all three and walks the beat, the line, the
freshness test, the floor limit and the target rule through the real turn and flip seams. Codex copy for the three bodies
is new (`ENCYCLOPEDIA_VERSION` 160, for the Scythe on the shelf), drafted into the six catalogs by `yarn i18n:fill`; the relic names were corrected by hand in five catalogs
(the draft gave one word for both blades in French and Portuguese). Store art for the Scythe: Z-Image-Turbo seed 71300, four takes, take c03 (the one that reads as a scythe rather than a pick), cut by `relic-art-export.py`; the Sickle's and the Basket's takes are kept out of the repo in the agent-work folder's `art/out/`. Sixteen ledger notes gained a rules-126 census
line: the census players never shop, so the figures move with the rules-126 reseed alone.

**Reproduce.**

```
yarn soak --relic-value --include-held --relics=scythe,sickle,gleaners_basket,deep_pockets,mend_thread --choice=off --seeds=400 --jobs=5 --seed-base=<31337|1000003> --players=informed-average,informed-careful --json=<out>.json
yarn soak --ablate-store --pick-shares --seeds=400 --jobs=5 --seed-base=<31337|1000003> --players=informed-average,informed-careful [--ready=scythe] --json=<out>.json
```

The folds (`fold.ts`, `fold-rv.ts`), the hash script (`hash.ts`), the art takes and every output are kept in
`D:\agent-work\memory-dungeon\2026-12-14-relics\`.

## Rules 127: the forge relics, uncommons that strike on the chain, 2026-12-15

Prepared on a branch; not merged. Rules 127 (`GAME_RULES_VERSION` 127) adds a family of three uncommon relics, forge
(`relic-pool-forge.ts`, gate `FORGE_POOL_FROM`), measured at 400 paired seeds on two bases. The Flint passes every ST-4 bar and
is on the shelf, which grows to 30; the Anvil and the Quench Tongs fail the lives bar (the Tongs after their one retune) and are
held back. The decision rule, including the shelf-size decision below, was written before any rules-127 number was read and is
kept with the probes in `D:\agent-work\memory-dungeon\2026-12-15-relics\decision-rule.txt`.

**Why this shape.** The bars pick most of it. An uncommon must act on lives to reach the 1/(2N) pick share under the planned
buyer (rules 123-126), and taking a pair off the board with no turn counts as lives. Every relic that failed so far failed on how
often it fired (the Sickle, the Basket, the old Chain), so the triggers were measured before anything was built: over floors
4-18 of 40 seeds per informed player, a floor holds 7.0-7.3 matches, 2.06 matches on a third chain link, 1.26-1.42 rung climbs
and about 1.1 matches whose pop took a pair (so about six that took none). The family's identity is the other two choices:

- **The beat is the chain and its pop**, the ladder the HUD shows (`chain-tier-rules.ts`, `chunk-break-rules.ts`), where the
  harvest relics count matches or read the cards. The turn seam now hands the pool the pop's size (`PoolMatchContext.popPairs`,
  `board-turn-transition.ts`); nothing before rules 127 reads it.
- **The pair is the widest one**: of the pairs whose two cards no one has turned since the study, the one whose cards lie farthest
  apart (row-and-column steps), ties to the nearest to the match, then to the first on the board. `reapTarget` gained a `prefer`
  argument for it (`'widest'`); the harvest relics keep `'nearest'` and replay unchanged. As with a reap: never a Triples three,
  never the floor's last pair, only cards that lay face down as the turn began, and on a Fold floor only the match's own room.

The three:

- **Flint**: a match whose pop takes no other pair strikes one, three times a floor. The fire catches where the pop did not, so it
  pays on the cold matches of a floor's opening and of a broken chain.
- **Anvil**: every second link of an unbroken chain strikes one (a chain carried over the stairs counts; a miss starts the count
  again), three times a floor. It asks the player to hold the chain.
- **Quench Tongs**: a match that lifts the chain onto a higher rung strikes two pairs at Clean and three at Sharp or Fever, three
  pairs a floor. It asks the player to climb.

The first brainstorm came from the local model (Qwen3.8 27B through the `local-llm` MCP), held to these rules; the Flint's
"a match the pop leaves alone" trigger is its. Rejected before building: anything triggered by a miss or a broken chain (a softer
miss), Fever-only triggers (Fever comes on 17-44% of floors, too late for R9; the Fuse Cord and the Powder Keg failed there),
store-stop triggers (the R7 gift plays with the store off, so a relic that acts at the stop cannot be measured by it), and late
mutator or boss-floor triggers (R9). No soak steering was added: the informed players already take known pairs first, which
holds the chain. The forge strikes join the harvest reaps in `DIGGING_RELICS` (`run-soak.ts`), and each block carries a soak
invariant (a strike answers a resolved match on its own beat, at most the beat's count, each a face-down pair not turned since
the study, both cards gone after it). 0 violations in the 12-seed smoke, the 9,600 relic-value runs and the 6,400 ablation runs.

**Probe (100 paired seeds, base 31337, both informed players pooled, gifted at the first stop, store off).** Anvil +2.19 [1.06,
3.35], Flint +1.82 [0.54, 3.17], Quench Tongs (one pair per rung) +0.76 [-0.28, 1.77]; Mend Thread +1.60, Deep Pockets +1.13. The
Anvil and the Flint kept their numbers; the Tongs spent their one retune on volume (one pair more than the rung's place).

**400 paired seeds, two bases.** Run on a frozen copy of the WIP commit (`44bdf32b`), `--jobs=4`, two at a time, niced, on a
machine at load 25-40.

**R7 and R9** (gifted at the first stop, store off; floors gained, 95% bootstrap interval, bases 31337 and 1000003 pooled, 1,600
pairs; R9 median floors from the gift to the first pair struck, the share of holders it ever paid in brackets):

| Relic | informed-average | informed-careful | both players | R9 average / careful | Lives bar |
|---|---|---|---|---|---|
| Flint | +1.78 [1.40, 2.14] | +2.87 [2.07, 3.70] | **+2.33 [1.87, 2.78]** pass | 1 (100%) / 1 (100%) pass | pass |
| Anvil | +1.28 [0.92, 1.64] | +1.86 [1.07, 2.64] | **+1.57 [1.13, 2.01]** pass | 1 (100%) / 1 (100%) pass | **FAIL** |
| Quench Tongs | +1.16 [0.81, 1.50] | +1.93 [1.10, 2.79] | **+1.54 [1.08, 2.02]** pass | 2 (96-97%) / 2 (99%) pass | **FAIL** |
| Deep Pockets (reference) | +0.81 [0.66, 0.97] | +2.00 [1.62, 2.42] | +1.41 [1.19, 1.63] | 2 / 2 | |
| Mend Thread (reference) | +0.95 [0.77, 1.12] | +2.23 [1.82, 2.68] | +1.59 [1.36, 1.83] | 2 / 2 | |

The Anvil misses Mend Thread's point estimate by 0.02 floors and the Tongs by 0.05; the rule is the rule, so both are held back
and their store ablations were not run. By base, pooled over both players: Flint 2.22 (31337) and 2.44 (1000003), Anvil 1.46 and
1.68, Tongs 1.64 and 1.45. The Anvil's beat needs two matches without a miss between them, which the average player makes less
often than the probe's base suggested; the Tongs fire on 77% of floors but mostly once, at Clean.

**Store gain** (category buyer; store on minus off, floors; base 31337 / base 1000003 / pooled). The 29-relic shelf is the shipped
one on the same tree; the stop rule compares the shelf with the Flint (`--ready=flint`) against the 29's pooled interval, per player:

| Shelf | informed-average | informed-careful |
|---|---|---|
| 29 | +5.26 [4.53, 6.03] / +4.66 [3.93, 5.37] / **+4.96 [4.45, 5.49]** | +9.63 [8.19, 11.07] / +9.54 [8.08, 11.07] / **+9.58 [8.56, 10.61]** |
| + Flint | +4.72 [4.02, 5.44] / +4.55 [3.81, 5.29] / **+4.63 [4.12, 5.17]** (inside) | +10.24 [8.78, 11.75] / +9.72 [8.22, 11.23] / **+9.98 [8.95, 11.02]** (inside) |

**+ Flint minus 29** (store-on floors, same seed; post hoc, not a trigger): -0.54 [-1.01, -0.06] / -0.12 [-0.68, 0.43] / **-0.33
[-0.69, 0.04]** (average) and +0.61 [-0.52, 1.75] / +0.18 [-0.85, 1.19] / **+0.40 [-0.36, 1.23]** (careful). The pooled intervals
include zero; the one base cell that excludes it is the kind of single-cell result the dilution study warned about (one chance in
five across four cells). It is the planned buyer's "buys a lives relic first" mechanism at most: the Flint takes first purchases
from Moss Heart and the Scythe, whose gifted gains are close to its own.

**The Flint's pick share** (category buyer, N = 30, bar 1/(2N) = 1.67%, HIGH over 25%; base 31337 / base 1000003 / pooled):
informed-average 3.99% / 4.40% / **4.20%** ok, informed-careful 4.95% / 4.90% / **4.93%** ok. Per 100 runs it is offered in 39 and
75 runs, affordable when offered in 15 and 16, and bought in 19 and 28. No exemption needed.

**The uncommons beside it** (per 100 runs offered / affordable / bought, 29 shelf then + Flint, both bases): Moss Heart 41/19/24
then 38/16/20 (average) and 81/21/35 then 74/17/30 (careful); the Pendulum 44/16/5 then 37/14/3 and 71/16/5 then 66/14/3; the
Scythe 39/15/22 then 38/15/19 and 76/16/33 then 78/16/30. The uncommon bucket now holds nine shelvable relics; each new one takes
offers from the rest one for one, as the six commons did at rules 117-120.

**The Flint is readied** (`FORGE_POOL_READY = ['flint']`): it passes R7 for both players on its own, R9, the lives bar (+2.33
against +1.41 and +1.59), the store gain and the pick share.

**Shelf size, decided before the numbers.** The dilution note asked for a fourth shelf place or an unseen-first draw to be
measured before the shelf goes much past ~30. Decision: build neither in this change (each is a rules change of the stop itself,
with its own hall room and replay, and the 27-against-21 study found no dilution to fix), ready at most two forge relics (a shelf
of at most 31), measure both together if two passed, and hold the weakest if three passed. One passed, so the shelf is 30. **Before
the next family, one of the two mechanisms is owed** (an owner call: which one, and whether it waits for a dilution signal). The
ban cap follows the shelf: a third of 30 is ten, so the cap rises from nine to ten at rules 127 (`relicBanCap`; the Collection
screen's test now bans ten). `DEMO_HELD_BACK_RELIC_IDS` stays at nine; a tenth slot is now legal (the Scythe or the Flint, an
owner call).

**Replay.** Rules 126 and older replay unchanged. The rules-123 hash script (opening shelf and ranks, the shelf pool, whole soak
runs of nine players, gifts of the loom and harvest relics) at rules 120, 123, 124, 125 and 126 is identical line for line on the
clean tree (`df28c713`) and the frozen rules-127 tree, once the three new keys of the run's relic ledger (`flint`, `anvil`,
`quench_tongs`, always 0 before 127) are stripped. `RELIC_BAN_ORDER` gains the three ids at its end: 52 relics fill thirteen hex
nibbles exactly, so the share-key test's "a bit past the last relic" case now writes one nibble more. No starting kit names a forge
relic.

**What else changed.** Three blocks (`src/mechanics/flint`, `anvil`, `quench_tongs`) carry the nodes, edges, ledger notes,
census exemptions and soak invariants. The Flint has a hall room (`flint`: two matches the pop leaves alone strike the F and then
the L pair, the two widest), walked at its seed and the reseeds; the Anvil and the Tongs stay `checkedElsewhere`, since no run can
hold them (their room drafts are kept in the agent-work folder's `halls/`). `relic-pool-forge.test.ts` readies all three and walks
the widest-pair rule, the beats, the carried chain, the miss reset, the floor limits and the gate through the real turn and flip
seams. Codex copy for the three bodies is new (`ENCYCLOPEDIA_VERSION` 161, for the Flint on the shelf), drafted into the six
catalogs by `yarn i18n:fill` through a relay to Windows' Ollama; checked by hand: the German "Studierzimmer" became "Studium" and
"ohne Umdrehung" "ohne Zug" (as the Scythe's), the French Tongs "Pince de trempe" (the draft read "sealing pliers"), the Portuguese
"Pederneira" and "Tenaz de Têmpera", and the Russian rung "ступень" (the draft said "link"). Store art for the Flint: Z-Image-Turbo
seed 71400, four takes, take c01, cut by `relic-art-export.py`; the Anvil's and the Tongs' takes (seeds 71410 and 71420) are kept
out of the repo in the agent-work folder's `art/out/`. Fifteen ledger notes gained a rules-127 census line: the census players
never shop, so the figures move with the rules-127 reseed alone.

**Reproduce.**

```
yarn soak --relic-value --include-held --relics=flint,anvil,quench_tongs,deep_pockets,mend_thread --choice=off --seeds=400 --jobs=4 --seed-base=<31337|1000003> --players=informed-average,informed-careful --json=<out>.json
yarn soak --ablate-store --pick-shares --seeds=400 --jobs=4 --seed-base=<31337|1000003> --players=informed-average,informed-careful [--ready=flint] --json=<out>.json
```

The folds (`fold.ts`, `fold-rv.ts`), the trigger-incidence probe (`zz-incidence.ts`), the hash script (`hash.ts`), the art takes
and every output are kept in `D:\agent-work\memory-dungeon\2026-12-15-relics\`.

## Shelf growth past 30: unseen-first vs a fourth place (2026-12-15)

Measurement only; no rules changed. Rules 127 left one of two mechanisms owed before the next family: an unseen-first draw or
a fourth shelf place. Both were built as soak switches and measured against today's 30-relic shelf, so the owner can choose.
The definitions and the decision rule were written before any number was read (`decision-rule.txt` in the agent-work folder).

**The switches** (`STOP_SHELF_EXPERIMENT` in `stop-choice-rules.ts`, set for one run by `withStopShelfExperiment`):

- **A, unseen-first** (`yarn soak --ablate-store --shelf-draw=unseen-first`): each shelf place rolls its rarity exactly as
  today (the act's weights, the same fallback), then draws only among that rarity's relics not yet shown on a shelf this run,
  while any are left; a rarity whose relics have all been shown draws as today (no bag reset). Shown means on an opening shelf
  or a rerolled one; the set-aside relic was shown already; the works-with swap prefers an unseen relic too. Keeping the rarity
  roll keeps prices and the rarity mix unchanged (checked below), so A measures repetition, not a rarity shift. The run's seen
  set lives in the soak (the soak player notes each shelf it is shown), never in the run state.
- **B, a fourth place** (`--shelf-places=4`): the draw fills four places instead of three. Prices, gold, rerolls and the ban
  list's legality (`STOP_SHELF_RELICS`, still 3) are unchanged.

With neither flag the draw is the shipped one die for die: `stop-shelf-experiment.test.ts` pins a hash of 2,400 opening
shelves, their ranks and rerolls to the tree before the switches existed, a 12-seed ablation's JSON is byte-identical, and
the current tree reproduces the rules-127 ablation runs run for run on the seeds checked (the first 12 of the 30-relic shelf's
and the first 6 of the 29's, both arms, base 31337), so today's 30- and 29-relic cells below are those runs (`abl-flint-*`,
`abl-p29-*` of `2026-12-15-relics`). 400 paired seeds on bases 31337 and 1000003, both informed players,
category buyer; 0 invariant violations in every run; the store-off arm is identical across all cells.

**Store-on floors against today's 30-relic shelf, paired by seed** (base 31337 / base 1000003 / pooled, 95% bootstrap):

| Option minus today | informed-average | informed-careful |
|---|---|---|
| A, unseen-first | +0.15 [-0.49, 0.77] / -0.47 [-1.02, 0.12] / **-0.16 [-0.60, 0.28]** | +0.04 [-1.16, 1.27] / -0.08 [-1.27, 1.18] / **-0.02 [-0.91, 0.82]** |
| B, a fourth place | +0.17 [-0.49, 0.87] / +0.21 [-0.55, 0.96] / **+0.19 [-0.31, 0.71]** | -0.42 [-1.81, 1.01] / +0.32 [-1.08, 1.68] / **-0.05 [-1.06, 0.90]** |
| B minus A | +0.03 [-0.69, 0.77] / +0.68 [-0.05, 1.40] / **+0.35 [-0.17, 0.89]** | -0.46 [-1.97, 1.01] / +0.40 [-0.99, 1.77] / **-0.03 [-1.04, 0.97]** |

**Store gain** (store on minus off, pooled over both bases): today +4.63 [4.12, 5.17] (average) and +9.98 [8.95, 11.02]
(careful); A +4.47 [3.99, 4.98] and +9.96 [8.91, 10.98]; B +4.83 [4.32, 5.32] and +9.93 [8.87, 10.99].

**What each changes per run** (store on, both bases pooled; average / careful):

| Shelf | gold spent | relics bought | distinct relics shown | median shelf price | rarity of places (c/u/r) |
|---|---|---|---|---|---|
| today | 924 / 1,880 | 4.90 / 6.36 | 10.5 / 15.0 | 126 / 221 | 63/33/4 / 62/32/6 |
| A | 921 / 1,892 | 5.03 / 6.54 | 11.7 / 18.3 | 126 / 221 | 63/32/4 / 62/32/6 |
| B | 933 / 1,871 | 5.09 / 6.38 | 13.6 / 18.2 | 135 / 221 | 64/31/4 / 62/32/6 |

Both mechanisms do what they say: a run under A is shown 1.2 (average) and 3.3 (careful) more distinct relics, under B 3.1 and
3.2 more; A leaves prices and the rarity mix where they were (B's 135 is the median of four prices on a shelf, not a price
change). Neither moves the gold a run spends (within 1-2%) or the relics it buys (A +0.13 / +0.18, B +0.19 / +0.02). Gold, not choice, binds the planned buyer: a wider or fresher shelf changes which relic it buys, not how
many, so under this buyer neither can show a floors gain the soak can see.

**The dilution signal, re-checked** (store-on floors, 30-relic shelf minus 29, same option on both, paired by seed):

| Option | informed-average | informed-careful |
|---|---|---|
| today | -0.54 [-1.01, -0.06] / -0.12 [-0.68, 0.43] / **-0.33 [-0.69, 0.04]** | +0.61 [-0.52, 1.75] / +0.18 [-0.85, 1.19] / **+0.40 [-0.36, 1.23]** |
| A, unseen-first | +0.01 [-0.52, 0.53] / -0.34 [-0.83, 0.17] / **-0.16 [-0.54, 0.20]** | +0.40 [-0.68, 1.50] / +0.27 [-0.78, 1.30] / **+0.33 [-0.40, 1.10]** |
| B, a fourth place | +0.42 [-0.07, 0.93] / -0.30 [-0.86, 0.28] / **+0.06 [-0.32, 0.45]** | +1.30 [0.25, 2.40] / +0.20 [-0.89, 1.33] / **+0.75 [-0.05, 1.53]** |

Every pooled interval holds zero, and the comparison that asks whether an option changes the 30th relic's cost, per seed
((option's 30 - 29) - (today's 30 - 29)), separates neither from zero: A +0.17 [-0.30, 0.62] (average) and -0.06 [-1.03, 0.88]
(careful), B +0.39 [-0.15, 0.91] and +0.35 [-0.74, 1.39]. Part of B's rise is its 29-relic shelf falling rather than its 30
rising: B on 29 relics against today's 29 is -0.20 [-0.72, 0.33] and -0.40 [-1.33, 0.47], and on base 31337, where B's careful
30 - 29 reaches +1.30, B's 29 is -1.10 below today's. A on 29 relics against today's 29: -0.32 [-0.78, 0.14] and
+0.04 [-0.77, 0.84].

**Pick share** (first purchases, both bases pooled, category buyer, N = 30, bar 1/(2N) = 1.67%; average / careful):

| Shelf | relics under the bar, not exempt | Jeweler's Loupe | Gravedigger's Spade | Pendulum (exempt) | Scythe | Flint | largest share |
|---|---|---|---|---|---|---|---|
| today | 11 / 11 | 3.78% / 3.53% | 9.13% / 9.51% | 0.68% / 0.46% | 4.28% / 5.30% | 4.20% / 4.93% | the Spade, 9.1% / 9.5% |
| A | 10 / 12 | 3.98% / 3.20% | 10.00% / 11.13% | 0.54% / 0.46% | 4.49% / 5.15% | 4.22% / 4.94% | the Spade, 10.0% / 11.1% |
| B | 15 / 14 | 2.59% / 2.19% | 11.04% / 11.47% | 0.30% / 0.18% | 5.10% / 5.68% | 4.96% / 5.73% | the Spade 11.0% / Mend Thread 11.5% |

Today's eleven are the same under both players: the Glass Crown, Blood Price, Hot Streak, Second Wind, the Minted Halo, the
Tide and Bone Hearts, the Interest Coin, the Stasis Anchor, the Gilded Chain and the Lead Apron (the Apron just under, at
1.66% / 1.55%). A keeps the spread where it was: the Apron climbs over the bar for the average player, and for the careful one
the Cinder Heart slips under it (1.56%, flagged by the decision rule). B concentrates it: shown four, the planned buyer takes
its favourite more often, so the weak relics fall further (the Crown and Blood Price to 0.00%), and the Cinder Heart, the
Tallow Candle, Long Look and (average) the Gambler's Purse join them under the bar. The newest relics' share rises under B for
the lives relics (the Scythe +0.8 / +0.4 points, the Flint +0.8 / +0.8) and falls for the knowledge ones (the Loupe -1.2 /
-1.3, the Pendulum to 0.30% / 0.18%); under A the newest move by under half a point, except the Spade (+0.9 / +1.6).

**Recommendation** (category buyer; the value buyer below). By the rule written first: neither option's pooled interval lies below zero (none rejected), and neither's excludes zero above for
either player (neither preferred on floors). A's point estimate is within 0.5 floors of B's for both players (-0.16 against
+0.19 for the average player, -0.02 against -0.05 for the careful one), so **the recommendation is A, unseen-first**, with the
plain caveat that the soak sees no floors gain from either: the shelf's size is not what limits the store, the gold is. A is
the cheaper and quieter change: the same prices, rarity mix, gold and relics per run, no new place on the store screen, the
pick-share spread as it is (one new relic under the bar, at 1.56%), and what the player feels is the point of it: a run is
shown 1.2 to 3.3 more different relics. B buys its variety by widening every stop, which concentrates first purchases on the
planned buyer's favourites (15 / 14 relics under the bar against 11), takes the exempt Pendulum toward nothing, and needs a
fourth card on the store row on every viewport. On the dilution signal the rule's test reads yes for the average player under
both (30 - 29 moves from -0.33 to -0.16 under A and to +0.06 under B, intervals holding zero) and, under A, not for the careful
one (+0.40 to +0.33). But the per-seed difference in differences separates neither option from today (above), and the signal
itself was never significant, so neither option is shown to fix a harm. The case for B is the argument, not the numbers: a
fourth place makes room, so each later family crowds the others less; if the owner weighs that above the purchase spread and
the screen work, B is defensible on these floors too. If the owner's aim is that the store sells more, neither switch does it; that is a price or gold question.

**What shipping either would need.** A rules bump (the shelf a seed draws changes), a hall room, the replay check of the
older rules, the store screen for B (a fourth card in the shelf row on every viewport), and for A a run field for the relics
shown (`stopShelfSeen` or similar, saved and restored), since the soak's set is not run state. The ban list's legality reads
`STOP_SHELF_RELICS` and would need re-reading under B.

**The value buyer** (`--buyer=value`, 30-relic shelves): the first 200 seeds of each base, 800 paired seeds per player
in all (the VM restarted every 10-30 minutes on 2026-12-16, so A and B were played in 25-seed chunks, `chunks.sh`, joined by
`merge-chunks.mts`; today's cell is its 400-seed run cut to the same seeds). Store-on floors against today's, pooled:

| Option minus today | informed-average | informed-careful |
|---|---|---|
| A, unseen-first | **+0.38 [-0.46, 1.18]** | **+0.84 [-0.52, 2.25]** |
| B, a fourth place | **+0.47 [-0.44, 1.41]** | **+0.44 [-1.03, 1.86]** |
| B minus A | +0.10 [-0.86, 1.05] | -0.40 [-1.90, 1.08] |

The buyer that picks the best of what it is shown does not separate either option from today either, nor B from A. It spends a
little more under both (average 1,096 gold today, 1,150 under A, 1,149 under B; careful 2,173, 2,237, 2,188) and buys about
0.2 more relics, so the slightly higher points are bought with gold it otherwise left. Pick share under this buyer is not a
fair read of the newest relics: `ABLATION_BUYER_VALUES` predates the Scythe and the Flint, which it values at nothing (0.0-0.2%
of first purchases on every shelf); the Pendulum keeps 5.6-7.2% under every option, so B does not threaten its exemption under
the value buyer. 0 invariant violations; the store-off arms equal today's seed for seed. The recommendation stands.

**Reproduce.**

```
yarn soak --ablate-store --pick-shares --seeds=400 --jobs=4 --seed-base=<31337|1000003> --players=informed-average,informed-careful [--shelf-draw=unseen-first | --shelf-places=4] [--unready=flint] --json=<out>.json
```

The queue (`drive.sh`, `q*.txt`), the fold (`fold.mts`), the decision rule and every output are kept in
`D:\agent-work\memory-dungeon\2026-12-15-shelf-growth\`.
