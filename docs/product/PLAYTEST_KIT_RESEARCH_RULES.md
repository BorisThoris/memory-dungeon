# Playtest kit: the research rules only people can check (R4, R6, R8, R13)

Written 2026-11-29 for ST-8, the cold playtest in `STORE_TRAITS_REDESIGN_2026-11-27.md`. Eleven of the fifteen rules in
`PLAYER_RESEARCH_2026-11-27.md` are now held by code and the soak (relic design tests, `yarn soak --relic-value`, the
store ablation, the replay record). These four are about what a person understands, notices, enjoys or chooses, so no
simulated player can pass them. This kit turns each into a number from a session. Nothing here has been run yet.

## Self-guided remote playtest (the owner's choice, 2026-12-04)

The owner chose this over a facilitated session: nobody watches. The tester plays alone on the normal build, the game
asks the kit's questions at the moments a facilitator would have, and the answers go into the same playtest report. The
facilitated kit below stays the alternative, and its score sheet can still be laid over a self-guided report.

**The flow.**

1. Send the tester the normal build's link with `?playtest=1` on the end (normal pace: not the test deployment, not
   `?pace=fast`, whose runs are not recorded). Opening it once turns the playtest on for that profile
   (`playerStats.playtestMode`); it stays on across reloads until the tester presses **End playtest** in Settings.
2. They play as they like, about 45 minutes, a few runs.
3. At the end they copy the report (Settings > About > Move progress > **Copy playtest report**, as below) and send it
   whole, `json` block included. The answers already given stay in the report after the playtest is ended.

**What the game asks, and when** (the rules: `src/shared/playtest-answers.ts`):

- **R4, at a stop, before buying:** for each relic on the shelf this profile has not predicted yet, at most three a
  stop: "In your own words: when would this kick in, and what would you notice in play?" (the card shows the relic's
  text, so the self-guided wording asks for the trigger and the effect as the player pictures them, not a reading of the
  card). Free text, or Skip. Each
  relic is predicted once per profile.
- **R6, after a floor clear while relics are held:** on every floor up to floor 9, then every third floor, whether or
  not a relic fired (so a false alarm counts too): "Did any of your relics do something on that floor? Which, and
  what?" The held relics as choices, plus None, and an optional sentence. The answer rides on the run (it survives
  putting the run down and continuing it) and joins the run's record when it ends.
- **R8 and the ST-8 question, after a run that held a relic ends:** only once the tester has already pressed Play again
  or gone to the menu, so the questions never stand between a finished run and the next one and R13 stays honest: fun
  and power 1 to 5 per relic held, and "Which relic did you build around, and why? What did it change?"

**What the report then holds** (data version 2): a line saying since when the playtest is on; an **R4 predictions**
section, one line per relic with what the tester wrote (or "skipped"); and per run, beside the trigger log, **R6
answers** as `F3: said Tallow Candle | fired Tallow Candle x2, Second Wind x1` (what they noticed against what really
fired on that floor), **R8 ratings** and **Built around**.

