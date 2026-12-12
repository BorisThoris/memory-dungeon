# Starting kits, 2026-12-11

**The owner's ruling (2026-12-11):** build variety-only starting kits. This overturns thesis Appendix C.8 ("Starting
loadouts: NEVER") for kits that change a run's variety but not its power.

Competitors that start runs differently:

- Replicat: 10 starter decks.
- Fliptrail: a blueprint deck, or your own 8 cards.
- Phantacall: a pre-run loadout.
- Pairs & Perils: 2 decks.
- Lost Mastery: 3 champions.

The gap rows are in `COMPETITOR_GAPS_2026-12-08.md` (owner question 1) and `COMPETITOR_REFRESH_2026-12-10.md`.

## 1. The rule every kit keeps

A kit **swaps** the run's starting shape. It never adds to it.

- **It gives something up:** the peek, the bomb, or an opening miss.
- **It gets something back:** a second peek or bomb, gold, a relic, or a fourth opening miss.
- **It is measured.** A kit ships only if paired seeds show it reaches as deep as No kit (section 3).
- **No kit is the default.** It is the absence of a field on the run, so a plain run is bit for bit the run it was
  (section 5).

The plain start is:

- one peek and one bomb;
- one shuffle and one row shuffle;
- three misses (two at Depth 2 and deeper);
- no gold and no relic.

Kits trade only in what the soak's informed players use: peeks, bombs, misses, gold and relics. **They never trade the
shuffles.** The informed players never shuffle. A kit that gave up a shuffle would measure as a free gain, and one that
gave a shuffle would measure as a pure loss.

## 2. The kits

The rules are in `src/shared/starting-kit-rules.ts`. Gold prices in the table are the Gate's (rules 111 scale), given for
scale only.

| Kit (code) | Starts with | Gives up | Gate price, got for given |
|---|---|---|---|
| No kit | 1 peek, 1 bomb, 3 misses | - | - |
| Seer's Satchel (`seer`, 0) | a 2nd peek | the bomb | 15 for 20 |
| Sapper's Pouch (`sapper`, 1) | a 2nd bomb | the peek | 20 for 15 |
| Coin Purse (`purse`, 2) | 30 gold for the first stop | the peek and the bomb | 30 for 35 |
| Gilded Satchel (`gilded`, 4) | the Gilded Chain, rank 1 | the bomb | ~72 for 20 |
| Reserve Pouch (`spare`, 5) | a 4th opening miss | the peek and the bomb | 20 for 35 |
| ~~Lamplighter's Pack~~ (`lamplighter`, 3) | the Tallow Candle | the peek, the bomb and 1 miss, then 2 | **dropped** (section 3) |

Why the Gilded Satchel can trade a relic for one bomb: the Chain pays only gold, and only on a long chain, so it is worth
far less to a run than its shelf price. The measure below agrees: it lands near zero for both players.

How the kits behave:

- **A kit relic is held at rank 1, with nothing paid for it.** Selling it returns nothing (`relicSellValue` is half of
  `relicPaid`), so a kit relic cannot be turned into gold. A stop never shelves a held relic.
- **A start that cannot pay is refused** (`startingKitPayable`). The run then starts plain, with no kit on it:
  - A kit may not leave fewer than one opening miss.
  - The Reserve Pouch's fourth miss must fit under the opening floor's cap. Where the cap is three (Depth 5's
    `bank_cap_down` on a small first floor), the kit is refused rather than taking the tools for nothing.
- **Pass and play** has no kit, as with the ban list and the Depths.
- **Names** were drafted with the local model (qwen3.8 27B) and picked by hand.
- **Art:** the setup sheet reuses the store's art for each kit: the relic's painting, or the peek, bomb, miss or purse
  glyph. No new images.

## 3. Measured

`yarn soak --starting-kits` (`scripts/soak-starting-kits.ts`) plays each kit and No kit on the same seeds:

- 400 seeds on each of two bases (31337 and 1000003);
- the informed-average and informed-careful players;
- a 60-floor cap.

