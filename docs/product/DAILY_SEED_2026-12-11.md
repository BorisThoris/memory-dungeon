# Today's descent: the daily seed (2026-12-11)

**The ruling.** On 2026-12-11 the owner ruled to build a daily seed now, with its own Steam leaderboard, without
waiting for the N11 playtest data (thesis §56.4). The thesis terms still bind: Appendix C.7 and §95 let a daily
return only as a **seed** inside the one mode, never as a mode. The ruling is noted in the thesis under §95 and C.7.

**Why now.** The competitor docs had it as owner question 2 ([`COMPETITOR_GAPS_2026-12-08.md`](COMPETITOR_GAPS_2026-12-08.md)),
waiting on N11. Two days later Fliptrail was found advertising daily challenges
([`COMPETITOR_REFRESH_2026-12-10.md`](COMPETITOR_REFRESH_2026-12-10.md)), so "none of the field has a daily" no longer held.

Code: `src/shared/daily-seed.ts` (the rules), `runStartState.ts` (the start), `runResolutionController.ts` (the end),
`src/main/steam-leaderboards.ts` (the board), `ChooseYourPathScreen.tsx`, `GameOverScreen.tsx`, `ProfileScreen.tsx`,
`DailyBoard.tsx` with `records/dailyBoard.ts` (the day's board in the game) and `copy/dailySeedCopy.ts` (what the player sees).

## What the player sees

- **Choose Your Path, entry II, "Today's descent".** It sits between the recommended run and the library, with the
  date (UTC) and a **Descend** button. It is not in the mode library, because it is not a mode.
- **After the day's attempt**, the entry reads "Counted: floor N, S score" (or "left unfinished") and offers
  **Play it again**.
- **The results screen** names the day ("Today's descent · December 11, 2026", in the player's language) and says
  one of these:
  - the attempt counted, and was kept in this profile;
  - the attempt counted, and its rank on the day's Steam leaderboard, once Steam answers;
  - seen marks were on, so it was kept and not posted;
  - it was a later run on the board, so it did not count.
- **The Profile's run ledger** gets one line: days played, the best day, and the days in a row when two or more.
- **The day's board** (added 2026-12-13, after Mega Memory put its daily's rank and top 5 in game): under entry II,
  and on the results screen of the day's counted attempt, the day's Steam board at that run's rules version.
  - **World**: the day's top five, then the player's own row apart beneath them when they rank lower, and a line
    "Your place today: 41 of 1,204" once they have posted. **Friends**: the player's friends on the day's board,
    the player kept in when below the cut. The same tabs and row styling as the records badge (`GlobalRecord.tsx`).
  - The results screen reads the board again when the upload's rank comes back, so the player's own row is there.
  - An empty day says "No one has posted today's descent yet"; an empty Friends tab says so too.
  - **Without Steam** (browser, Play, itch, no client): one quiet line, "Today's leaderboard is on Steam." Never an
    error, nothing waits on the network. On a phone or a short landscape window entry II leaves the line out (they are never the
    Steam build, and it pushed entries III and IV past the fold in `ui-fit-contract`); the results screen keeps it. **The demo** shows the locked entry with no board and reads none: the
    renderer does not ask (`readDailyBoard`) and main refuses (`enabled` is false in the demo flavour).

## Decisions

### The seed

- **The day** is the UTC calendar day, `YYYYMMDD`. Everyone in the world plays the same board from 00:00 UTC.
  A run keeps the day it started on: one begun at 23:59 and ended after midnight is still that day's.
- **The seed** is `hashStringToSeed('memory-dungeon:daily:v1:' + YYYYMMDD) & 0x7fffffff`, or 1 if that is 0.
  - `hashStringToSeed` is the FNV-1a hash in `rng.ts`.
  - The mask keeps the range `createNewRun` draws random seeds from.
  - No network and no secret are needed to know today's seed.
  - The `v1` means a change to the derivation is a new string, never a reshuffle of old days.
  - The seed of 2026-12-11 is pinned in `daily-seed.test.ts` (2128301846). The test also checks 366 days for
    distinct seeds, and the UTC key of one instant written in three time zones.
- **The run** is the share key `md1:classic:<GAME_RULES_VERSION>:<seed>`, built through `createRunFromShareKey`:
  - Classic at the default setup: no kit, no bans, Depth 0, no camp, default pace.
  - Like any shared seed, it plays the first omens and takes nothing from the profile: not the runs finished, the ban
    list or the first-run floor. Everyone on one rules version is dealt the same game.
  - Two settings that change the rules are pinned to their defaults for the daily: the weaker shuffle and the shuffle
    score tax.
  - Pacing stays the player's, as it does on the global record: the resolve delay and Echo.
- **No rules bump.** The daily is a seed. A pasted daily key replays the same board, and never counts as the day's
  attempt: only the entry marks a run (`RunState.dailySeed`).

### Attempts: the first one counts

- The day's **first start** is its counted attempt. It is written to the save **as it starts**
  (`recordDailyAttemptStart`), so leaving to the menu, closing the game or losing all spend the day.
- Best-of was rejected. This is a memory game, so a second try on the same board is a different test: the player
  already knows where the cards lie.
- Later starts the same day play the same board with `counted: false`. They are ordinary recorded runs (best score,
  history), like a Rematch, but write nothing to the day and post nothing to its board.
- A test-pace (`?pace=fast`) or cash-in (`?combo2=1`) start never counts.
- **Enforced locally only.** A player who deletes their save can try again, and anyone can compute tomorrow's seed
  and play it as a shared key first. The thesis forbids an online authority, so this is the honest limit. The Steam
  board keeps each player's best upload (KeepBest), so a second profile on one Steam account can only replace a score
  with a higher one.

### Assists

The daily follows the global record's rule (`runAssist.ts`) rather than adding a second standard:
- **Seen-card marks** on at any point: the run plays, is kept in the profile marked assisted, and does not post. It
  still spends the day.
- **Pair-distance hints** do not count against the record (the owner's ruling, 2026-12-11), so they do not count here
  either.
- **Calm** is a setup choice, and the daily starts at the default setup, so a daily is never Calm.
- Practice, the debug tools and a demo build never post, the same as on the fixed boards
  (`steamLeaderboardRunEligible`).

### The board

- One Steam leaderboard per day and rules version: **`DAILY_<YYYYMMDD>_R<rules>`**, for example
  `DAILY_20261211_R123`. Descending, numeric, the score ranked, the floor in the details.
- The rules version is in the name because other agents are landing rules 124 and 125: two builds on one day deal
  different games, and one board for both would rank different games against each other.
- **Created by the client** with `findOrCreateLeaderboard`, which the `@pipelab/steamworks.js` fork has. No
  Partner-site row is needed per day. That is also why the daily is not in `STEAM_LEADERBOARDS`: every run would post
  to it.
- Main checks the day against **Steam's server clock** (`utils.getServerRealTime`, or the machine's clock if Steam
  cannot say). Today or yesterday may post, so a run ended just after midnight still counts. A machine set to 2099
  cannot open a board.
- One upload per day per session in main. The renderer sends only the counted attempt.
- The upload's own entry gives the **global rank**. The entry count comes from `getLeaderboardEntryCount`. Both
  reach the results screen when Steam answers, never before; the rank is also kept beside the day in the save.
- **Without Steam** (browser build, itch, a machine without the client): `uploadDailyRun` answers null, nothing is
  shown but the local line and, in the board's place, the quiet "on Steam" line; nothing waits on the network.
- **Reading the day's board** (`getDailyLeaderboard`, IPC `steam:get-daily-leaderboard`): main takes only a real
  `YYYYMMDD` and a positive rules version from the renderer, and only today or yesterday on Steam's clock. It
  **finds** the board and never creates it, so looking at the menu makes no boards; a day nobody has posted reads as
  empty. Three downloads: the global top five, the friends (Steam returns them all), and the player's own entry
  (global around the user, no rows either side). Cached for a minute per board, dropped when the day's upload lands;
  a read begun before the upload does not refill the cache.

### The record: an observation, not a streak that breaks

`playerStats.dailySeed` (save-field policy row `playerStats.dailySeed`, policy version `save-224-v15`):
- the last 60 days, each with the rules version, score, floor, whether it ended, assisted and the Steam rank;
- a days-played total that keeps counting past the 60.

The Profile shows days played, the best (unassisted, finished) day, and the days in a row up to today or yesterday.
Thesis §25.1.3 allows a record of consecutive days as an observation. Nothing is lost by missing a day, and no copy
mentions a missed day, a countdown or a reward. The removed daily's achievements, honours, mutator table and streak
grace did not come back (`docs/REMOVED_MODES.md`).

## Verified, and what still needs a real Steam build

| Claim | How it is checked |
|---|---|
| Same seed for every machine and time zone; distinct per day | `src/shared/daily-seed.test.ts` (UTC keys from three zones; 366 distinct seeds; pinned value; run under `TZ=Pacific/Kiritimati` and `TZ=America/Los_Angeles` too) |
| The daily is dealt the same for any profile and any of those settings | `runStartState.test.ts` (a fresh profile against a veteran with bans, runs and odd shuffle settings) |
| The daily's key is an ordinary Classic key that replays the board and does not count | `daily-seed.test.ts` |
| One counted attempt, spent at the start, the ending written across midnight | `useAppStore.test.ts` ("today's descent in the store") |
| The board name, find-or-create with the fork's enums, upload with the floor, the rank, refusals (assisted, practice, test pace, debug, demo, a day Steam's clock has not reached) | `src/main/steam.test.ts` with the mocked `steamworks.js` client; `src/main/ipc.test.ts` for the IPC's input checks |
| The menu entry, a run from the menu to the results screen, the replay offered uncounted | `e2e/daily-seed.spec.ts`, with screenshots |
| The day's board: found not created, the three downloads, the player's own row below the top five, empty and missing days, the demo and an unopened day read nothing, the cache dropped by the upload | `src/main/steam.test.ts` ("today's descent's board in the game"); `ipc.test.ts` for the input checks |
| The board's lines, its place line, the quiet line without Steam, a refresh after the upload, a rejecting bridge | `records/dailyBoard.test.ts`, `DailyBoard.test.tsx` with a faked bridge |
| The quiet line in the browser; with the bridge faked as Steam, the results screen and the entry show the top five, the place and the Friends tab; the demo's entry has no board | `e2e/daily-seed.spec.ts` (screenshots `01`, `04`, `04b`, `05`); `e2e/demo-flavour.spec.ts` |
| **Needs a real Steam build** | That the client may create `DAILY_*` boards for this app ID, that Steam allows a board per day without a limit that bites, that `globalRank` comes back on the first upload, the entry count's freshness, the community page's display name (a client-created board has none until set), that `downloadScores` reads a client-created board, and that the around-user request with an empty range returns just the player's entry |

