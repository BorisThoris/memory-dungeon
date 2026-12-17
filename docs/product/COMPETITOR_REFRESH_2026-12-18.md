# Competitor refresh, 2026-12-18

The fifth pass, three days after [`COMPETITOR_REFRESH_2026-12-15.md`](COMPETITOR_REFRESH_2026-12-15.md). It builds on
[`COMPETITOR_GAPS_2026-12-08.md`](COMPETITOR_GAPS_2026-12-08.md) and [`ENDGAME_HOOKS_2026-12-17.md`](ENDGAME_HOOKS_2026-12-17.md).
Games and gaps those three cover are not repeated here unless something changed.

**Headline.** No new direct competitor appeared. The memory roguelikes the earlier docs track posted no news since
12-15, and the new entrants still have no reviews. The one event that matters is Valve's: **the February 2027 Steam Next
Fest is cancelled**, and our launch plan is built on it (see "Time-sensitive" below). Among the leaders, Slay the Spire 2
added a short-run mode and a mode past its top Ascension, and its Daily Climb is the model for a daily with fixed
modifiers. Balatro shipped no update.

## Method and limits

- **Fetched 2026-12-18:**
  - Steam store searches sorted by release date, both released and coming-soon. The terms were "memory", "memory card",
    "matching pairs", "memory roguelike", "concentration", "pairs", "memory match" and "flip". The titles were filtered by
    keyword and every candidate's `appdetails` was read.
  - `ISteamNews` for the 20 games tracked so far.
  - Store-page review tooltips for Mailu, Rune Caves, Replicat, Momoawase and Fuji Flip.
  - `appdetails` and the Deck report for Slay the Spire, Slay the Spire 2 and Balatro.
  - The iTunes search API (US) on five genre terms, with lookups on four apps.
  - itch.io's newest pages for the tags memory, matching, and card-game + memory.
  - Steamworks' upcoming-events, Feb 2027 and June 2027 Next Fest pages, plus web searches on the leaders' updates.
- **Not fetched or blocked:**
  - Google Play listings were not opened.
  - The `appreviews` JSON endpoint still redirects to the store front.
  - The Couch Co-Op Fest 2027 Steamworks page returned an error.
  - gamedev.net and godisageek returned 403.
  - Trailers were not watched.
  - Mega Crit's own patch-note pages were not opened. Slay the Spire 2 details come from press and one third-party guide, and say so where it matters.
- **Raw files:** `/mnt/d/agent-work/memory-dungeon/2026-12-18-competitors/raw/` (search JSON, appdetails, news).
- **Evidence weight:** as in 12-08. A reviewed game, or a leader with a large player base, counts as evidence. Games with
  no reviews are context only.
- No local model was used.

## 1. Known competitors since 2026-12-15