It reports floors cleared, kit minus No kit, paired, with a bootstrap 95% interval, per base and pooled over both.
**The bar:** the pooled interval (800 paired seeds) holds 0, or the pooled mean is within ±0.5 floors. The bar is read on the
pooled interval because the two bases are two samples of the same question: with five kits, two players and two bases there
are 20 per-base intervals, and about one of them should miss zero by chance alone. A kit that fails gets one retune and is measured again; if it fails again, it
is dropped.

Round 1 (all six kits, 4408 s). No kit reached 16.86 floors (average player) and 28.96 floors (careful player). Kit minus No kit, paired, [95%]:

| Kit | Average, base 31337 | Average, base 1000003 | **Average, pooled** | Careful, base 31337 | Careful, base 1000003 | **Careful, pooled** | Verdict |
|---|---|---|---|---|---|---|---|
| Seer's Satchel | +0.19 [-0.58, 0.95] | -0.12 [-0.86, 0.60] | **+0.04 [-0.49, 0.58]** | -0.43 [-1.70, 0.87] | +0.80 [-0.45, 2.03] | **+0.18 [-0.73, 1.06]** | ships |
| Sapper's Pouch | +0.66 [-0.02, 1.36] | -0.01 [-0.73, 0.73] | **+0.33 [-0.19, 0.84]** | -0.10 [-1.45, 1.27] | +0.52 [-0.75, 1.80] | **+0.21 [-0.72, 1.17]** | ships |
| Coin Purse | -0.21 [-1.00, 0.56] | +0.37 [-0.42, 1.18] | **+0.08 [-0.48, 0.63]** | -0.61 [-1.78, 0.62] | *+1.43 [0.11, 2.77]* | **+0.41 [-0.50, 1.32]** | ships (see below) |
| Lamplighter's Pack (Candle for peek, bomb, 1 miss) | *+1.22 [0.41, 2.04]* | +0.39 [-0.45, 1.22] | ***+0.81 [0.23, 1.40]*** | -0.19 [-1.60, 1.30] | -0.07 [-1.62, 1.44] | **-0.13 [-1.16, 0.93]** | fails: retune |
| Gilded Satchel | +0.57 [-0.27, 1.41] | -0.61 [-1.45, 0.24] | **-0.02 [-0.59, 0.56]** | -0.89 [-2.32, 0.58] | +0.08 [-1.32, 1.46] | **-0.40 [-1.39, 0.57]** | ships |
| Reserve Pouch | +0.29 [-0.53, 1.16] | -0.12 [-0.92, 0.70] | **+0.09 [-0.49, 0.67]** | -0.65 [-1.91, 0.63] | +0.27 [-1.06, 1.55] | **-0.19 [-1.12, 0.74]** | ships |

Italic intervals miss zero. **One shipped kit misses zero on one base:** the Coin Purse for the careful player on base
1000003 (+1.43 [0.11, 2.77]). On the other base the same kit and player measure -0.61, and the pooled interval holds zero,
so it ships under the pooled bar. It is the kit to re-measure first if the store prices or the planned buyer change.

Round 2 measured only the retuned Lamplighter's Pack: the Candle for the peek, the bomb and **two** opening misses
(882 s).

| Kit | Average, base 31337 | Average, base 1000003 | **Average, pooled** | **Careful, pooled** | Verdict |
|---|---|---|---|---|---|
| Lamplighter's Pack (Candle for peek, bomb, 2 misses) | +0.75 [-0.10, 1.60] | +0.45 [-0.42, 1.28] | ***+0.60 [0.01, 1.23]*** | **-0.13 [-1.15, 0.90]** | fails: **dropped** |

**The Tallow Candle is worth more to an average player than a whole opening bank.** It lights neighbours after a floor's
first matches, so it helps most the player who forgets. A kit built around it would need a cost the start does not have.
The kit keeps its code (3) in `STARTING_KIT_ORDER`, so codes never move. A share key carrying code 3 is refused.

