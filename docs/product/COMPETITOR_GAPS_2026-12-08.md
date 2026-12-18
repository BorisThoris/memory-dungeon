# Competitor gaps: a feature-level deep dive (2026-12-08)

**Latest pass:** [`COMPETITOR_REFRESH_2026-12-18.md`](COMPETITOR_REFRESH_2026-12-18.md) (the February 2027 Next Fest cancelled, the leaders' new modes). Before it: [`COMPETITOR_REFRESH_2026-12-15.md`](COMPETITOR_REFRESH_2026-12-15.md) (new entrants, Steam categories, gaps since 12-10).

Follows [`MARKET_REVIEW_2026-11-27.md`](MARKET_REVIEW_2026-11-27.md), which covered who sells a memory roguelike on
Steam and what players of comparable games complain about. This pass goes one level down: **feature by feature, what
each competitor ships, and where Memory Dungeon has a gap, a lead, or a decision to make.**

**Method and limits.**
- Sources, all fetched 2026-12-08: Steam `appdetails` (price, languages, categories, achievements, demo), the store
  page, the Deck compatibility endpoint, `ISteamNews` (patch notes) and the community review pages.
- The `appreviews` JSON endpoint redirected again, so review text comes from the community pages and is paraphrased.
- Trailers were not watched.
- "Not advertised" means absent from the store copy and patch notes. That is not proof of absence.
- Our side was checked against `src` at rules 116.
- Raw notes (every cell and URL): `D:\agent-work\memory-dungeon\2026-12-08-competitors\competitors-2026-12-08.md`.
- A feature counts for evidence when it is in a game with reviews (Replicat, Pairs & Perils, Memoria Arcana,
  Neuroflip, Lost Mastery). Games with no reviews are listed but carry no weight.

## 1. The field today

| Game | Price | Reviews | Deck | Lang | Ach. | Since 27 Nov |
|---|---|---|---|---|---|---|
| Replicat (3509430) | $9.99 (on sale $7.49) | 222, 99% | Playable | 15 | 33 | Also on iOS/Android since 2026-06-26 |
| Pairs & Perils (3179860) | $9.99 (on sale $4.49) | 138, 75% | **Verified** | 14 | 49 | No update since 2025-06; dev moved on |
| Memoria Arcana (4134700) | $4.99 | 28, 100% | Playable | 7 | 0 | |
| Neuroflip (5372430) | $5.99 | 13, 100% | Unknown | 19 | 0 | **Steam leaderboards** (world + friends, 11-06), selling and controller polish (11-20) |
| Lost Mastery (3021720) | $7.99 | 13, 84% | Playable | 6 | 0 | Quiet since 2025-01 |

**New since the last review** (no reviews yet, so no weight):
- FLIP (4871370): 50 timed levels, 10 rule-changing bosses, a "Cosy Mode", a shape colourblind option. Not a roguelike.
- Phantacall Realm (4290250): every flip costs a resource; extraction-style loot loss.
- Runemoria (4419160): online cross-platform memory PvP, Q1 2027 (status unverified).
- Matchstone (2979150): memory deckbuilder with stone classes, TBA.
- Recollecto (itch.io, free): a jam game whose sequel is in development.

Announced and still unreleased: Matcharya (in-combat store; enemies move, lock and trap cards), Pair Slayer (heroes
plus permanent upgrades), Perilous Pairs, WHERE MEMORY FAILS.

## 2. The feature matrix

Rows are features that at least one reviewed competitor ships. "MD" is Memory Dungeon. Evidence for MD is a source
path; for the others it is in the raw notes.

| Feature | Replicat | P&P | Memoria | Neuroflip | Lost M. | MD |
|---|---|---|---|---|---|---|
| Relics/passives from a shop | 80+ curios | yes | Zodiac/Arcana | 12 passives, 9 skills | yes | **30 on the shelf** at rules 127 (`relic-pool-rules.ts`) |
| Shop reroll | yes | yes | ? | yes | ? | yes (`run-store-rules.ts`) |
| Remove cards / sell | Burn | rest-site remove | ? | sell | ? | sell relics; no deck to thin (bomb/sweep in a floor) |
| Rule-changing bosses | yes | yes | curses | 3 bosses, 4 elites + tarot set | ? | 3 act bosses + Colossus, 13 mutators |
| Info tools | stamps, reveals | tags | Arcana | Spread, Crystal Ball, undo-error | | peek, pin, undo, shuffle, Long Look |
| Several starts (decks/heroes) | 11 decks | heroes (more added in v1.1 and v1.2) | | 2 decks | 3 champions | five starting kits since 2026-12-11 (`starting-kit-rules.ts`), variety not power |
| Difficulty ladder | per deck (~4) | 4 | ? | 5 | 2 | **20 Depths** (`depth-rules.ts`) |
| Endless | yes | | ? | | Infinite | yes |
| Leaderboards | | | | **Steam world + friends** | | one global best (Cloudflare worker); Steam world + friends boards built (SR-B5, landed 2026-12-08), waiting on a real Steam build |
| Daily / seeded | internal only | | | | Mega Memory: a daily with an in-game board since 2026-12-10; Fliptrail advertises one | **shared `md1` seed keys** (`run-share-key.ts`); **today's descent** since 2026-12-11, its board (top five, your place, friends) shown in game since 2026-12-13 |
| Run history | planned, not seen shipped | | | records | | **last 20 runs** (`run-history-log.ts`) |
| Collection / ban list | collection, **ban 10 items** | unlock conditions | handbook | collection | | Collection + Codex with unlock conditions; **ban list built 2026-12-10**: up to a third of the shelf's pool, ten at most (10 of 30 at rules 127) (`relic-ban-rules.ts`) |
| Achievements | 33 | 49 | 0 | 0 | 0 | 39 (31 until 2026-12-12) |
| Languages | 15 | 14 | 7 | 19 | 6 | 7, six machine-drafted (SR-E3) |
| Deck | Playable | **Verified** | Playable | Unknown | Playable | not run on a Deck (SR-C4) |
| Mobile | iOS + Android | | | | | web build; Google Play plan only (`docs/GOOGLE_PLAY.md`) |
| Colourblind | Steam tag | | | | | built in, shapes on traits (`color-vision.ts`) |
| Text size / reduced motion | Replicat, P&P and Mega Memory declare Steam's Camera Comfort (sweep 2026-12-13) | | | | | **both** (`contracts.ts` settings) |
| No timed input | yes | yes | | **no** (every stage on a clock) | short memorise | no run clock; memorise window counts down |
| Mark seen cards | **asked for** in its top negative review | player tags | | seals (by a boss) | | Pin: player-placed marks, 3 at a time (`src/mechanics/pin/mechanic.ts`); automatic seen marks as an opt-in assist since 2026-12-08 |
| Scoring breakdown | added 2026-01 | | added later | | | score terms + floater (`score-terms-rules.ts`) |
| Share image | not checked | not checked | not checked | not checked | not checked | share text + seed; share image (1200x630 run card) since 2026-12-08 |

**Sweep 2026-12-13** (`/mnt/d/agent-work/memory-dungeon/2026-12-13-competitors/REFRESH.md`): new since 12-08 are Cats and Hats (Steam 4777960, a cozy roguelike memory deckbuilder, demo out since 2026-10-04, 94% of 19), Pair Slayer's demo (2026-10-16), Memory Palace's demo, Mega Memory (4277730, classic pairs with a daily board) and Memo Dungeon on itch (sequence recall; its name is close to ours). Replicat's Google Play port has 100+ downloads.

## 3. The gaps, classified

Each gap is in one of four classes:
- **Planned:** the work is already in the backlog. The ID shown is the existing task.
- **Build now:** safe to build: opt-in, or no rules bump.
- **Owner's call:** changes a standing design decision, so it is written up as an option.
- **Lead:** we have it and the field does not, so don't lose it.

### Planned (re-ranked by what the field shows)

| Gap | Why it moved up | Task |
|---|---|---|
| Steam leaderboards (**landed 2026-12-08**, SR-B5) | Neuroflip's reviewers praise its global ranking ([review](https://steamcommunity.com/profiles/76561199083519163/recommended/5372430/)); it shipped world and friends boards two days after launch ([news](https://store.steampowered.com/news/app/5372430)). Ours is one Cloudflare best | **SR-B5**, first among the Steam items |
| A real Deck run, aiming at Verified | Only P&P is Verified; it is the cheapest store badge in the niche | SR-C4 |
| Language review | Replicat 15 and Neuroflip 19 languages; our 7 are machine drafts until reviewed, and the store may list only reviewed ones | SR-E3 |
| Relic pool size | 30 shelvable at rules 127 (29 at rules 126, 28 from rules 123 with the Pendulum, 27 before) against Replicat's 80+ (21 until rules 117, 22 at 117, 24 at 118, 25 at 119). The P&P "runs feel the same" gripe is the risk. ST-4 held 11 back as diluting. **Re-measured 2026-12-08 at rules 116** (`yarn soak --relic-value --include-held`): none earns a place by floors; Cornerstone, Stasis Seal, Heavy Mallet and Clean Sweep pay in gold, so their test was a store ablation (`yarn soak --ablate-store --ready=<id>`, 2026-12-08, 200 paired seeds on two bases): each keeps the store's gain, but the soak's buyer takes each in only 1-1.7% of first purchases, under the 1/(2N) bar, so none was readied (details in `STORE_TRAITS_REDESIGN_2026-11-27.md`). Grow the pool with new rule-bending relics, not by readying these. **Rules 117, 2026-12-08:** two new rule-bending relics built as blocks (`relic-pool-wayfinding.ts`). The Compass Needle (knowledge: a turn's first card lights its partner when the two share a row or column) passed ST-4: gifted, +0.95 to +5.97 floors, median payback 1 floor; readied, it keeps the store's gain and takes 7-9% of first purchases. It is on the shelf. The Scout's Cord (mistakes: the misses before a floor's first match are free, two a floor) is built and held back: its floors are not separable from 0 for the average player, and it pays back in a median 5-9 floors (R9 needs 2). **Rules 118, 2026-12-09:** the Needle no longer lights on a Zone's replayed turns, and re-measured it still passes. Three more rule-bending relics were built as blocks. Mason's Square (a match lights the face-down cards at the other corners of its rectangle) and the Lodestone (once a floor, after a miss, the next turn's first card lights its partner) passed ST-4 and are on the shelf; the Lodestone passes R7 pooled but not for the careful player alone. The Plumb Line (lined misses are free, two a floor) gains the most floors but pays back in a median 3-4 floors, so it is held back (`STORE_TRAITS_REDESIGN_2026-11-27.md`, "Rules 118"). **Rules 119, 2026-12-09:** a new family, kindling (`relic-pool-kindling.ts`), whose relics bend the combo and the pop instead of lighting cards. The Bellows (from Warm the combo's heat perks count one stage hotter) passed ST-4 and is on the shelf: +1.41 / +1.01 floors pooled, median payback 1 floor, 5-7% of first purchases, the store's gain inside the shelf's interval though a little lower; like the Lodestone it passes R7 pooled but not for the careful player on one base. The Fuse Cord (the floor's first match pops a rung higher) and the Powder Keg (a wider pop at Fever, a dearer miss there) are built and held back: neither gains floors and both pay back in a median 4-9 floors; the Keg also loses as a gamble ("Rules 119" in the same doc). **Rules 120, 2026-12-09:** a family built for triggers a run meets every floor, workshop (`relic-pool-workshop.ts`). The Jeweler's Loupe (a floor's first two peeks also light the peeked card's partner) and the Gravedigger's Spade (two matches in a row of one element take the nearest face-down pair of that element off the board, twice a floor) passed ST-4 and are on the shelf: +2.38 / +2.80 and +1.09 / +1.10 floors pooled, median payback 2 and 1 floors, 3-7% and 8-11% of first purchases, the store's gain inside the shelf's interval; the Spade, like the Lodestone and the Bellows, passes R7 pooled but not per player. The Almanac (on a match-rule floor a turn's first card lights what it pairs with) is built and held back: it pays back at once but gains no floors ("Rules 120" in the same doc). **Shelf dilution, 2026-12-09:** the 21-, 24- and 27-relic shelves measured together on rules 120 (`yarn soak --ablate-store --unready=<ids>`, 400 paired seeds on two bases): the 27-relic shelf's store gain against the 21-relic shelf's is +0.22 [-0.36, 0.79] floors for the average player and -0.16 [-1.17, 0.84] for the careful one, so growing the pool did not dilute the store; the rules-120 "one floor below" was 200-seed noise. All six additions are common, so they take offers from the old commons one for one; gold and relics bought per run do not move. Grow on: judge each addition at 400 seeds on two bases against the shelf before it, put build-around relics in uncommon or rare rather than common, and measure a fourth shelf place or an unseen-first draw before going past about 30 ("Shelf dilution at 27 relics" in the same doc). **Rules 121, 2026-12-09:** a family of three uncommons, loom (`relic-pool-loom.ts`), judged at 400 paired seeds on two bases. All three are built and held back, so the shelf stays at 27. The Kinship Knot (once a floor two cards of one element match and their old partners become a pair) gains +2.77 floors gifted, more than Deep Pockets and Mend Thread, but pays back in a median 5 floors (R9). The Surveyor's Chain (a match in line lights the cards between) gains nothing (R7). The Pendulum (every third card turned lights its partner, four times a floor) gains +5.28 floors and keeps the store's gain, but the soak's buyer takes it in about 1% of first purchases, under the 1/(2N) bar. That leaves an owner's call: the pick-share bar or the buyer, against the rule that new relics be uncommon or rare ("Rules 123 (built as 121)" in the same doc). **Rules 123, 2026-12-10 (on a branch, awaiting the owner):** the loom family renumbered from 121 (main took 122) and the Pendulum readied, with a named ST-4 exemption that judges its pick share under the value buyer, since it passes R7, R9 and the store gain; re-measured at 123, its shelf keeps the store gain under the category buyer and deepens it under the value buyer, which takes it in 6-7% of first purchases ("Rules 123: the Pendulum on the shelf"). **Rules 125, 2026-12-12 (on a branch):** the Knot and the Chain redesigned behind their own gate. The Surveyor's Chain now lights, on every match, the nearest face-down card in its rows and columns not turned since the study: +1.89 [1.42, 2.35] floors gifted (400 seeds on two bases, both players), payback 1 floor, and the store keeps its gain with it under both buyers; but the careful player takes it in under 1% of first purchases under either buyer (bar 1.72%), so the Pendulum's pick-share exemption does not hold and it stays held back. The old Chain failed on how few cards it lit, not on lighting known ones (a control without the unturned filter gains as much). The Kinship Knot now puts a spent miss back for two matches in a row of one element, or holds a free miss on a full bank: +1.06 floors, but the careful player waits a median 4 floors for its first saved miss after two retunes, so it stays held back ("Rules 125" in the same doc). **Rules 126, 2026-12-14 (on a branch):** a family of three uncommons that act on lives, harvest (`relic-pool-harvest.ts`): each takes "the nearest pair you have not turned since the study" off the board with no turn, three times a floor, on a trigger every floor meets. The Scythe (every second match) passes every ST-4 bar and is on the shelf, now 29: +2.17 [1.71, 2.66] floors gifted (400 paired seeds on two bases, both informed players; Deep Pockets +1.48, Mend Thread +1.64), payback 1 floor, the store's gain inside the 28-relic shelf's interval for both players, and 4.7% / 5.9% of first purchases under the category buyer, no exemption needed. The Sickle (a match in line) and the Gleaner's Basket (a match of two fresh cards) gain +1.16 and +1.54, under Mend Thread's lives bar after one retune each, so both are held back ("Rules 126" in the same doc). **Rules 127, 2026-12-15 (on a branch):** a family of three uncommons that strike on the chain and its pop, forge (`relic-pool-forge.ts`): each takes the pair lying farthest apart of those not turned since the study off the board with no turn, three a floor. The Flint (a match whose pop takes no other pair) passes every ST-4 bar and is on the shelf, now 30: +2.33 [1.87, 2.78] floors gifted (400 paired seeds on two bases, both informed players; Deep Pockets +1.41, Mend Thread +1.59), payback 1 floor, the store's gain inside the 29-relic shelf's interval for both players, and 4.2% / 4.9% of first purchases under the category buyer. The Anvil (every second link of an unbroken chain, +1.57) and the Quench Tongs (a rung climbed, +1.54 after one retune) fall just under Mend Thread's lives bar and are held back. The ban cap rises to ten (a third of 30). Past 30: a fourth shelf place or an unseen-first draw is owed before the next family ("Rules 127" in the same doc). **Shelf growth, 2026-12-15 (soak switches only, not shipped):** both measured at 400 paired seeds on two bases; neither moves floors (every interval holds zero) or gold spent; unseen-first is recommended over a fourth place, an owner call ("Shelf growth past 30" in the same doc) | ST-4 follow-up |
| Store and capsule art, trailer lead | Replicat's charm (cat and meme audio) is its top praised theme; our lead is the living dungeon and the cascade | SR-B7, trailer |

### Build now (opt-in or presentation; no rules bump)

| Gap | Evidence | Shape |
|---|---|---|
| **Seen marks, as an opt-in assist** | Replicat's top negative review asks to mark revealed cards ([review](https://steamcommunity.com/profiles/76561198003881281/recommended/3509430/)). P&P has player tags and we have Pin; none marks automatically (from store copy, unverified in play) | **Built 2026-12-08** (`seenCards.ts`, `SeenCardMark.tsx`): a Settings assist, off by default, that ticks the back of a card turned, peeked, lit or shown by a relic this floor (the study does not count, or every card would be ticked). The run is labelled Assisted and kept off the global record. Runs stay punishing for anyone who leaves it off |
| **A pool ban list** (Replicat, up to 10) | Replicat lets the player ban up to ten items from its pool; the pool reached 27 shelvable relics and keeps growing, so banning now matters | **Built 2026-12-10** (`relic-ban-rules.ts`, mechanic block `inventory.relic_bans`): the Collection's Relics section bans store relics. The cap is a third of the relics the shelf can offer, ten at most: nine of 27 at rules 120. Each rarity keeps three relics it can draw and one of its own, so a rare stays unbannable. The rules hold the list at every run's start, and the share key carries it before the seed, where an older build refuses the key. A banned run stays on the record. No rules bump: an empty list draws bit for bit as before. Measured in `STORE_TRAITS_REDESIGN_2026-11-27.md`, "The ban list, 2026-12-10" |
| **A daily seed** (owner question 2 below) | Fliptrail advertises daily challenges (COMPETITOR_REFRESH_2026-12-10.md); Neuroflip's board is praised | **Built 2026-12-11** on the owner's ruling, before the N11 data (`daily-seed.ts`, [`DAILY_SEED_2026-12-11.md`](DAILY_SEED_2026-12-11.md)). "Today's descent" on Choose Your Path: the UTC day's seed as a plain Classic share key at today's rules, no kit, bans or Depth. The first start of the day counts and is spent as it starts; later starts replay the board uncounted. Steam: a board per day and rules version, `DAILY_<YYYYMMDD>_R<rules>`, created by the client; outside Steam the profile keeps the history (days played, best, days in a row as an observation). Seen marks keep it off the board. No rules bump. The Steam board is unproven until a real Steam build. **The day's board in the game, 2026-12-13** (the 2026-12-13 sweep: Mega Memory now shows its daily's rank and top 5 in game; Neuroflip's in-game ranking is praised): entry II and a counted day's results screen show the day's world top five, the player's place ("41 of 1,204") apart beneath it, and a Friends tab, read from the day's Steam board (`DailyBoard.tsx`, `getDailyLeaderboard`). Without Steam one quiet line says the board is on Steam; the demo reads nothing |
| **Share image** | Not checked for the competitors. It is cheap word of mouth for a game whose seeds can be shared | **Built 2026-12-08** (`src/renderer/share/`): "Save image" on the results screen draws a 1200x630 run card (floor of 40, score, Depth, relics, realm, best combo, seed key). Electron saves it through a dialog; the browser downloads it and copies it where it can |
| **Your runs over time** (competitor sweep 2026-12-13) | Memo Dungeon (itch) shows memory stats over time; we kept the last 20 runs in the save with no trend view | **Built 2026-12-13** (`run-trends.ts`, Profile's "Over time" ledger tab): floor reached, score, match rate (the share of turns that matched) and best chain across the recorded runs, oldest to newest, as ink sparklines with the latest, average and best, and the last runs beside the ones before (ten against ten, halves on a shorter history). Practice runs are left out by their share key; test-pace and shared-table runs never reach the history. Run records now keep `matchesFound` and `mismatches` (save field policy v17); older rows show no match rate rather than a zero. The copy describes the runs only (SR-E4). No rules bump |

### Owner's call (options, not started)

0. **Do pair-distance hints cost the global record?** The 2026-11-18 decision says they do, but the flag never reached the saved summary, so in practice no run was ever kept off. Hints are on by default: counting them now would take every default run off the record. The seen-mark work fixed the summary and counts only the marks. **Ruled 2026-12-11: hints count for the record.** Only the seen-mark assist takes a run off it; the 2026-11-18 wording is withdrawn.

1. ~~**Starting kits.**~~ **Built 2026-12-11**: the owner overturned thesis C.8 ("starting loadouts NEVER") for variety-only
   kits. The setup sheet offers kits that swap the start rather than add to it, each measured against No kit on paired seeds
   and shipped only within half a floor; see [`STARTING_KITS_2026-12-11.md`](STARTING_KITS_2026-12-11.md). A kit run stays
   on the record, and the share key carries the kit.
2. ~~**A daily seed.**~~ **Built 2026-12-11** on the owner's ruling, without waiting for N11: see "Build now" above and
   [`DAILY_SEED_2026-12-11.md`](DAILY_SEED_2026-12-11.md). The reasoning as it stood: none of the field had a daily. Appendix C.7 lets one return as a **seed**, never as a mode.
   §95 sets three conditions. Phase 3 has shipped, and the competitors suggest a shared board would be discussed
   (Neuroflip's praised ranking). The open condition is a positive improvement delta on replayed seeds (§56.4, N11).
   That is read from real players' run history, so it waits for the ST-8 playtests.
   - With Steam leaderboards (SR-B5), a daily seed board was the feature no competitor had; Mega Memory shipped one on 2026-12-10, so it is now parity, not a lead.
   - It needs a date-keyed seed, its own board, and to stay inside the one mode.
3. **Neuroflip's fairness rule** (a miss on a never-seen card is free).
   - Its players praise it, and it answers G8's "luck at depth".
   - It collides with "runs are punishing" and the miss bank, which are tuned against `gate:warden-reach`.
   - Listed for completeness only. The opt-in seen mark above is the cheaper answer.
4. ~~**A pool ban list** (Replicat, up to 10).~~ **Built 2026-12-10**, see "Build now" above. It needed no rules bump: a
   run without a list draws exactly as before, and only a run that bans something draws differently.
5. **Mobile.** Replicat is on phones now. `docs/GOOGLE_PLAY.md` is the plan; the decision is when.

### Leads to protect

- **Chain reactions and the combo** (cascade, pop, Fever, music that climbs). No competitor's page describes one.
- **Shared seeds and run history.** No competitor advertises a seed a player can pick or share (still true 2026-12-13; a shared daily board is no longer ours alone, see Mega Memory). Replicat planned a run history
  that has not been seen to ship.
- **Accessibility breadth.** Text size, reduced motion, shake slider, colour-blind-safe symbols and trait marks (a statement in Settings, not a palette switch), a screen-reader
  mirror and no run clock. Replicat, P&P and Mega Memory now declare Steam's Camera Comfort, so reduced motion is no longer ours alone. Neuroflip is on a clock at every stage. **Say so on the
  store page** (SR-B7).
- **20 Depths**, against 4-5 rungs elsewhere. The setup sheet already shows how far up the ladder the player has opened (`setup-depth-ladder` in `ChooseYourPathScreen.tsx`), which Replicat added in 1.0.2.
- **Variety-only meta.** Replicat's "too hard for weak memories, no permanent power" gripe cuts both ways. Our
  unlocks add no power (G5 in the last review), and the Depths and Calm pacing give the weaker player a way in.

## 4. What is left, and who it waits for (2026-12-08)

Landed on main the same day: the seen-card marks, the share image, Steam leaderboards (SR-B5), and the held-back
relic re-measure (none earns a place). The pool ban list followed on 2026-12-10. Nothing left on this list can be closed by code alone:

| Gap | Waits for |
|---|---|
| Six machine-drafted languages; competitors list 14-19 | Native reviewers (SR-E3). The store lists only reviewed languages |
| Steam Deck rating | A Proton and real-Deck run (SR-C4) |
| Leaderboards, overlay and save dialog in a real Steam build | The owner's Steam partner setup and a depot upload |
| Relic pool 30 vs 80+ | New rule-bending relics (ST-4 rules); the Compass Needle (rules 117), Mason's Square and the Lodestone (rules 118), the Bellows (rules 119, the first of the kindling family), and the Jeweler's Loupe and the Gravedigger's Spade (rules 120, the workshop family) passed. The four gold relics passed the store ablation but fail the pick-share bar; readying them needs the owner to change that bar or the soak's buyer. Pool size is not the limit yet: 27 relics keep the 21-relic shelf's store gain (2026-12-09); keep new relics out of the crowded common bucket and judge each at 400 paired seeds on two bases. The loom family's three uncommons (rules 123, built as 121): the Pendulum is readied with a pick-share exemption (it passes everything but pick share, which the 2026-12-10 buyer diagnostic traced to the buyer). At rules 125 the redesigned Surveyor's Chain passes R7, R9 and the store gain but not pick share for the careful player under either buyer, and the redesigned Kinship Knot fails R9; both stay held back. An uncommon knowledge relic cannot reach 1/(2N) with the soak's planned buyer; an uncommon lives relic can, and at rules 126 the Scythe (harvest family: every second match takes a pair not turned since the study off the board) passed every bar with no exemption, so the shelf is 29. The Sickle and the Gleaner's Basket are held back (under the lives bar). At rules 127 the Flint (forge family: a match the pop leaves alone takes the widest pair not turned since the study off the board) passed every bar, so the shelf is 30; the Anvil and the Quench Tongs are held back (under the lives bar by 0.02 and 0.05 floors). Before the next family: measure a fourth shelf place or an unseen-first draw (owner call) |
| ~~Starting kits~~ | **Built 2026-12-11** after the owner overturned C.8 for variety-only kits (`STARTING_KITS_2026-12-11.md`) |
| ~~Daily seed~~ | **Built 2026-12-11** (owner's ruling); its board shown in game since 2026-12-13. The Steam board itself (uploads and downloads on a client-created board) waits for a real Steam build, like the other leaderboards |
| Pair hints and the global record | **Closed 2026-12-11:** hints count for the record (option 0 above) |

## 5. Warnings from the field

- **Memory load collapsing** (P&P's six cards re-dealt every three matches, [review](https://steamcommunity.com/profiles/76561198000689314/recommended/3179860/)). Our Restless and Skittish mutators move
  cards, but the board never re-deals a small set. Keep it that way.
- **Thin content found in 30 minutes** (P&P, Memoria). The Codex and the Depths are the answer. Keep unlocks paced past
  the first session.
- **A game asking for a review on exit** is itself a complaint (P&P). Don't.
- **Patch-note asks across the field:** clearer scoring, better tutorial cues, lock icons with conditions, card
  selling, controller polish. We have each of these now. The Deck and the controller still need a real-hardware run.
