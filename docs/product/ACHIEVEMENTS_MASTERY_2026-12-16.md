# Achievements for mastery, 2026-12-16

**The gap.** We had 39 achievements against Pairs & Perils' 49 and Fluid's 47 (`COMPETITOR_REFRESH_2026-12-15.md` §5).
The 39 reward reaching places (floors, bosses, Depths), trying features once (kits, the daily, the ban list) and
repeat play. Little asked a player to play a mechanic *well*, and several mechanics had no achievement at all: the
mutators, the realms' confluences and attunement, the Zone, par and the clear's gold. The bosses only had "reach".

This pass adds ten, for 49 in all.

## The rule they keep

The variety pass's rules hold (`ACHIEVEMENTS_VARIETY_2026-12-12.md`): each asks for something done in one run, never a
count of sessions or days; each counts only where `achievementsEnabled` does (not practice, Pass and Play, the test pace
or a debug run). And:

- **Nothing rewards worse play.** Each is the good outcome of what the game already asks: no miss, a long chain, beating
  par, a rich clear, a Zone played through. None asks a player to hold back, skip a store or refuse a tool. "Without a
  miss" allows powers, which is what keeps these apart from Perfect Memory.
- **Nothing pay-for, nothing accessibility.** No rule reads a store purchase, a cosmetic or an assist: Wait for me on a
  miss (`MISS_DECISION_HOLD_MS`), seen-card marks, the pair distance hints and Calm pacing neither earn nor block any.
- **Nothing hidden.** Each condition is something the game shows: the boss's floor, the misses in the run bar, the
  chain, the mutators on the board, turns / par, the Zone's pairs, the confluence door, the realm's "Depth" numeral on
  its door, and the gold on the floor-clear beat.
- **A floor's own result is read on that floor.** `justClearedResult` (`achievements.ts`) asks that the run stands on the
  board it just cleared; after the descent `lastLevelResult` still names the floor before, and must not be read as the
  new one.

## The ten

| API name | Name | Asks | Reads |
|---|---|---|---|
| `ACH_KEEPER_NO_MISS` | Clean Halls | Clear the Keeper of Halls' floor without a miss | `keeper_hall`, the cleared floor's `mistakes` |
| `ACH_CARTOGRAPHER_NO_MISS` | True Chart | Clear the Cartographer's floor without a miss | `cartographer_hall`, `mistakes` |
| `ACH_WARDEN_NO_MISS` | Unblinking | Fell the Warden without a miss on its floor | `warden_hall`, `mistakes` |
| `ACH_CHAIN_THIRTY` | Thirty Links | Build a chain of thirty matches in one run | `bestChainThisRun` (and this floor's) |
| `ACH_THREE_MUTATORS_NO_MISS` | Unshaken | Clear a floor with three mutators live, without a miss | `activeMutators`, `mistakes` |
| `ACH_PAR_FIFTEEN_UNDER` | Fifteen Under | Clear a floor fifteen turns under its par | `parTurns` - `turnsTaken` |
| `ACH_ZONE_FOUR_PERFECT` | Whole Zone | Ignite a Zone of four pairs or more and match every pair in it | `lastZone` (a Legendary Zone, `ZONE_PAIRS_AT_LEGENDARY`) |
| `ACH_CONFLUENCE_NO_MISS` | Two Skies | Clear a confluence of two realms without a miss | `realmSecondaryId`, `mistakes` |
| `ACH_REALM_DEPTH_TEN` | Ten Deep | Go ten deep into one realm: depth X on its door | `realmAttunement` |
| `ACH_FLOOR_GOLD_HUNDRED` | Hundredfold Clear | Earn 100 gold or more from one floor clear | `goldEarned` |

Every number in an API name is the rule's threshold: `steam-partner-config.test.ts` asks the evaluator that the number
unlocks it and one less does not. No save field was added: the achievement record grows by ten ids, and
`normalizeSaveData` fills them as locked for a profile saved before (`save-data.test.ts`).

Considered and left out: a store stop achievement (the run keeps no per-stop purchase record, and "buy N things" is a
grind or a nudge to spend), a bomb achievement (no per-floor count, and bombs are bought), five clean floors in a row
(needs a new run counter), and all five realms in one run (the careful soak player did it on 19 of 20 runs, so it says
nothing).

## Reachable

`achievement-variety-soak.test.ts` (a census file) plays the careful soak player over seeds until all ten are earned,
evaluating the unlocks on every state the run passes through. Measured 2026-12-16 (40 seeds, 60 floors, careful player,
5% misses):

| Achievement | Runs that earned it |
|---|---|
| Clean Halls | 14 |
| True Chart | 2 |
| Unblinking | 4 |
| Thirty Links | 6 |
| Unshaken | 7 |
| Fifteen Under | 8 |
| Whole Zone | 1 |
| Two Skies | 9 |
| Ten Deep | 4 |
| Hundredfold Clear | 6 |

All ten were seen by the eighteenth seed. True Chart and Whole Zone are the rare ones, as they should be.
`achievement-reachability.test.ts` holds what each bar reads, that a boss rule is read only on its own cleared floor,
and that none is earned on the test pace or with achievements off.

## Art and Steam

- **Medallions** are local Z-Image-Turbo takes from `steam-achievements.zimage.manifest.json` (the same medallion
  prompt as the other 39, seeds 55390 to 55480, three candidates each, raw takes in
  `D:\agent-work\memory-dungeon\2026-12-16-achievements\takes`, picks in `picks`). Picked by eye: candidate 3 for Whole
  Zone (abstract card faces, no lettering) and Two Skies, candidate 1 for the rest. True Chart was re-prompted after a
  first look (its takes painted a square parchment instead of a medallion; now a compass on the medallion, `takes2`). `steam-achievement-icons.py --only` cuts the 256x256
  achieved and grey unachieved JPGs; `achievement-art-export.py --only` the 128px WebP the Collection shows.
- **The Partner site** needs the ten rows and icons: `STEAM_RELEASE_PLAN_2026-11-27.md` SR-B1c.
- Names and descriptions were written by hand. English strings are extracted; the six other catalogs are drafted by
  `yarn i18n:fill`.