In both rounds, "kit not held" and violations were 0: every kitted run started as its kit says.

**What the measure cannot see:**

- The informed players never shuffle. No kit touches the shuffles, so this is the reason they are left alone.
- The informed players buy by plan, not by taste. The Coin Purse's 30 gold is measured as a planned buyer spends it.

The raw tables are in `D:\agent-work\memory-dungeon\2026-12-11-kits\kits-round1.txt` and `kits-round2-lamplighter.txt`.

## 4. Unlocks and the record

- **All kits are open from the first run.** A kit adds no power, so locking one would only hide variety. The pacing past the
  first session comes from the Depths, the Codex and the feats. Replicat's starter decks unlock, but they are power.
- **A kit run stays on the global record**, as the owner ruled for variety. No shipped kit's pooled interval excludes zero
  (section 3; the one per-base miss is the Coin Purse's, named there), so there is no measured gain to keep kit runs off
  it.
- **The results screen names the kit** ("Started with the Coin Purse.", test id `game-over-starting-kit`).
- **A retry keeps the kit** (`classicRunSetupFromRun`).

## 5. The run input, the share key and replays

- **One entry point.** `createNewRun` takes `startingKit`, holds it to the run's rules and stores it on the run
  (`RunState.startingKit`). Every start passes through it: the sheet, a retry, a share key, the soak and the hall.
- **Rules gate.** Kits apply from rules 123 (`STARTING_KITS_FROM`), the rules they were built and measured on. Older rules
  start plain. **No rules bump:** a run without a kit has no field, and nothing reads one.
- **Share key.** A kit run carries `k<code>` after the ban segment and before the seed, for example
  `md1:classic:123:k2:12345`.
  - The code is the kit's index in the append-only `STARTING_KIT_ORDER`.
  - It sits before the seed for the same reason as the ban list. A build without kits finds no seed where it expects one,
    so it refuses the key rather than replay the seed from the plain start.
  - A key is refused if it carries a kit on rules before 123, or a code this build does not ship.
  - A shared seed plays the key's kit only, never the receiver's sheet.
  - A plain run writes no segment.
- **Hash proof.** A replay hash was taken on a pristine copy of the tree before any change, then on the final tree.
  - It covers the start of 40 seeds at Depths 0, 5, 15 and 20, plain and Wild, with their share keys.
  - It also covers whole soak runs: every player, 12 seeds, 24 floors.
  - It was taken at rules 64, 116, 120 and 123.
  - All 40 lines from before are identical after. The only new lines belong to the new `kitted` soak player, so older rules
    replay unchanged.

## 6. Tests

**Rules** (`src/shared/starting-kit-rules.test.ts`):

- every kit gives something up;
- a plain, a null and an unknown kit all start the same run, with no field;
- at every Depth, plain and Wild, a kit either starts exactly as its shape says or is refused;
- refusals, the rules gate and pass and play;
- codes, including the dropped kit's;
- the share key: round trip, a ban segment before it, refusals, and never taking the receiver's kit;
- a retry keeps the kit;
- the kitted soak player.

**Hall:** five rooms, `starting-kit-<id>` (`src/mechanics/starting_kits/hall.ts`). Each is walked at its own seed and at the
two reseeds. Each first checks that `createNewRun` starts the kit as its shape says, then plays what the kit gave:

- two peeks;
- two bombs;
- the purse's gold spent on a peek at the floor-3 stop;
- the Chain's gold on the fifth match in a row;
- a fourth miss that does not end the run.

**Soak:** the `kitted` player is the average player with a random shipped kit, drawn on its own die of the seed. Its
invariant is "a kit run starts as its kit says": it reads the start on the first action and fails if the kit changes in
play.

**Browser:** `e2e/starting-kits.spec.ts` covers the sheet's picker, a Coin Purse run started from it, and each hall room
booted. Its screenshots are in `test-results/starting-kits/`.
