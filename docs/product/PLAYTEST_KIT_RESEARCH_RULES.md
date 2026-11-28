# Playtest kit: the research rules only people can check (R4, R6, R8, R13)

Written 2026-11-29 for ST-8, the cold playtest in `STORE_TRAITS_REDESIGN_2026-11-27.md`. Eleven of the fifteen rules in
`PLAYER_RESEARCH_2026-11-27.md` are now held by code and the soak (relic design tests, `yarn soak --relic-value`, the
store ablation, the replay record). These four are about what a person understands, notices, enjoys or chooses, so no
simulated player can pass them. This kit turns each into a number from a session. Nothing here has been run yet.

## Who and how

- Six players first, then twelve (the October plan). None has played Memory Dungeon; at least half play roguelites.
- A normal build at normal pace: not the test deployment and not `?pace=fast`, since test-pace runs record no replays.
- One session each, about 45 minutes. The facilitator watches and does not explain. Each player keeps their own save.
- The facilitator writes on the score sheet below. Questions are read out word for word.

## R4: can a first-time player predict a relic from its text?

**Bar:** 80% of predictions correct after one reading.

1. At the player's first stop, before they buy, point at each of the three relics on the shelf in turn and ask:
   "Without buying it, what do you think this does in play? When would you see it work?"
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
2. Afterwards, compare the answers with the trigger log for that floor (read it from the save, or on the dev build
   with `window.__memoryDungeonE2e`).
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
- After the session, read the player's save: Profile shows "Runs started again: N of M" (`src/shared/replay-record.ts`,
  `playerStats.replayRecord`). It counts restarts from the results screen, from the menu, the same session and within
  ten minutes. Take the numbers from the save, not from memory.
- Report N of M per player and overall, then depth (floors reached) as the second number.
- Optional: the PENS questionnaire after the session (`PLAYER_RESEARCH_2026-11-27.md` names it as the validated
  measure of competence, autonomy and relatedness).

## Score sheet (one per player)

| Item | Answer |
| --- | --- |
| Player id, roguelite experience (none / some / lots) | |
| R4: relic, prediction, right / half / wrong (one row per relic shown) | |
| R6: floor, relic fired (from the log), noticed yes / no | |
| R8: relic held, fun 1-5, power 1-5 | |
| R13: runs ended, runs started again, seconds to restart, from results yes / no | |
| Free comment: "Which relic did you build around, and why?" (ST-8's question) | |

## Reporting

Write the result into `STORE_TRAITS_REDESIGN_2026-11-27.md` under the ST-8 row:
- each bar, met or not, with its numbers;
- the relics that failed R4 or R6;
- the fun/power plot;
- runs started again, N of M.

A failed bar becomes a task for the next step, not a change made during the session.
