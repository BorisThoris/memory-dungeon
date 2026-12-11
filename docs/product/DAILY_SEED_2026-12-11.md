# Today's descent: the daily seed (2026-12-11)

**The ruling.** On 2026-12-11 the owner ruled to build a daily seed now, with its own Steam leaderboard, without
waiting for the N11 playtest data (thesis §56.4). The thesis terms still bind: Appendix C.7 and §95 let a daily
return only as a **seed** inside the one mode, never as a mode. The ruling is noted in the thesis under §95 and C.7.

**Why now.** The competitor docs had it as owner question 2 ([`COMPETITOR_GAPS_2026-12-08.md`](COMPETITOR_GAPS_2026-12-08.md)),
waiting on N11. Two days later Fliptrail was found advertising daily challenges
([`COMPETITOR_REFRESH_2026-12-10.md`](COMPETITOR_REFRESH_2026-12-10.md)), so "none of the field has a daily" no longer held.

Code: `src/shared/daily-seed.ts` (the rules), `runStartState.ts` (the start), `runResolutionController.ts` (the end),
`src/main/steam-leaderboards.ts` (the board), `ChooseYourPathScreen.tsx`, `GameOverScreen.tsx`, `ProfileScreen.tsx`
and `copy/dailySeedCopy.ts` (what the player sees).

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
- **Pair-distance hints** do not count against the record today, so they do not count here either. That is the
  owner's open question 0 in the gaps doc.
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
  shown but the local line, and nothing waits on the network.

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
| **Needs a real Steam build** | That the client may create `DAILY_*` boards for this app ID, that Steam allows a board per day without a limit that bites, that `globalRank` comes back on the first upload, the entry count's freshness, and the community page's display name (a client-created board has none until set) |

## Left out on purpose

- **The Steam store page** makes no claim about the daily until a real Steam build has shown the board working
  (`docs/steam/steam-store-page.md`, "Deliberately left out").
- **A daily board view on the menu.** The records badge reads the fixed boards; a day's world and friends rows would
  need `downloadScores` per day. Not built until the upload is proven on Steam.
- **A Codex topic.** The Codex does not describe seeds or share keys, so it has nothing to amend; `ENCYCLOPEDIA_VERSION`
  is unchanged.
- **Notifications or reminders** of any kind (§25.1.9).
