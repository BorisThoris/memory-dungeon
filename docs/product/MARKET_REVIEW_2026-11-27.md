# Market review: competitors, player gripes and shop lessons (2026-11-27)

Written for the Steam launch (`STEAM_RELEASE_PLAN_2026-11-27.md`) and the store and traits redesign
(`STORE_TRAITS_REDESIGN_2026-11-27.md`). It extends the earlier market docs (`MARKET_SURVEY.md` on difficulty
ladders and dailies, `MARKET_SIMILAR_GAMES_RESEARCH.md` on mobile memory games, `MARKET_FLOW_REVIEW*.md` on
player flows) with what they did not cover: **who else sells a memory roguelike on Steam today, and what
players of comparable games complain about.**

**Method and limits.** Store pages and the Steam appdetails API for every app listed (IDs confirmed). Negative
reviews scraped from the Steam Community review pages (the `appreviews` JSON endpoint redirected from this PC),
page 1 of nine sort windows per game, so 26-54 English negative reviews per large title, biased toward highly
voted ones: **509 reviews, 488 coded** by the local qwen3.8 27B model and cross-checked against keyword
matches. Reddit was unreachable. Counts below are shares of each game's *negative sample*; negative reviews are
only 2-13% of all reviews for the leaders. Raw data, scripts and the coded set:
`D:\agent-work\memory-dungeon\2026-11-27-market\`. Every claim carries a URL or is marked unverified.

## 1. Direct competitors: memory-matching roguelikes on Steam

| Game | App ID | Released | Price | Reviews (2026-11-27) | Hook |
|---|---|---|---|---|---|
| **Replicat** | 3509430 | 2025-11-18 | $9.99 | 222, 99% | A Balatro-like memory deckbuilder: 16 moves, pairs scored left to right, 80+ "curios" bought in a shop that bend the matching rules |
| **Pairs & Perils** | 3179860 | 2025-01-20 | $9.99 | 138, 75% | A memory dungeon crawler: matched pairs attack, a Merchant after every battle sells relics and consumables. The closest analogue to Memory Dungeon's fiction |
| Memoria Arcana | 4134700 | 2026-05-01 | $4.99 | 28, 100% | Pairs become poker hands; active Arcana and passive Zodiac multipliers bought with Karma |
| Neuroflip | 5372430 | 2026-11-04 | $5.99 | 12, 100% | A fairness rule: a miss on a card never seen is free, forgetting a seen pair costs a life; combos to x5, merchants, three court bosses |
| Lost Mastery | 3021720 | 2024-08-27 | $7.99 | 13, 84% | Timed memorising, relics, three paths |

Announced, no data yet: Matcharya (4856640, an in-combat store), Pair Slayer (3930140), Perilous Pairs (1818390),
WHERE MEMORY FAILS (5259080, Q4 2026). Sources: `store.steampowered.com/app/<id>`.

**Read:** five released and four announced since 2024, all $4.99-$9.99, none above a few hundred reviews. The
niche is real and getting crowded; a PocketGamer piece describes the genre as growing and possibly
overcrowded (search snippet only, unverified). **Replicat is the bar**: same price as the October plan's $9.99, 99% positive, and built around a
shop of rule-bending items.

## 2. Adjacent leaders (for shop, relic and run design)

| Game | App ID | Price | English reviews |
|---|---|---|---|
| Balatro | 2379780 | $14.99 | 106,105, 98% |
| Slay the Spire | 646570 | $24.99 | 77,654, 97% |
| Slay the Spire 2 | 2868840 (2026-03-05) | $24.99 | 82,834, 92% |
| Inscryption | 1092790 | | 77,347, 96% |
| BALL x PIT | 2062430 (2025-10-15) | $14.99 | 16,144, 95% |
| Monster Train / 2 | 1102190 / 2742830 | | 12,283, 96% / 5,172, 95% |
| Peglin | 1296610 | | 10,396, 88% |
| Dicey Dungeons | 861540 | | 6,328, 89% |
| Luck be a Landlord | 1404850 | | 5,360, 94% |
| Backpack Hero | 1970580 | | 4,132, 87% |
| Cobalt Core | 2179850 | | 3,483, 96% |

## 3. What players complain about (ranked)

| ID | Gripe | Evidence (share of the negative sample, example URL) | What it means for Memory Dungeon |
|---|---|---|---|
| **G1** | **Luck decides the run: bad offers, relics, early shops** | Slay the Spire 34/48 ([a must-have relic for the final boss](https://steamcommunity.com/id/bigcgamer/recommended/646570/)), Balatro 22/44 ([no good jokers in the shop, run over](https://steamcommunity.com/profiles/76561198066356635/recommended/2379780/)), Dicey Dungeons 21/40, Peglin 17/43 ([no reroll on orb choices](https://steamcommunity.com/id/onehattorulethemall/recommended/1296610/)), Luck be a Landlord 12/30 | Three relics on a seeded shelf with no reroll is exactly this shape. Rerolls, a relevant pick on every shelf, no boss-mandatory relic. |
| **G2** | **Samey runs, choices that change nothing** | BALL x PIT 29/47, Cobalt Core 21/32 (small pool), Inscryption 21/43, Pairs & Perils 8/15: "In this game, no two runs feel different." ([review](https://steamcommunity.com/id/xpordoubler/recommended/3179860/)) | A pool of twelve relics, eight of them score multipliers, is G2 waiting to happen. |
| **G3** | **Difficulty walls that need specific relics** | Monster Train ([top difficulties need good artifacts](https://steamcommunity.com/id/SixHealthOfFury/recommended/1102190/)); Slay the Spire 2 28/34 (skewed by a patch review-bomb) | The 20 Depth rungs must be beatable by more than one build. |
| **G4** | **Stat-stick items and bloat** | BALL x PIT 17/47 ([upgrades are plain stat boosts](https://steamcommunity.com/id/obviouslyjesus/recommended/2062430/)); Luck be a Landlord ([bloat dilutes combos](https://steamcommunity.com/id/FireringDeath/recommended/1404850/), [two viable builds](https://steamcommunity.com/id/wallister/recommended/1404850/)); Balatro 6/44 (useless jokers); Monster Train 2 ([net-negative starters](https://steamcommunity.com/profiles/76561197975102110/recommended/2742830/)) | "+3% score per Ember match" is a stat stick. |
| G5 | Meta-progression grind | BALL x PIT 22/47, Dicey Dungeons 10, Backpack Hero 9 | Keep power out of the meta layer; unlock variety, not strength. |
| G6 | The shop named directly (rare) | At most 4 per game. Balatro: boss blinds force costly rerolls for a counter ([review](https://steamcommunity.com/profiles/76561199098611475/recommended/2379780/)) | A weak shop shows up as G1 and G2, not as "the shop". |
| G7 | Developer and patch backlash | Backpack Hero 20/42 (abandoned, nerfs), Slay the Spire 2 20/34 | Post-launch: patch notes that explain, no surprise nerfs, a visible roadmap. |
| **G8** | **Memory-specific** | Pairs & Perils 7/15: [a redraw loop means you only remember a few cards](https://steamcommunity.com/profiles/76561197970541793/recommended/3179860/), the same about its peek in [GameSpew's review](https://www.gamespew.com/2025/01/pairs-and-perils/); [hard mode swaps skill for luck](https://steamcommunity.com/profiles/76561198299447083/recommended/3179860/); a short-term-memory accessibility ask. Replicat: [a request to mark revealed cards](https://steamcommunity.com/profiles/76561198003881281/recommended/3509430/), [stage 12 felt like pure luck](https://steamcommunity.com/profiles/76561197984384983/recommended/3509430/) | Two failure modes: **bypass** (peeks and reveals that make memory unnecessary) and **luck at depth** (pure recall on huge boards feels random). Pairs & Perils' negatives mostly come at 0.4-3 hours played: the first session decides. |

Steam Deck and controllers: 1 mention in 509 reviews; not a gripe theme, but a Deck badge is still a store
differentiator (below).

## 4. Shop and relic lessons

**The finding that matters most.** The 99% memory roguelike (Replicat) is built *around* its shop: a positive
reviewer says winning comes more from buying curios than from memorising
([review](https://steamcommunity.com/profiles/76561198172087829/recommended/3509430/)), another praises upgrades
that change how each board has to be played
([review](https://steamcommunity.com/id/xxadonisxx/recommended/3509430/)). The 75% one (Pairs & Perils) has a shop
after every battle whose items change nothing. **A store is not weak because it exists or because of where it
sits; it is weak when what it sells does not change how the board is played.** That supports keeping the stop
where the owner put it and changing what is on it.

Confirmed mechanics of the leaders:

- **Balatro** ([wiki: Shop](https://balatrowiki.org/w/Shop)): 2 card slots, 2 packs, 1 voucher; rerolls $5 then +$1,
  reset each shop; the voucher restocks only after the boss; selling returns half. Interest $1 per $5 held, capped
  at $5 base ([source](https://saschb2b.github.io/game-mechanics/games/balatro/shop-economy)).
- **Slay the Spire Merchant** ([wiki](https://slaythespire.wiki.gg/wiki/Merchant)): 5 class cards (one 50% off),
  2 colourless, 3 relics (one always a shop relic), 3 potions; **card removal** 75 gold, +25 each time; prices by
  rarity.
- **Slay the Spire 2, Major Update #1** (search snippet, unverified): shop relics 25 cheaper, and **gold-generating
  relics no longer appear in the shop**.

**Do**

- D1. Every relic or trait changes which pair you flip, or when (rule-benders: keep a tile face-up, wild matches,
  marks, lit neighbours). Not "+x% score".
- D2. **Sell thinning**: removing pairs or traits from coming floors at an escalating price. In a memory game a
  smaller, cleaner board directly lowers what must be held in memory, so it is the most meaningful buy this genre
  has (Slay the Spire's card removal, translated).
- D3. Make saving a visible choice: interest with a cap, shown at each stop.
- D4. Rerolls whose cost climbs within a stop and resets at the next; a skip or banish for drafts (answers G1).
- D5. Something relevant on the first shelf; pity for build-critical pieces; no relic mandatory for one boss (G3).
- D6. **Show what is coming before the stop** (the next floor's mutator or boss), so a buy is preparation, not a
  guess. (That Balatro shows the boss blind ahead is general knowledge, not sourced here.)
- D7. Size the pool to the run: too small and every run sees every item (a Replicat reviewer,
  [review](https://steamcommunity.com/profiles/76561198025195084/recommended/3509430/)); too large dilutes combos
  (Luck be a Landlord).
- D8. Keep the stop fast: one screen, few offers.

**Don't**

- Sell gold-generating items or let the build multiply gold (snowball; Slay the Spire 2 pulled gold relics from its
  shop). Memory Dungeon does exactly this today (rules 101, `buildPaidGold`; soak: up to 238 gold a floor against
  prices of 3-30).
- Gate power behind meta grind (G5).
- Write long keyword text (Monster Train 2 complaints).
- Fill the pool with stat-only items (G4).

## 5. Memory-genre risks for this game in particular

- **Bypass (G8).** The stop always sells a peek, the Echo trait grants peeks, and the dock has Peek, Pin, Undo,
  Shuffle and more. Audit how much of a floor a well-stocked player can clear without remembering anything; cap
  information tools per floor if the answer is "a lot".
- **Luck at depth (G8).** Late boards run to thousands of pairs (`sim:endless --deep-floors`). Neuroflip's answer
  is to make a miss on an unseen card free. That collides with the owner's "runs are punishing" decision, so it is
  an option for the owner, not a recommendation: a cheaper alternative is a visible "seen" mark on cards already
  flipped (also the Replicat request above, and an accessibility win).
- **The first session.** Pairs & Perils loses players in the first 0.4-3 hours. The October plan's first-session
  target (a cascade in 90 seconds, run two started unprompted) is the right gate; it is still open.
- **System load.** By floor 7 the board shows about a dozen readouts and 12 tools (capture 2026-11-27). The
  leaders introduce one idea at a time.

## 6. Positioning: the gap Memory Dungeon can own

- Taken: Balatro-style scoring (Replicat), combat (Pairs & Perils), poker hands (Memoria Arcana), fair memory with
  court bosses (Neuroflip).
- **Open, and Memory Dungeon already has it:** a board that sets off **chain reactions** (the cascade and the pop)
  driven by a **combo** that feels good; none of the competitors' store pages describes one. Relics that act on
  **information** (what you know, what stays lit, what you can see) and on the chain, rather than on score.
- **Open, cheap to claim:** Steam Deck Verified and controller-first play (Replicat's and Pairs & Perils' pages
  show no Deck rating), seven languages (after native review), strong accessibility.
- **Presentation:** a painted, living dungeon with weather, music that climbs with the combo and bosses is a step
  above the competitors' flat card tables. The trailer should lead with a cascade at Fever, not with the menu.
- Price: $9.99 sits with Replicat and Pairs & Perils; below that the niche is $4.99-$7.99 hobby releases.