| Game | Change | Source (fetched 2026-12-18) |
|---|---|---|
| Replicat (3509430) | None. 223 reviews, 99%, same as 12-15; last news 2026-06-26 | [store](https://store.steampowered.com/app/3509430), [news](https://store.steampowered.com/news/app/3509430) |
| Pairs & Perils, Memoria Arcana, Neuroflip, Lost Mastery | No news after the dates in the 12-15 doc | `ISteamNews` per app (raw files) |
| Mega Memory (4277730) | No news after 2026-12-10 | [news](https://store.steampowered.com/news/app/4277730) |
| Mailu (5631680), Rune Caves (4682990), Momoawase (4956350), Fuji Flip (5466410) | Still "No user reviews". Mailu has posted no news at all. Momoawase's last post is the 12-12 controller fix; Fuji Flip's is the 12-06 Fuji Cards mode | store pages, [Momoawase news](https://store.steampowered.com/news/app/4956350), [Fuji Flip news](https://store.steampowered.com/news/app/5466410) |
| Cats and Hats, Memory Palace, Fliptrail, Matcharya, Pair Slayer, Runemoria, Matchstone, WHERE MEMORY FAILS | No news since 12-15. WHERE MEMORY FAILS still says "Q4 2026" with 13 days left | `ISteamNews`; search result date column |

## 2. New entries

| Game | Store / date | What it does | What it means for us |
|---|---|---|---|
| **Steam Next Fest, February 2027: cancelled** | Steamworks; announced 2026-11-30 | Valve cites a backlog in its build and store reviews. Registered games are dropped and may sign up for June 14-21, 2027. There is no replacement event, and a game released before June cannot take part ([Steamworks Feb 2027](https://partner.steamgames.com/doc/marketing/upcoming_events/nextfest/feb_2027?l=english), [GGRecon 2026-12-01](https://www.ggrecon.com/articles/steam-next-fest-february-2027-cancelled/)) | Our plan targets this Fest and a release around 15 April 2027 (`docs/steam/steam-launch-plan.md` §"Launch timeline", `STEAM_RELEASE_PLAN_2026-11-27.md` O2). **The plan is broken as written.** See "Time-sensitive" |
| Steam Next Fest, June 2027 | Steamworks, fetched 2026-12-18 | June 14-21. Register by **25 April 2027, 23:59 PDT**. Submit the demo and store page by 10 May for Press Preview (24 May at the latest). The store page must be public, the demo publicly playable when the Fest begins, and the **release date after 21 June 2027**. A game gets one Next Fest only ([Steamworks June 2027](https://partner.steamgames.com/doc/marketing/upcoming_events/nextfest/june_2027)) | The only Next Fest before the autumn. It and an April release exclude each other |
| Steam sale calendar, H1 2027 | Steamworks, fetched 2026-12-18 | Winter Sale runs 17 Dec 2026 to 4 Jan 2027. Spring Sale is 18-25 Mar 2027 and Summer Sale 24 Jun-8 Jul 2027. A game must be released **at least 30 days before an event starts** to discount in it. **Couch Co-Op Fest** runs 8-15 Feb 2027, "games playable locally on one device" ([Steamworks upcoming events](https://partner.steamgames.com/doc/marketing/upcoming_events)) | An April release misses the Spring Sale. For the Summer Sale, the release must come by 25 May. Couch Co-Op Fest might suit Pass and Play, but its rules page errored. **Unconfirmed:** whether unreleased games with a demo, or competitive hot seat, qualify |
| Slay the Spire 2 (2868840), Major update v0.113.0 | Steam, 2026-11-12 (main branch Major Update 3 v0.111.1 was 11-19, beta v0.115.0 on 12-11) | **Blitz**: no map, gold does not matter, four encounters an Act, a pick of 3 from 10 cards at the start, 5 Ascensions of its own. **Dread**: opens after Ascension 10 with *every* character; every Ascension modifier on, bosses buff their Act ([Gameluster 2026-11-13](https://gameluster.com/slay-the-spire-2-biggest-update-fool-blitz-dread/)). v0.115.0 changes how Dread unlocks and adds Steam Workshop mod rules (secondary reports: [bloxodes](https://bloxodes.com/articles/slay-the-spire-2-beta-v0-115-0-patch), [Automaton 2026-12-11](https://automaton-media.com/articles/newsjp/20261211-484559/); Mega Crit's notes not read) | Dread, gated on every character, is the same shape as our kit marks (`ENDGAME_HOOKS_2026-12-17.md` §3), with a harder mode as the prize. Blitz is a second mode. Only Classic and Pass and Play ship, so Blitz is closed for us |
| Slay the Spire 2: Daily Climb | Steam, since Early Access (2026-03-05) | Every 24 h: a fixed character, a set Ascension and **three modifiers**, one seed for everyone, one leaderboard. Opens after a first win. Custom Mode lets you practise any modifier. Daily and Custom runs earn no achievements or Epochs. **Source: one third-party guide ([bossdown](https://bossdown.com/guides/slay-the-spire-2-daily-climb-guide/)); unconfirmed against Mega Crit** | The leader's daily is a set challenge. Ours is a plain seed (`src/shared/daily-seed.ts`: "plain Classic share key at today's rules, no kit, bans or Depth") |
| Slay the Spire 2 store page | `appdetails`, 2026-12-18 | $24.99, **-20% in the Winter Sale** ($19.99). Deck **Verified**. 14 languages, no demo. Declares Playable without Timed Input, Steam Leaderboards, Steam Cloud and a new accessibility token, `#category_playable_at_your_own_pace` | The leader ticks "Playable at Your Own Pace", which we cannot tick yet (`docs/steam/steam-store-page.md`, row 1) |
| Balatro (2379780) | `appdetails`, 2026-12-18; press | $14.99, -20% in the Winter Sale. Deck Verified. Declares Color Alternatives, Playable without Timed Input and Touch Only. The 1.1 update had no release date as of mid-September, and **nothing new dated December 2026** was found ([PC Gamer](https://www.pcgamer.com/games/card-games/balatro-developer-localthunk-turns-up-on-discord-to-talk-about-the-1-1-update-and-life-after-burnout-i-truly-am-having-the-best-time-making-the-game-now/), [God is a Geek 2026-09](https://godisageek.com/2026/09/balatro-1-1-update-new-jokers-lunker/)) | No new hook. Both leaders run -20% as their winter discount |
| Slay the Spire (646570) | `appdetails`, 2026-12-18 | $24.99 at -75%. Deck Verified. Declares Adjustable Text Size and Remote Play on Phone, Tablet and TV | Context for the store tick list |
| **Memory Game - Match Pairs** (iOS 1504889107) | App Store, v1.4.0 on 2026-12-16; 4.7 from 55 ratings | A daily: the same board for everyone, **one attempt**, a ranking. The new version shows the ranking as **provisional with the time left before it is final**, and keeps **past challenges in a calendar**. Also adds 3 languages and 2 decks ([App Store](https://apps.apple.com/us/app/memory-game-match-pairs/id1504889107)) | The closest mobile daily to ours. We keep 60 days of history (`DAILY_HISTORY_LIMIT`, `daily-seed.ts`) but show them only as a Profile line (`ProfileScreen.tsx`). The board does not say a day's place is still moving (`DailyBoard.tsx`) |
| Memory Matches 2 (iOS 500028364) | App Store, v4.3.2 on 2026-12-15; 4.8 from 9,666 | Four modes (Timed, Accuracy, pass-and-play for 2-5 players, RedX). The new version adds a note on **how Accuracy is scored**, with a way back to the classic scoring ([App Store](https://apps.apple.com/us/app/memory-matches-2-brain-game/id500028364)) | We have score terms and a floater (`src/shared/score-terms-rules.ts`). Pass-and-play for up to 5 players is the mobile norm |
| Memotap: Daily Memory Games (iOS 6761338597) | App Store, v1.9.1 on 2026-12-17; 0 ratings | Six memory games, each with a new puzzle every day, including pairs ([App Store](https://apps.apple.com/us/app/memotap-daily-memory-games/id6761338597)) | Context: dailies are now standard in mobile memory apps |
| Flip Match: Memory Game (iOS 6757060734) | App Store, first released 2026-03-10, updated 2026-12-16; 4.7 from 5,472 | A relaxed pairs game with growing layouts ([App Store](https://apps.apple.com/us/app/flip-match-memory-game/id6757060734)) | Not seen in earlier docs. It shows the size of casual mobile demand; it is not a roguelike |
| Card of Darkness (iOS 1364257627) | App Store, v1.1.7 on 2026-12-14 | Adds a **"Fast Animations"** option to fix input delays ([App Store lookup](https://apps.apple.com/us/app/card-of-darkness/id1364257627)) | We have it: Resolve Delay goes down to 0.5x (`RESOLVE_DELAY_MULTIPLIER_MIN`, `src/shared/contracts.ts`) |
| **Twelve Moons: A Korean Roguelike Card Game** (itch) | itch, published 2026-12-16, in development | A short-run roguelike built on hwatu month-matching against a rival, over nine stages, with markets, charms and bosses ([itch](https://hyunary.itch.io/twelve-moons-roguelike)) | A matching roguelike, but a fishing game (play and draw to take matches), not concentration. Context |
| Pairs Aboard (itch) | itch, published 2026-12-17 | Pairs on a rain timer. Noah **calls for one pair at a time, and finding it first pays extra and adds time**. A once-a-level look-out shows every tile, and a Calm mode has no timer. Says it was made with Claude ([itch](https://storehouse.itch.io/pairs-aboard)) | We have the called pair: the Shifting spotlight's bounty pair (`bountyPairKey`, `src/shared/board-build-rules.ts`). We also have Calm and peeks |
| Stained Echoes (itch) | itch, published 2026-12-18 | Sequence recall (Simon), not pairs ([itch](https://joshmakegame.itch.io/stained-echoes)) | Not counted |
| Learn German: Flashcard Memory Match (5500820) | Steam, coming 2027-01-01 | Vocabulary pairs with six modes and a 100-level campaign; local and online play ([store](https://store.steampowered.com/app/5500820)) | Education, like Fuji Flip. Context |

**Checked and not counted** (memory or matching in the name or in a search hit, but not a pairs game): Card Master
(poker deckbuilder, 12-16), Out of Memory (12-14), MEMORY DEALER (idle), Match 2 3D (hidden objects, 2027-03-09),
Socks Pair Up (sorting, 12-18), If You Flip a Bear (Hangul puzzle), Memory Moth (tower defense), Memory Adventures in
the Jungle (2027, no recent news). The "Memory Games &lt;theme&gt;" shovelware series added about 40 apps from
2026-11-15 to 11-28.

## 3. Gaps vs us

Statuses were checked against the repo at `7834270f` (rules 127). Each row names the file checked. A gap the earlier docs
already closed is not repeated.

| Gap | Seen in | Status | Checked in |
|---|---|---|---|
| A launch plan that survives the Feb Next Fest cancellation | Valve, 2026-11-30 | **missing** (the plan still names February and a release around 15 April) | `docs/steam/steam-launch-plan.md` lines 84, 96, 105; `docs/product/STEAM_RELEASE_PLAN_2026-11-27.md` O2 |
| A daily with fixed modifiers (a kit, a Depth, mutators) | Slay the Spire 2 Daily Climb (third-party source) | **partial**: the daily is a plain Classic seed with no kit, Depth or mutators | `src/shared/daily-seed.ts` header; `ENDGAME_HOOKS_2026-12-17.md` §2 |
| A weekly trial with a board | Several leaders (12-17 audit) | **missing** | `src/shared/social-play-scope.ts` line 45 ("daily/weekly comparison is local/share-string only") |
| Past dailies as a calendar, and a "provisional" place with the time left | Memory Game - Match Pairs, iOS 12-16 | **partial**: 60 days are stored and shown as one Profile line; no calendar; the board's place has no provisional label | `src/shared/daily-seed.ts` (`DAILY_HISTORY_LIMIT`), `src/renderer/components/ProfileScreen.tsx`, `src/renderer/components/DailyBoard.tsx` |
| A harder mode past the top rung, gated on mastery across starts | Slay the Spire 2 Dread (after A10 with every character) | **missing**: the ladder stops at Depth 20; kit marks record mastery per start, but nothing opens with them | `src/shared/depth-rules.ts` (`MAX_DEPTH`), `ENDGAME_HOOKS_2026-12-17.md` §4 |
| Steam "Playable at Your Own Pace" tick | Slay the Spire 2 declares it | **partial**: half (a), wait on a miss, is built; half (b), an untimed study under Calm, is the owner's call | `docs/steam/steam-store-page.md` row 1 |
| Steam Workshop / mods | Slay the Spire 2 v0.115.0 (secondary reports); Cats and Hats demo (12-15) | **missing**; weak evidence for this genre | `grep -i "steam workshop\|modding"` over `docs` and `src/shared`: no hits |
| A short-run mode | Slay the Spire 2 Blitz | **missing, closed by the owner** (only Classic and Pass and Play ship) | `CLAUDE.md`, "Game design decisions" |
| Fast animations | Card of Darkness iOS 12-14 | **have** | `RESOLVE_DELAY_MULTIPLIER_MIN = 0.5`, `src/shared/contracts.ts` |
| A called pair that pays extra | Pairs Aboard (itch) | **have** | `bountyPairKey`, `src/shared/board-build-rules.ts`; `shifting_spotlight` in `mechanics-encyclopedia.ts` |
| An explained score | Memory Matches 2 iOS 12-15 | **have** | `src/shared/score-terms-rules.ts` |
| A no-timer mode | Pairs Aboard, Find the Twins (itch) | **have** | Calm pacing (`src/shared/classic-run-setup.ts`) |
| Daily and custom runs off the achievements | Slay the Spire 2 (third-party source) | not a gap: a policy choice. Ours lets the daily earn its own achievements | `src/shared/achievements.ts` |

### The missing ones, ranked by player value

1. **A daily with fixed modifiers** (partial now; ranked first because it is the cheapest of the five). It reuses what
   exists: the daily key, kits, Depth and the mutators to study. It gives the daily a reason to talk about each day
   ("today: the Lantern kit, Depth 3, Restless"). The evidence is the leader in the genre, though from a third-party source.
   It would change today's board, so it needs a share-key shape and a new Steam board name (the board names carry the rules
   version). An owner's call.
2. **A weekly trial.** The largest gap left in the 12-17 audit. It is the same machinery as 1, on a seeded week. Building 1
   first makes 2 mostly a calendar.
3. **A harder mode past Depth 20, opened by kit marks across every start** (Dread's shape). It gives the most dedicated
   players a goal after the ladder ends. It changes the difficulty ceiling, which is the owner's call (`ENDGAME_HOOKS` §4).
4. **Past dailies as a calendar, and a provisional label on today's place.** The data is already saved, so this is
   presentation only, with no rules bump. It is cheap but adds less than 1-3. A mobile peer shipped it on 2026-12-16, a game with only 55 ratings.
5. **Steam Workshop.** Large, and the only evidence comes from outside the memory niche. No action.

The launch-plan gap is not ranked with these because it is not a player feature. It is the most urgent item; see below.

## 4. Time-sensitive

- **Next Fest: the plan names a cancelled event.** `steam-launch-plan.md` and `STEAM_RELEASE_PLAN_2026-11-27.md` plan a demo
  for 22 Feb-1 Mar 2027, registration by 10 Jan 2027, and a release around 15 April 2027. That Fest is cancelled. The
  June Fest needs a **release after 21 June 2027**, so April and June now exclude each other. The owner chooses one:
  - (a) Keep April and launch without Next Fest. The demo still helps, as a standalone demo.
  - (b) Move the release past 21 June, and register for June by **25 April 2027**, with the demo and store page in review by **10 May**.
  A game gets one Next Fest only, so whichever Fest the demo enters is its only one.
- **Valve's review backlog** is the reason for the cancellation. Steam Direct sign-ups and build reviews are slower than
  usual (GGRecon, above). Leave more slack than the plan's current lead times for store-page and build review.
- **Sale eligibility:** a game must be released 30 days before a sale starts to discount in it. Releasing by 25 May 2027
  puts the game in the Summer Sale (24 Jun-8 Jul). An April release misses the Spring Sale (18-25 Mar).
- **Couch Co-Op Fest, 8-15 Feb 2027.** Pass and Play might fit "playable locally on one device". Unverified: whether
  competitive hot seat or an unreleased game with a demo qualifies, and the registration deadline. The Steamworks page
  errored on 2026-12-18; check it again before mid-January.
- **WHERE MEMORY FAILS** still says Q4 2026 with 13 days left. If it launches before the year ends, look at it in the next pass.

## 5. Could not verify

- Slay the Spire 2's Daily Climb rules (modifier count, unlock, whether it earns achievements). The only source was a
  third-party guide.
- What v0.115.0 changed in how Dread unlocks; Mega Crit's notes were not read.
- The definition of Steam's "Playable at Your Own Pace" category, and when it was added. Slay the Spire 2's `appdetails`
  shows the token untranslated; `docs/steam/steam-store-page.md` already uses Valve's wording from the 12-16 pass.
- Couch Co-Op Fest eligibility and deadline.
- Google Play: no listing was opened.
- Review counts for the 12-15 entrants beyond the "No user reviews" tooltip.
