# Seeded trials and authored challenges (2026-12-18)

The endgame audit ([`ENDGAME_HOOKS_2026-12-17.md`](ENDGAME_HOOKS_2026-12-17.md)) left three gaps against the genre's leaders:
the daily had no modifiers (Slay the Spire's daily climb has them), there was no weekly rotating trial, and there was no
authored challenge list (Balatro's). The owner asked to keep closing them. All three are built from pieces the game
already has; none is a mode, none changes any other run, and the meta stays variety only.

Code: `src/shared/trial-modifiers.ts` (the modifier pool and the draws), `src/shared/daily-seed.ts` (the week calendar,
seeds, share keys, board names and the records, beside the daily's), `src/shared/authored-challenges.ts`,
`src/renderer/store/runStartState.ts` and `runResolutionController.ts` (start and end), `ChooseYourPathScreen.tsx`
(entries III and IV, the Challenges sheet), `copy/trialsCopy.ts`. Mechanic blocks `progression.seeded_trials` and
`progression.authored_challenges`, hall rooms `seeded-trials` and `authored-challenges`.

## The modifier pool

A trial's modifiers are pieces a share key already carries, so **a trial is a share key**: pasted, it replays the same run.

- a starting kit: Seer's Satchel, Sapper's Pouch, Coin Purse, Gilded Satchel, Reserve Pouch;
- one rule piece: Wild (the joker and the chaotic mutators on every floor), the Scholar vow, or the Pin vow;
- a Depth (every rung up to it).

Left out on purpose: the setup sheet's mutators to study. A share key does not carry them, and the floor schedule replaces a
preset set from floor 2 on, so "this week's mutator" would hold for one floor. Wild is the pool's mutator piece. The lists
are fixed in the module (append only), never read off a live catalog, so a new kit never reshuffles past weeks.

## The weekly trial

- **The week** is the ISO week in UTC (Monday to Sunday; week 1 holds the year's first Thursday), keyed `YYYYWww`.
- **The seed** is `hashStringToSeed('memory-dungeon:weekly:v1:' + week) & 0x7fffffff` (1 if 0), the daily's derivation.
- **The set**: a kit, a rule piece, and a Depth from {none, 1, 2, 3}, drawn on the week's own die
  (`memory-dungeon:weekly:v1:modifiers:`): two or three modifiers. 2026-W52 is pinned in the tests (Seer's Satchel, Pin
  vow, Depth 3).
- **Attempts, assists, records**: the daily's rules exactly, a week for a day. The first start of the week counts and is
  spent as it starts; later starts replay the same run uncounted. Seen marks keep it off the board. Kept in
  `playerStats.weeklyTrial` (the daily record's shape; save policy `save-224-v20`), with `wardenFelled` on the entry.
  The Profile's run ledger reads "Weekly trial: N weeks played · best S · this week S".
- **The board**: `WEEKLY_<YYYYWww>_R<rules>_<set>`, e.g. `WEEKLY_2026W52_R127_K0PD3` (codes: `K<kit>`, `W`, `S`, `P`,
  `D<n>`). Created by the client on the first upload through the daily's own path (`uploadDailyRun`,
  `getDailyLeaderboard`: their key may now be a week); main opens a week this week or the last on Steam's clock.
  `yarn steam:partner-config` lists both board patterns.
- **Menu**: Choose Your Path, entry III, "This week's trial": the week's dates, its modifiers as a row of names (each with
  its rule as a tooltip), Descend / Play it again, and the week's board. The run details and the results name it.
- **Daily achievements** (`ACH_DAILY_*`) stay the day's: a week's run never earns them (`isCountedDailyRun`).

## The daily's modifier of the day

From **2026-12-19 UTC** each day carries one modifier drawn from the pool (the five kits, the three rule pieces, Depth 1).
Every day before it is dealt exactly as it was: same seed, same key, same board name, so today's records (2026-12-18) and
every earlier day are untouched. The day's seed is unchanged even after the start date; only the setup is added, and its
board takes the modifier's code (`DAILY_20261219_R127_W`), so a build from before the modifiers cannot post a plain run to
a modified day's board. Entry II says it: "Today: Wild". **This changes the daily's runs from 2026-12-19**; no rules
version bump, because no existing run's rules change.

## Authored challenges

Ten hand-made setups on a fresh seed per attempt; the win is felling the Warden (or going on into Endless from it).

| Id | Name | Setup | Title |
|---|---|---|---|
| scholars_road | The Scholar's Road | Scholar vow, Seer's Satchel | |
| sappers_oath | Sapper's Oath | Pin vow, Sapper's Pouch | |
| fools_gold | Fool's Gold | Wild, Coin Purse | |
| gilded_chaos | Gilded Chaos | Wild, Gilded Satchel | |
| twin_vows | Twin Vows | Scholar and Pin vows | |
| last_reserve | Last Reserve | Depth 3, Reserve Pouch | |
| hard_lessons | Hard Lessons | Depth 2, Scholar vow | |
| thin_purse | A Thin Purse | Depth 2, Coin Purse | |
| every_vow | Every Vow | Wild, Scholar and Pin vows | Vowbound |
| the_long_dark | The Long Dark | Depth 4 | Lightless |
| (all ten) | | | Trialmaster |

- Listed on a sheet opened from Choose Your Path, entry IV ("Challenges · N of 10 completed"); each row has its premise,
  setup, reward and a Begin button, reachable by Tab and by the pad's d-pad (`e2e/seeded-trials.spec.ts`).
- A completed mark is kept in `playerStats.challengesCompleted` (append only, never taken back). Titles are derived from
  it (`earnedByChallenge` in `cosmetics.ts`), never stored apart: variety only, no power.
- A challenge run records like any run (history, bests, kit marks) and retries as the same challenge on a fresh seed.
- Closed in the demo with the daily (`dailySeedOpen`).

## The Depth ladder

A trial or a challenge sets its own Depth, which would let a fresh profile fell the Warden at Depth 3 and open Depth 4.
`recordDescent` now opens one rung past the profile's ladder at most for those runs. A plain pasted share key keeps the
old rule (unchanged behaviour).

## Measured

`yarn sim:trials` (`scripts/sim-trials.ts`, sharded with `gate-shards.mjs`) plays every distinct setup of 52 consecutive
weeks from 2026-W51, every daily modifier and every challenge with the survival sim's 10% and 15% players over the Warden
gate's 100 seeds, and judges the owner's bar (at 15% misses half of runs reach the Warden; some 10% run clears it). The
sim neither shuffles nor pins, so a vow plays as its plain twin; it measures the kit, Wild and the Depth. Challenges need
only the 10% clear (they may be harder than the plain descent); their 15% reach is reported.

Run 2026-12-18 (rules 127, weeks 2026-W51 to 2027-W49, 41 distinct setups x 100 seeds x two players): **every setup
passes.** The weekly sets' 15% reach runs from 63% (Sapper's Pouch · Wild · Depth 3; plain Wild 63%) to 75% (Coin Purse
with Depth 2 or 3), against 70% for the plain start; the 10% player clears 95-100%. The ten challenges: 10% clear 97-100%,
15% reach 63% (Every Vow) to 75% (A Thin Purse). Wild costs the sim most (about 7 points); Depths 1-3 cost it almost
nothing, because the rungs they add (a shorter study, no misses sold, two to open) bite a player who forgets or buys
misses, and the sim's player does neither: a human will find the Depth weeks and The Long Dark harder than these
numbers. Each week's own seed is reported too: 49 of 52 fell the Warden at 10%; the 10% player died on 2026-W52's board
(floor 39), 2027-W14's (floor 1) and 2027-W24's (floor 29), one board's luck each, which is why the bar is a share of seeds.

`yarn soak --trials-only --check` plays the same 52 weeks and all ten challenges by the average and careful soak players
under every invariant, including two new ones (a trial's setup never moves in play; a Pin-vowed run never exceeds its
pins): 124 runs, 0 violations (average: 768 floors; careful: 1,439 floors, 12 runs stood before the Warden).

## For the owner

- The challenge list's names, premises and which ones name a title.
- The daily's modifier start date (2026-12-19 UTC), and whether a modifier day should also be shown in the Steam store copy.
- Whether the weekly's first attempt should count (as built, the daily's ruling) or the week's best.
- A Depth in the weekly is capped at 3; deeper would need its own measurement.
