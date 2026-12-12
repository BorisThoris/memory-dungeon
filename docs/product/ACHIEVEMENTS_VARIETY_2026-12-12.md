# Achievements for the new variety, 2026-12-12

**The gap.** Competitors' players complain about content depth and achievements (Memoria's complaint,
`COMPETITOR_REFRESH_2026-12-10.md`). We had 31 achievements. Several features landed on 2026-12-10 and 11 with none:

- the relic ban list;
- Today's descent (`DAILY_SEED_2026-12-11.md`);
- the five starting kits (`STARTING_KITS_2026-12-11.md`);
- the Pendulum and the other relics added since the last achievement pass.

This pass adds eight, for 39 in all.

## The rule they keep

The thesis says achievements stay "statements about play" (Appendix C, the feature table). It also says no streak may
break (§25.1.3). So:

- Each one asks for something done in a run. It does not ask for a count of sessions.
- None asks for days in a row or a number of days. Missing a day costs nothing, and no copy mentions a streak.
- Each one rewards trying a feature once and playing it well. None rewards grinding it.
- Each counts only where the existing ones count: the run must have `achievementsEnabled`. That is false for:
  - practice;
  - Pass and Play;
  - the test pace (`withFastDescent`);
  - a debug reveal (`run-timer-rules.ts`).

  Seen-card marks (assisted) do not block achievements, the same as before. The daily pair asks for the day's first
  attempt (`isCountedDailyRun`), so replaying the board earns nothing.

## The eight

| API name | Name | Asks | Reads |
|---|---|---|---|
| `ACH_KIT_KEEPER` | Packed for the Halls | Reach the Keeper of Halls on a run started with a kit | `startingKit`, the content floor (24) |
| `ACH_KIT_EVERY` | Every Satchel | Clear a floor with each starting kit | `playerStats.startingKitsCleared` plus this run |
| `ACH_DAILY_CLEAR` | Today's Mark | Clear a floor on your first attempt at Today's descent | `dailySeed.counted`, floors cleared |
| `ACH_DAILY_WARDEN` | The Day's Warden | Reach the Warden on your first attempt at Today's descent | `dailySeed.counted`, the content floor (60) |
| `ACH_BANNED_WARDEN` | Barred Path | Fell the Warden on a run with relics on your ban list | `relicBans` kept by the run, `wardenOutcome` |
| `ACH_FULL_HANDS` | Full Hands | Hold four relics at once | `heldRelicIds` against `RELIC_SLOTS` |
| `ACH_RELIC_CHORUS` | Three Voices | Have three different relics act on one floor | `relicTriggerTotals` by floor |
| `ACH_PENDULUM_FULL` | Fourth Swing | Have the Pendulum light a partner four times on one floor | `relicTriggerTotals` (`PENDULUM_PER_FLOOR`) |

How some of them work:

- **"Each starting kit"** means the kits that ship (`STARTING_KITS`). It never includes the dropped Lamplighter's Pack.
  A kit is remembered across runs in one new save field, `playerStats.startingKitsCleared` (save policy
  `save-224-v16`). That field is written only by a run that counts achievements, and only once that run clears a floor.
  The run that clears with the last missing kit earns the achievement on that same run.
- **The ban list** is the one the run kept after the rules trimmed it. A list the rules emptied does not count.
- **Relics acting** means the run's own trigger count (`relic-trigger-log.ts`). It is kept for the whole run, so the
  bar does not depend on when the unlocks are evaluated.

The names were drafted with the local model (qwen3.8 27B) and picked and rewritten by hand.

## Reachable

`achievement-variety-soak.test.ts` (a census file) plays whole soak runs. It evaluates the unlocks on every state the
run passes through, the way `runResolutionController` does. No seed is pinned: each check walks seeds until one earns
the achievement, within a budget, so a rules change moves the search, not the verdict.

- **Each kit:** the average player clears a floor with each of the five kits, and the fifth earns Every Satchel.
- **Keeper with a kit:** the kitted player reaches the Keeper.
- **Four relics, three acting:** the careful player holds four relics and has three act on one floor.
- **The Pendulum:** handed over at the first stop (`giftRelic`), it lights its fourth partner on a floor.
- **The ban list:** the careful player, with a full random ban list (`soakRelicBans`), fells the Warden.
- **The daily:** the careful player on the day's seed, marked as the counted attempt, clears a floor. Within forty
  days, one day's attempt reaches the Warden. The same day, marked uncounted, earns nothing.

Measured at rules 124, 40 seeds a player:

| Player | Warden felled | Keeper reached | Four relics held | Three relics on one floor |
|---|---|---|---|---|
| careful | 7 | 27 | 29 | 22 |
| kitted | - | 15 | - | - |

The cheap checks are in `achievement-reachability.test.ts`: what each bar reads, the dropped kit, and none earned on the
test pace or with achievements off.

## Steam

- **API names** are appended to `steam-achievement-api-names.ts`.
- **Icons** are Z-Image-Turbo takes from `steam-achievements.zimage.manifest.json` (the same medallion prompt as the
  first 31, seeds 55310 to 55380). `steam-achievement-icons.py --only` cuts them to 256x256 achieved and grey
  unachieved JPGs. Three were re-prompted after a first look and picked from three candidates each: Barred Path's
  scroll carried garbled lettering (now a relic behind barred iron, no writing), The Day's Warden lost its gold rim
  to the mask (its pick is candidate 2), and Every Satchel showed six bags for five kits.
- **The Partner site** needs the eight rows and icons: `STEAM_RELEASE_PLAN_2026-11-27.md` SR-B1b.
