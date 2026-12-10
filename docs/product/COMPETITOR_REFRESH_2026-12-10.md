# Competitor refresh, 2026-12-10

A second pass over the field two days after [`COMPETITOR_GAPS_2026-12-08.md`](COMPETITOR_GAPS_2026-12-08.md). That doc mostly
holds. What changed is below: two mobile/itch competitors and one announced Steam game it did not cover, complaints from
older reviews it never read, and a correction to "none of the field has a daily". All facts were fetched 2026-12-10.

## 1. Changes to known competitors

- **Replicat:** still 222 reviews at 99%; no news after 2026-06-26. The doc missed Major Update #1 (2026-03-09: 4 cards, two of them
  cameo cards from other indie games, 5 curios) and a Deckbuilders Fest bundle. It is a $4.99 premium iOS app with no IAP, rated 5.0
  from 22 ratings ([iOS](https://apps.apple.com/us/app/replicat/id6757693216)), and is on Google Play (price unverified).
  - Recent reviews:
    - one says runs run long once the deck is solved ([review](https://steamcommunity.com/id/Stratos_Mactra/recommended/3509430/));
    - one says a boss can hard-counter a build "by RNG" ([review](https://steamcommunity.com/id/heikkito/recommended/3509430/));
    - iOS reviewers ask for custom decks.
- **Memoria Arcana:** two missed complaints, "lacks content and achievements"
  ([review](https://steamcommunity.com/id/ne_ubivashka/recommended/4134700/)) and "a bit too easy"
  ([review](https://steamcommunity.com/profiles/76561198281153649/recommended/4134700/)).
- **Pairs & Perils:** abandoned since 2025-06. Two missed negatives:
  - It is called ableist: a memory-impaired player could not progress on the easiest setting
    ([review](https://steamcommunity.com/id/vampire_panda/recommended/3179860/)).
  - Its Hard removes the memorise window and so "trades skill with complete luck"
    ([review](https://steamcommunity.com/profiles/76561198299447083/recommended/3179860/)).
- **FLIP:** patched after launch for colour-separation clarity and for "X cards" that made Endless boards unwinnable. It declares
  Steam's "Playable without Timed Input" and "Color Alternatives" ([store](https://store.steampowered.com/app/4871370/)).
- **Phantacall Realm:** released 2026-08-04 with a demo, achievements and 6 languages, and still shows no reviews four months later
  ([store](https://store.steampowered.com/app/4290250)).
- **No change:** Neuroflip, Lost Mastery and the unreleased titles. WHERE MEMORY FAILS still says Q4 2026, and Matcharya declares no
  timed input, adjustable difficulty and full controller support.

## 2. Competitors the 2026-12-08 doc did not cover

| Game | What it is | Notes |
|---|---|---|
| **Bardcard** (iOS, $3.99) | Pelmanism dungeon crawl. Gear, XP and attributes carry over between runs | 4.7 from 56 ratings. A VoiceOver user calls it "completely accessible" ([App Store](https://apps.apple.com/us/app/bardcard/id1382517817)) |
| **Fliptrail** (Steam, coming soon, demo) | Memory deckbuilder: 100+ cards, relics, rule-changing bosses, a blueprint deck or your own 8 cards, **daily challenges**, endless mode | Simplified Chinese only ([store](https://store.steampowered.com/app/5375150)) |
| **Rogue Memory** (iOS, free + $1.99) | Procedural memory roguelike with traps and power-ups | ([App Store](https://apps.apple.com/us/app/rogue-memory/id6746212308)) |
| **Recollectus** (itch, free) | Enemies shuffle curses into your deck; draft and remove cards; 25 rounds then endless | Players complain that buffs and damage are unclear ([itch](https://slightlymadman.itch.io/recollectus)) |
| **MATCH** (Steam, $5.99) | Arcade score attack with friends' leaderboards | No reviews shown ([store](https://store.steampowered.com/app/3083620)) |

## 3. What it means for us

| Gap or risk | Class | Action |
|---|---|---|
| A Steam demo (four competitors have one; a Replicat buyer cites it) | Planned | `docs/STEAM_DEMO_CYCLE.md` |
| Declaring Steam's accessibility categories (no timed input, colour alternatives, adjustable difficulty) | Owner (Steamworks) | We qualify for each; tick them when the store page is set up |
| Cognitive accessibility: P&P's "ableist" review, weak-memory players struggling in Replicat | Store copy | Say on the store page that Calm and the seen-mark assist exist. A real VoiceOver/NVDA run needs a person |
| Difficulty that removes study time (P&P) | Guideline | Depth 1's short study (x0.75) is milder; don't stack further study cuts up the Depths |
| Bosses that hard-counter a build (Replicat) | Code (measure) | Measured by the soak: loss share per act boss by relic set (2026-12-10 agent) |
| Unwinnable boards and colour clarity (FLIP's patches) | Code (check) | The soak's "a way left to finish" invariant covers the first; check the second under every colour-vision palette (2026-12-10 agent) |
| Run length once a build is solved (Replicat) | People | Ask in the ST-8 playtests whether late floors still pose new decisions |
| A daily challenge | Owner | **Correction:** Fliptrail (unreleased) has one, so "none of the field has a daily" no longer holds and our seed lead is contested |
| Starting decks, mobile, persistent progression | Owner | Unchanged from the 2026-12-08 doc; Bardcard adds evidence that premium memory roguelites sell on iOS |
| Content depth and achievements (Memoria's complaint) | Lead | We have 31 achievements, 27 relics and 20 Depths |
| Launch visibility (Phantacall: 0 reviews after launch) | People | Replicat used fests, a bundle and crossovers |

Unverified: Replicat's Android price, whether Replicat's XP gives power or only paces unlocks, and Fliptrail's release date.
