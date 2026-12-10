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
| Bosses that hard-counter a build (Replicat) | Measured: none found | The Keeper and the Cartographer are clear for every common relic. At the Warden only 5 relics could be tested, and a counter under about 25 points would go unseen. Watch Deep Pockets there. In the soak players' hands the Warden kills 56-60% of arrivals whatever they hold ([Boss counters](#boss-counters-2026-12-10)) |
| Unwinnable boards and colour clarity (FLIP's patches) | Code (check) | The soak's "a way left to finish" invariant covers the first; check the second under every colour-vision palette (2026-12-10 agent) |
| Run length once a build is solved (Replicat) | People | Ask in the ST-8 playtests whether late floors still pose new decisions |
| A daily challenge | Owner | **Correction:** Fliptrail (unreleased) has one, so "none of the field has a daily" no longer holds and our seed lead is contested |
| Starting decks, mobile, persistent progression | Owner | Unchanged from the 2026-12-08 doc; Bardcard adds evidence that premium memory roguelites sell on iOS |
| Content depth and achievements (Memoria's complaint) | Lead | We have 31 achievements, 27 relics and 20 Depths |
| Launch visibility (Phantacall: 0 reviews after launch) | People | Replicat used fests, a bundle and crossovers |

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