## Since: modifiers and the weekly trial (2026-12-18)

From 2026-12-19 UTC each day carries one modifier (a kit, Wild, a vow or Depth 1), and its board takes the modifier's code
(`DAILY_<YYYYMMDD>_R<rules>_<code>`); days before are unchanged. The weekly trial runs on this same machinery with an ISO
week for a day. See [`SEEDED_TRIALS_2026-12-18.md`](SEEDED_TRIALS_2026-12-18.md).

## Since: the calendar of past trials and the provisional place (2026-12-18)

Gap 4 of [`COMPETITOR_REFRESH_2026-12-18.md`](COMPETITOR_REFRESH_2026-12-18.md), presentation only: no rule, save field or
rules version changed. The Profile's Recent runs tab has a **Calendar** link beside the daily line. It opens a sheet
(`TrialCalendarSheet.tsx`, model in `src/shared/trial-calendar.ts`). **Days** shows the last 60 UTC days as Monday-first
month grids. Each day shows whether it was played, left unfinished or ended with the Warden felled, plus the floor
reached, and a gold tick from 2026-12-19 on, when days have a modifier. The day in focus is spelled out under the grid:
score, floor, modifier, and the stored Steam place, provisional on today and final before. The line above the grid
counts the days played and the days in a row, as an observation. **Weeks** lists the weekly trial newest first, back to
the first week played. The grid keeps one tab stop. The arrow keys move a day or a week, and Home and End jump to the ends
of the window. A pad sends the same keys, because `gamepadNavigation.ts` gives a `role="grid"` first refusal, as it does a
toolbar. The trial boards (`DailyBoard.tsx`) now mark the player's place provisional until the day or week closes,
naming the UTC time it closes, and final after. The copy never counts down. Checked by
`src/shared/trial-calendar.test.ts`, `TrialCalendarSheet.test.tsx`, the board tests and `e2e/trial-calendar.spec.ts`.

## Left out on purpose

- **The Steam store page** makes no claim about the daily until a real Steam build has shown the board working
  (`docs/steam/steam-store-page.md`, "Deliberately left out").
- **A Codex topic.** The Codex does not describe seeds or share keys, so it has nothing to amend; `ENCYCLOPEDIA_VERSION`
  is unchanged.
- **Notifications or reminders** of any kind (§25.1.9).
