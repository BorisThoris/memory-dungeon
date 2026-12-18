# Endgame and reasons to come back: audit against the genre's leaders (2026-12-17)

The owner asked: "Make sure we have endgame/hook like all best leaders do." This note lists what the game already
has after (and around) a win, checked in code and in the game lab, then sets each leader's feature against ours.
Section 3 records what was built for the gaps, and section 4 what is left for the owner.

## 1. What the game has (rules 127)

| Piece | Where | What it does (checked) |
|---|---|---|
| The Warden, the designed end | `src/shared/warden-rules.ts`, `src/shared/descent-length-rules.ts` | The Warden stands on floor **40** since rules 93 (60 before). Clearing its floor wins. Behind the wild or raging door it is the complete Warden (DGE-023): it falls only to a Hold released at 12 pairs, and a board cleared without it deals fresh pairs. Lab: hall room `warden-felled` walked, `status: levelComplete`, `wardenOutcome: cleared`. |
| The choice at the win | `awaitsWardenChoice`, `descendIntoEndless` (`warden-rules.ts`), `GameScreen.tsx` | At the cleared Warden the player takes the win (`runEndReason: warden_cleared`) or goes on into Endless in the same run. |
| Endless past the Warden | `src/shared/endless-rent-rules.ts`, block `src/mechanics/endless_rent/mechanic.ts` | Every floor past the Warden owes a score (half a clean clear's worth, x1.25 per cycle); a clear that pays less ends the run (`rent_unpaid`, "THE DEPTHS COLLECT"). Lab: `endless-rent-unpaid` ends on floor 61 with `rent_unpaid`; `endless-rent-paid` goes on. Each later cycle's Warden is a plain boss. |
| The Depths (Ascension) | `src/shared/depth-rules.ts` (`DEPTH_RUNGS`, `MAX_DEPTH` = 20), block `depths` | Felling the Warden at Depth n opens n + 1. Each rung is a named, stated step harder; Depth 0 is the game as it was. At Depth 20 the ladder stops: a win there opens nothing (`recordDescent` caps `bestDepth` at 20), and nothing records that Depth 20 was *won* except `ACH_DEPTH_TWENTY` and the feat `warden_deepest`. The setup sheet shows the ladder (`ChooseYourPathScreen.tsx`). |
| The Descent's record | `src/shared/descent-record.ts` (`playerStats.descent`) | Warden clears, deepest floor and act, worst Dread tier, best Depth opened, the `descent:endless` unlock tag. The results screen names this run's firsts (`descent-run-summary.ts`: "first time in the Deep", "Depth 4 opened"). |
| Today's descent (daily) | `src/shared/daily-seed.ts`, `docs/product/DAILY_SEED_2026-12-11.md` | One seed per UTC day, plain Classic at the default setup, Depth 0, no kit. First attempt counts; Steam board per day and rules version. Days played and best day, no breaking streak. No modifiers. |
| Leaderboards | `src/shared/steam-leaderboards.ts` | Steam: best score, deepest floor (Endless floors count), and the per-day daily boards. Browser: one Cloudflare record. |
| Achievements | `src/shared/achievements.ts` (51 Steam API names) | Reach curve (act bosses, Warden, Endless entered, Endless cycle and 20 floors, Depth 5/10/15/20), daily, kits, realms, mastery set (2026-12-16). |
| Feats (a fated list) | `src/shared/feat-unlocks.ts` (30), Collection's Feats section | Each feat is said aloud with its condition before it is earned, and unlocks a title or a sideways option; never power. |
| Cosmetics and honors | `src/shared/cosmetics.ts` (48 ids), `honorUnlocks.ts` | Card backs and titles earned by play; no shop. |
| Run setups (custom runs) | `src/shared/classic-run-setup.ts`, `starting-kit-rules.ts` | Depth, the Wild setup, vows (Scholar, Pin Vow), Calm pacing, Practice, mutators to study, and six starting kits (variety, measured within the bar). `playerStats.startingKitsCleared` counts kits that cleared a floor (`ACH_KIT_EVERY`). |
| Relics | `relic-pool-*.ts`, `relic-ban-rules.ts` | The whole pool is open from the start; the player bans relics from the shelves in the Collection. No relic unlock ladder (by design: variety only). |
| Records by setup | `src/shared/mode-records.ts` | Best run per setup, derived from the last 20 runs of history. |
| Codex | `src/shared/mechanics-encyclopedia.ts` (version 162) | Every rule, the Depth rungs, the achievements. Endless's rent has no Codex entry (its block says so). |
| After a run | `src/shared/game-over-next-run.ts`, `GameOverScreen.tsx` | Rows: run it back, chain target, build recap, share string, and a "Next goal" read off the meta level. After a Warden win the results say "The Descent is won." and the Warden line; nothing names what to chase next in the deep game. |

Lab note: three careful soak players on seeds 3, 7 and 11 ended on floors 24, 18 and 35 by `miss_budget`, so the
post-Warden states above were confirmed through the hall rooms that start on the Warden's and Endless's floors.

## 2. The leaders' hooks against ours

| Leader | Endgame / hook feature | Ours | Status |
|---|---|---|---|
| Slay the Spire | Ascension 1-20 | The Depths 1-20 | have |
| Slay the Spire | Act 4 / the Heart, a harder true end behind keys | The complete Warden behind the wild or raging door (12-pair Hold) | have |
| Slay the Spire | Daily climb with fixed modifiers, one leaderboard a day | Today's descent: one seed a day, Steam board a day, **no modifiers** | partial |
| Slay the Spire | Custom mode | The setup sheet: Wild, vows, Calm, mutators to study, kits, Depth | have |
| Slay the Spire / Balatro | Per-character / per-deck win marks (Balatro's stake stickers on each deck) | `startingKitsCleared` counts a floor cleared with a kit; nothing marks how deep each kit has won | **missing** |
| Balatro | Stakes (8) | The Depths | have |
| Balatro | Endless past ante 8, scaling until it ends you | Endless with rising rent, a score bar never a clock | have |
| Balatro | Authored challenge list (20 fixed runs) | Vows and Wild only; no authored list | partial |
| Balatro / Vampire Survivors | Unlocks that widen variety | Feats (titles, options), kits, cosmetics; relic pool open, by design | have |
| Hades | Heat: pick your own Pact conditions | Depth is a fixed ladder; vows are the only pick-your-own | partial |
| Hades | Post-ending story beats that keep coming with more clears | "The Descent is won." on every win, the same at every Depth | **missing** |
| Hades | Fated list / prophecies: a visible list of what to chase | Feats are listed with conditions in the Collection; nothing on the results screen after a win names the next Depth, the next kit, Endless's best or the feats still open | partial |
| Monster Train | Covenant ranks per clan pair | The Depths (one ladder for every kit) | have |
| Vampire Survivors | Endless / hyper modes after unlocks | Endless, opened by the first Warden | have |
| Dead Cells | Boss cells (5) | The Depths | have |
| Luck be a Landlord | Floors after the win (endless rent), the repeat-win curve | Endless rent; `ACH_*` repeat-play ladder at Landlord's spacing | have |
| Peglin / Ballionaire | Cruciball / difficulty ladder, endless after the final boss | The Depths; Endless | have |
| Mailu (memory peer) | Endless after the game is beaten; 7 card backs earned | Endless; 48 cosmetics | have |
| Rune Caves (memory peer) | Endless unlocked by the 20-floor campaign | Endless unlocked by the first Warden | have |
| Several | A weekly or rotating seeded challenge with leaderboard | None (`social-play-scope.ts` defers weekly) | **missing** |

## 3. What was built from this audit

Highest player value first, each inside the owner's design decisions (meta is variety only, no power unlocks):

0. **A bug the audit found: choosing Endless shut the ladder.** A run that felled the Warden and went on into Endless
   ends by the rent or a miss, never by `warden_cleared`, so `recordDescent` counted no Warden clear, opened no next
   Depth and set no Endless unlock, while the achievements did count the fall. Probed with a Depth 3 Endless run:
   `wardenClears: 0, bestDepth: 0`. `runFelledWarden` (`descent-record.ts`) now reads the Endless flag too, and the
   results screen's firsts follow it. No rules change: the record is the profile's, not the run's.
1. **Kit marks** (Balatro's stake stickers): for every start (each kit and no kit), the deepest Depth at which the
   Warden fell with it. Shown on the setup sheet's kit tiles and in the chase list. Mechanic block
   `progression.kit_marks`, hall room, save field `playerStats.kitMarks`.
2. **What waits below** (Hades' fated list, after a win): the results screen of a won or Endless run lists the next
   Depth and its rule, the starts not yet marked at the run's Depth, Endless's best floor, and the feats still open
   with their conditions. Pure read of the save (`src/shared/endgame-chase.ts`).
3. **The Warden's epilogue** (Hades' post-ending beats): one line per Depth after the Warden falls, and its own line
   past Depth 20 and when Endless collects. Content only.

## 4. Left for the owner

- **Built 2026-12-18** ([`SEEDED_TRIALS_2026-12-18.md`](SEEDED_TRIALS_2026-12-18.md)): the weekly trial, the daily's modifier of
  the day (from 2026-12-19 UTC) and ten authored challenges. The two items below are kept as they were written.
- **A weekly trial** with fixed modifiers (a kit, mutators, a vow) on a seeded week, beside the daily. It needs a menu
  entry, a share-key shape and a Steam board per week; it is the largest remaining gap, and a call on whether a second
  daily-like surface is wanted before launch.
- **An authored challenge list** (Balatro's 20): would be built from vows, kits and mutators; a content call.
- **Pick-your-own Depth rungs** (Heat): changes how difficulty is chosen; a design call.
- **A ladder past Depth 20**: changes the difficulty ceiling.