**Scoring and tallying.** Put each tester's report in a folder as `<player>.report.txt` and run
`yarn playtest:tally <folder>`. R6, R8 and ST-8 are read from the answers (ST-8 counts a player as naming a relic if any
of their runs names one with a reason; R8 takes each relic's latest rating). R4 needs a person: the tally lists every
unscored prediction under "R4 predictions to score" and counts none of them. Read each against the relic's text and
what it does (the roster below), then score it in `<player>.sheet.json`:

```json
{ "player": "P01", "r4": [{ "stop": 3, "relic": "Tallow Candle", "score": "half" }] }
```

A sheet's rows win over the report's row for row (R6 by run and floor, R8 by relic, ST-8 whole) and its R4 rows give
the predictions their scores by relic. A self-guided report without a sheet is not listed as incomplete; a version-1
report (from before the answers) still needs one. Only a skipped prediction is left out entirely.

## Who and how

- Six players first, then twelve (the October plan). None has played Memory Dungeon; at least half play roguelites.
- A normal build at normal pace: not the test deployment and not `?pace=fast`, since test-pace runs record no replays.
- One session each, about 45 minutes. The facilitator watches and does not explain. Each player keeps their own save.
- The facilitator writes on the score sheet below. Questions are read out word for word.
- Nothing has to be switched on before the session. The game records every normal-pace run's relics, their triggers
  by floor and whether another run followed, on the tester's device only; the facilitator copies it at the end (below).

## Taking the report (after the session, about one minute, no devtools)

The playtest report (`src/shared/playtest-report.ts`, added 2026-12-03) is everything R6 and R13 need from the save,
as one block of text. It holds no name, account, seed or share key, and the game sends nothing anywhere.

1. Let the run in front of the tester end (a run still in play, or put down to the menu, is not in the report: only a
   run that reached its results screen counts, as for "runs started again").
2. From the main menu (or the pause menu in a run) open **Settings**, choose **About**, then **Move progress**.
3. Under **Playtest report**, press **Copy playtest report**. The game says "Copied" and shows the text in a box
   underneath. If it says it could not copy, click into the box (it selects everything) and press Ctrl+C.
4. Paste it into the session's message or document, labelled with the player id. Keep the whole text, including the
   `json` block at the end: that block is what gets totalled across players.

The control is not hidden behind a switch: it sits beside Export progress in Settings > About > Move progress, works the
same on the web build and the desktop build, and reads only what the save keeps. An ordinary player who presses it gets
a summary of their own runs and nothing else happens.

The report keeps the last 12 recorded runs (take it after each tester's session) (its "Runs in this report: X of Y" line says how many of how many) and is recorded from the build
of 2026-12-03 on: a run played on an older build has no relic lines. Test-pace runs (`?pace=fast`, the test site)
record nothing, so play the normal build.

## How to read the report

```
MEMORY DUNGEON PLAYTEST REPORT
Made 2026-12-03 15:00 UTC on build rules 116.

R13 runs started again: 1 of 2 (from results 1, same session 1, within 10 min 1, median 42 s to the next run).
Runs in this report: 2 of 2 finished on this profile.

Run 1 - 2026-12-03 13:40 UTC - rules 116 - reached floor 4 - ran out of misses
  Relics held: Tallow Candle (uncommon), Second Wind (uncommon)
  R6 triggers by floor:
    F3: Tallow Candle x2
    F4: Tallow Candle x1, Second Wind x1
  Next run: started again after 42 s, from the results screen, same session
```

- **R13.** The "runs started again: N of M" line is the headline number for this player; add N and M across players for
  the overall share. Each run's "Next run" line is the per-run answer for the score sheet: "started again after S s,
  from the results screen" (yes, with seconds) or "no run started after it". Depth, the second number, is each run's
  "reached floor".
- **R6.** "R6 triggers by floor" lists every floor on which a held relic fired and how many times (x2 = twice on that
  floor). For each floor the player was asked about, a relic listed there is a trigger to score noticed / not noticed;
  a floor with no line had no trigger, and an answer naming a relic there is a false alarm, not a notice. A relic sold
  at a stop still shows on the floors it fired before it went.
- **R8.** "Relics held" is the list to rate fun and power for, with the rarity each was found at (from rules 116 a
  ranked relic's rarity is its rank: a rare Long Look is rank 3).
- The `json` block carries the same numbers with relic ids (`replay.runsStartedAgain`, `replay.runsEnded`,
  `runs[].triggers[]` with `floor`, `id`, `times` and `amount`, `runs[].nextRun`), for totalling in a sheet.

## R4: can a first-time player predict a relic from its text?

**Bar:** 80% of predictions correct after one reading.

1. At the player's first stop, before they buy, point at each of the three relics on the shelf in turn and ask:
   "In your own words: when would this kick in, and what would you notice in play?" (the same wording as the
   self-guided card; ask it before they buy)
2. Score each answer **right** (names the trigger and the effect), **half** (one of the two) or **wrong**.
3. Repeat at the second stop for any relic not yet seen.

Score per relic across players. A relic under 80% has its text rewritten (one clause, `relic-design-rules.test.ts`
R4), not its rule.

## R6: does the player notice a relic firing?

**Bar:** players notice at least 80% of triggers.

The game logs every trigger with its floor (`run.relicTriggers`, `src/shared/relic-trigger-log.ts`; the HUD shows a chip
sized by how much it did).

1. After each floor clear on which a held relic fired, ask before the next floor starts: "Did any of your relics do
   something on that floor? Which, and what?"
2. Afterwards, compare the answers with that floor's line in the playtest report ("R6 triggers by floor", see
   "Taking the report" below). No devtools: the report is copied from the tester's own build.
3. Noticed = the player named the relic, or described its effect, for a floor on which it fired.

A relic under 80% gets a bigger beat (its chip's size class in `relicTriggerFeedbackModel.ts`) or an on-board cue.

## R8: rate fun and power separately

**Bar:** nothing is cut for being strong; only a relic low on both is a candidate to cut.

After the session, for each relic the player held, ask two questions on a 1-5 scale:
- "How much did you enjoy having it?" (fun)
- "How much did it help your run?" (power)

Plot fun against power per relic.
- High fun with high power is fine, and the soak's R7 flags decide whether it needs trimming.
- High fun with low power is reworked upward, not cut (R8).
- Only low on both is a candidate to cut.

Compare power ratings with the soak's measured gain (`yarn soak --relic-value`): a gap means the player cannot see
what the relic does for them, which is an R6 problem.

## R13: does the player start another run unprompted?

**Bar:** the headline number is the share of finished runs followed by another run the player chose to start.

- When a run ends, the facilitator says nothing and waits up to two minutes. Note whether the player starts another run
  and how long it takes.
- After the session, take the playtest report (below): its line "R13 runs started again: N of M" is the save's replay
  record (`src/shared/replay-record.ts`, `playerStats.replayRecord`; Profile's Recent runs tab shows the same N of M).
  It counts restarts from the results screen, from the menu, the same session and within ten minutes, and each run's
  "Next run" line says how fast. Take the numbers from the report, not from memory.
- Report N of M per player and overall, then depth (floors reached) as the second number.
- Optional: the PENS questionnaire after the session (`PLAYER_RESEARCH_2026-11-27.md` names it as the validated
  measure of competence, autonomy and relatedness).

## Score sheet (print one page per player)

Fill the R4, R6-asked and R8 columns during the session; fill the "from the report" columns afterwards from the
playtest report. Questions are on the sheet so they are read word for word.

**Player id:** ________ **Date:** ________ **Roguelite experience:** none / some / lots **Build:** web / desktop

**R4 - before buying, per relic on the shelf:** "Without buying it, what do you think this does in play? When would
you see it work?" (right = trigger and effect, half = one of them)

| Stop | Relic | What the player said (short) | right / half / wrong |
| --- | --- | --- | --- |
| 1 | | | |
| 1 | | | |
| 1 | | | |
| 2 | | | |
| 2 | | | |
| 2 | | | |

**R6 - after each floor clear, before the next floor:** "Did any of your relics do something on that floor? Which,
and what?"

| Run | Floor | Player's answer (relic or effect) | From the report: relics fired on this floor | Noticed each? yes / no |
| --- | --- | --- | --- | --- |
| | | | | |
| | | | | |
| | | | | |
| | | | | |
| | | | | |
| | | | | |

**R8 - after the session, per relic held:** "How much did you enjoy having it?" (fun) and "How much did it help your
run?" (power), 1 to 5.

| Relic (and rarity, from the report) | Fun 1-5 | Power 1-5 |
| --- | --- | --- |
| | | |
| | | |
| | | |
| | | |

**R13 - when a run ends, say nothing and wait up to two minutes.**

| Run | Seen: started another? yes / no, seconds | From the report: "Next run" | Reached floor |
| --- | --- | --- | --- |
| 1 | | | |
| 2 | | | |
| 3 | | | |

From the report: **runs started again ____ of ____** (from results ____, same session ____, median ____ s).

**ST-8:** "Which relic did you build around, and why?" ______________________________________________

Report pasted and labelled with the player id: [ ]

## The relics a player can meet (rules 116)

Read off the rules-116 stop on 2026-12-03 (the shelf's candidate rules in `run-store-rules.ts` for every relic id, and
the same 21 seen in `rollStoreStock` over 3,000 seeds), so the facilitator can recognise each name on the shelf and in
the report. Twelve rules-114 pool relics are not shelved yet, and the Miser's Purse comes from a Curio, not a stop. Rarity is the shelf's: the four ranked relics (marked *) are offered at any rarity from rules 116, and
their rarity is their rank (common 1, uncommon 2, rare 3).

| Rarity | Relics |
| --- | --- |
| Common | Cartographer's Pin, Cinder Heart, Conduit Coil, Deep Pockets*, Frenzy Dial, Gilded Chain*, Interest Coin, Lead Apron, Long Look*, Mend Thread |
| Uncommon | Bone Heart, Gambler's Purse (only on a streak), Hot Streak, Moss Heart, Second Wind, Stasis Anchor, Tallow Candle*, Tide Heart |
| Rare | Blood Price, Glass Crown, Minted Halo |

## Reporting

The numbers are totalled by `yarn playtest:tally <folder>` (`scripts/playtest-tally.ts`), not by hand:

1. Make one folder per round (`playtest-round-1/`, six players; `playtest-round-2/`, twelve).
2. Per player, save the pasted report as `<player>.report.txt` (the whole text, json block included) and the score
   sheet as `<player>.sheet.json`: copy `docs/product/playtest/P01.sheet.template.json`, rename it, and replace its
   example rows with the player's (the fields are described in `scripts/playtest-sheet.ts`). Write relics by the name the
   shelf shows or by id; either is read. R6 run numbers are the report's ("Run 2"). A player who names no relic for ST-8
   gets `"relic": null`. The paper sheet below holds the same columns, for a facilitator who copies it over afterwards.
3. Run `yarn playtest:tally playtest-round-1 --out=playtest-round-1/result.md`. It prints and writes the section below:
   each bar met or not with its numbers, the relics under R4's and R6's 80%, the fun/power table, runs started again,
   and a list of anything to fix first (a missing sheet, an R6 row naming a run the report does not have).

Keep the session folders out of the repository (they are a tester's runs); paste only `result.md`.

Write the result into `STORE_TRAITS_REDESIGN_2026-11-27.md` under the ST-8 row:
- each bar, met or not, with its numbers;
- the relics that failed R4 or R6;
- the fun/power plot;
- runs started again, N of M.

A failed bar becomes a task for the next step, not a change made during the session.
