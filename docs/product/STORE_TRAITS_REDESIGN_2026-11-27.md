# The store and the traits: diagnosis and redesign (2026-11-27)

The owner, 2026-11-27: "Weak points are store/traits. Card flipping matching mechanism and combos feel
solid." This file says why the store and the traits are weak, measured in the code, the soak and the
screen, and what to change. It keeps the owner's standing decisions (`CLAUDE.md`): the store is a
**stop** on the floor-clear beat every third floor, continued with Descend, not a menu screen or a door;
bombs, misses, peeks and shuffles stay; runs are punishing and an average run reaches the Warden. The
market evidence behind the rules below is in `MARKET_REVIEW_2026-11-27.md`.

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

## The redesign (recommended: "one build, one currency, real choices")

Each change below works on the stop and the relics; none adds a new system. Each ships behind a new rules
version with a hall room, a soak counter and an invariant, the way the repo already ships rules.

### 1. Make gold scarce again (fixes 1, 4)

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
- Risk: *Gambler's Purse* (a combo banked past Sharp pays +50% gold, a broken one loses a life), the cash-in
  prototype (`tasks/back-to-the-base/01-cash-in.md`, `?combo2=1`) as relic text, not a default rule.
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
| ST-1 | Add a soak player that tries evolutions; record gold held at each stop, the shelf's prices, and the stop at which the fourth relic was bought. | The report prints gold-at-stop / median price per act, per stop index. |
| ST-2 | Gold scarce: score-only multiplier, combo-led income, stop interest, act pricing (rules bump). | Gold-at-stop/price within 1.0-2.0 every act; `gate:warden-reach` unchanged within its tolerance; combo share 40-60%. |
| ST-3 | Reroll, Sell, Hold one, rarity shelf with one synergy pick (rules bump). | Hall rooms `stop-reroll`, `stop-sell`, `stop-hold`; soak counts each; invariant "gold never negative after reroll". |
| ST-4 | Relic pool rewrite to 30-40, about a third trait-keyed, Hearts made distinct. Prototype each in a hall room first. | Every relic has a hall room walked at two seeds, a census counter, a Codex row; soak pick rates show no relic under 3% or over 25% of picks among the careful and average players. |
| ST-5 | Inscription and Sweep charges at the stop (spent in play); trait marks sized for the Deck. | Fit contract at 1280x800 passes with marks legible; the soak shows trait-keyed relics picked. |
| ST-6 | Upgrade paths folded (ranks into rarity, evolutions measured then kept or retired). | One page in the Codex explains every way a relic grows. |
| ST-7 | The stop's new look: relic art, rarity frames, synergy highlight, what-if line, Escape confirm. | The playtest screenshots of the stop, checked by eye at 1600x900 and 1280x800. |
| ST-8 | Cold playtest (the October plan's six-then-twelve players): "which relic did you build around, and why?" | At least 8 of 12 name a relic and the decision it changed. |

ST-2 and ST-3 together are the minimum that makes the store a decision. ST-4 is the content that makes it worth
coming back to. Everything ships behind a rules version, so the old shelves stay replayable.
