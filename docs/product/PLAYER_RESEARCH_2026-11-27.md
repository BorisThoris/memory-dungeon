# What players actually like: the research behind the store and relics (2026-11-27)

The owner, 2026-11-27, on redesigning the store: "I want us to go by research papers on the internet of what
players actually like." This file collects that evidence: peer-reviewed studies first, then industry data and
the designers' own accounts, each marked for how far it can be trusted. The rules it leads to are applied in
`STORE_TRAITS_REDESIGN_2026-11-27.md`.

**How it was gathered.** Two research passes on 2026-11-27, one academic and one industry. Every DOI below was
checked against Crossref (title, authors, venue and year match). The effect sizes come from each paper's full
text or official abstract as read by the research pass; the PDFs could not be text-extracted on this PC, so the
numbers were not re-read a second time. The working notes, with every source and how it was checked, are in
`D:\agent-work\memory-dungeon\2026-11-27-research\` (`academic.md`, `industry.md`, open-access PDFs).

**Strength labels.** **Strong**: a meta-analysis or a large randomized experiment. **Moderate**: a controlled
experiment of modest size. **Weak**: one small study, correlational data, or theory. **Opinion**: a designer's
account, often from long experience but without data.

**The big caveat.** Almost none of the strong evidence comes from roguelites. It comes from casual and educational
games, consumer research and lab tasks. Nobody has published a peer-reviewed study of roguelite meta-progression,
of shops in run-based games, or of memory-matching games. The rules below are reasoned from the evidence, and each
comes with a test so this game can check it.

## The finding this starts from (our own data)

The soak, same 60 seeds per setting, careful / average / planned players (2026-11-27):

| Store setting | Careful: mean floors (reach 24) | Average | Planned |
|---|---|---|---|
| Normal, about 20-40 purchases a run | 21.5 (30%) | 12.0 (3%) | 17.3 (13%) |
| **No store at all** | **21.3 (27%)** | **12.0 (2%)** | **18.1 (8%)** |
| Consumables only | 21.1 (20%) | 12.4 (3%) | 16.5 (12%) |
| Relics only | 19.1 (25%) | 12.7 (7%) | 18.6 (18%) |
| Extra lives only | 20.8 (28%) | 11.6 (0%) | 17.6 (10%) |

The differences are within noise: **taking the store away does not change how far a run goes.** The relics mostly
multiply score, and in the Descent score is not what ends a run; the miss bank is. Limits: the soak players have a
fixed miss rate, shop at random from what they can afford, and do not use what a peek shows them, so information
items cannot show their value here. (Raw results: `D:\agent-work\memory-dungeon\2026-11-27-review\ablation\`.)

## Peer-reviewed evidence

### Competence and autonomy drive enjoyment, and competence drives continued play

- **Ryan, Rigby & Przybylski 2006**, *Motivation and Emotion*, [doi:10.1007/s11031-006-9051-8](https://doi.org/10.1007/s11031-006-9051-8).
  Lab studies (N = 89, 50, 58) and an MMO survey: felt competence and autonomy predicted enjoyment and the wish to
  play again; only competence predicted actually choosing to keep playing. **Moderate.**
- **Tamborini et al. 2010**, *Journal of Communication*, [doi:10.1111/j.1460-2466.2010.01513.x](https://doi.org/10.1111/j.1460-2466.2010.01513.x).
  Need satisfaction explained about half of the variance in enjoyment. **Moderate.**
- **Peng, Lin & Pfeiffer 2012**, *Media Psychology*, [doi:10.1080/15213269.2012.673850](https://doi.org/10.1080/15213269.2012.673850).
  A 2x2 experiment (an exergame): turning on choice features raised felt autonomy, turning on competence features
  raised felt competence, and each raised enjoyment and the wish to play again. Causal. **Moderate.**
- **Klimmt, Hartmann & Frey 2007**, *CyberPsychology & Behavior*, [doi:10.1089/cpb.2007.9942](https://doi.org/10.1089/cpb.2007.9942).
  N = 500: reducing effectance (the sense that your actions change the game) reduced enjoyment. **Moderate.**
- Caveat: Tyack & Mekler 2020 (CHI, [doi:10.1145/3313831.3376723](https://doi.org/10.1145/3313831.3376723)) reviewed
  110 papers and found most game uses of this theory shallow. Measure it properly (PENS, validated by Johnson,
  Gardner & Perry 2018, [doi:10.1016/j.ijhcs.2018.05.003](https://doi.org/10.1016/j.ijhcs.2018.05.003)).

**For the store:** a buy should make the player more able (competence) and give them a real say in how the run
goes (autonomy, effectance). A "+3% score" relic does neither in a run that ends on lives.

### Optional, score-only rewards can make people play less

- **Andersen, Liu, Snider, Szeto & Popović 2011**, CHI, "Placing a value on aesthetics in online casual games",
  [doi:10.1145/1978942.1979131](https://doi.org/10.1145/1978942.1979131), [project page](https://grail.cs.washington.edu/projects/game-abtesting/chi2011/).
  Randomized A/B tests with thousands of players per condition. The abstract: animations made players play more;
  music and sound had little or no effect; **optional rewards made players play less in both games**, and in one game
  that change mattered three times as much as the largest art change. (Per the full text as read by the research
  pass: median play time 330 s with the coins vs 510 s without.) **Strong** for casual web games; the authors do not
  explain the cause.
- **Deci, Koestner & Ryan 1999**, *Psychological Bulletin*, [doi:10.1037/0033-2909.125.6.627](https://doi.org/10.1037/0033-2909.125.6.627).
  A meta-analysis of 128 studies (not games): expected tangible rewards undermined free-choice motivation
  (d about −0.3); positive feedback raised it (d about +0.3). **Strong.**
- **Mekler et al. 2017**, *Computers in Human Behavior*, [doi:10.1016/j.chb.2015.08.048](https://doi.org/10.1016/j.chb.2015.08.048).
  Points, levels and leaderboards raised how much people did, not their felt competence or intrinsic motivation.
  **Moderate** (a gamified task, not a game).

**For the store:** points-on-points (score multipliers that buy nothing) is the reward type with the weakest case.
Rewards should be feedback that the player got better, or tools that change play.

### Simple, distinct offers; the number matters less than how hard they are to compare

- **Scheibehenne, Greifeneder & Todd 2010**, *Journal of Consumer Research*, [doi:10.1086/651235](https://doi.org/10.1086/651235).
  Meta-analysis, N = 5,036: the average effect of offering more options is about zero. **Strong** (consumer research).
- **Chernev, Böckenholt & Goodman 2015**, *Journal of Consumer Psychology*, [doi:10.1016/j.jcps.2014.08.002](https://doi.org/10.1016/j.jcps.2014.08.002).
  Meta-analysis, N = 7,202: more options hurt when they are complex, the decision is hard, or the chooser's preferences
  are unclear. **Strong** (consumer research).

**For the store:** three relics on a shelf is a convention, not a finding. What hurts is offers that are hard to
compare: long text, percentages, effects that depend on counts the player is not tracking.

### Close runs are more fun than blowouts; failure the player owns is valued

- **Abuhamdeh, Csikszentmihalyi & Jalal 2015**, *Motivation and Emotion*, [doi:10.1007/s11031-014-9425-2](https://doi.org/10.1007/s11031-014-9425-2),
  and **Abuhamdeh & Csikszentmihalyi 2012**, *Personality and Social Psychology Bulletin*, [doi:10.1177/0146167211427147](https://doi.org/10.1177/0146167211427147).
  Close outcomes were more enjoyable, through suspense; blowouts made players feel most competent but were less fun.
  **Moderate.**
- **Petralito et al. 2017**, CHI, [doi:10.1145/3025453.3026047](https://doi.org/10.1145/3025453.3026047). N = 95 Dark Souls III
  players: dying was what made achievement and learning possible. **Moderate.**
- **Allison, Carter & Gibbs 2015**, OzCHI, [doi:10.1145/2838739.2838810](https://doi.org/10.1145/2838739.2838810). 1,704 DayZ
  players valued permanent death, and disliked it only when it felt meaningless. **Weak-moderate.**
- **Juul 2009**, "Fear of Failing?", [jesperjuul.net](https://jesperjuul.net/text/fearoffailing/). n = 85: players who
  failed a few times then finished rated the game highest (p = .06); those who blamed their own mistakes rated it
  higher (p < .016). **Weak.**
- Counterweight: **Lomas et al. 2013**, CHI, [doi:10.1145/2470654.2470668](https://doi.org/10.1145/2470654.2470668). Online
  experiments with 10,000 and 70,000 players (children, an educational game): they played longer when it was easier.
  **Strong**, for that audience and that measure.

**For the store:** the owner's "runs are punishing" is supported, as long as a death reads as the player's own doing.
Relics should help a player survive by playing better, not quietly erase losses; and the game should say, on death,
what went wrong. Judge changes by voluntary replay, since depth and enjoyment can disagree (Lomas vs Abuhamdeh).

### Fixed effects, random offers; risk priced well above fair

- **Clark et al. 2009**, *Neuron*, [doi:10.1016/j.neuron.2008.12.031](https://doi.org/10.1016/j.neuron.2008.12.031). Near-misses
  felt worse than clear misses but raised the wish to keep playing, only when the player controlled the gamble.
  **Moderate** (a slot task).
- **Tomé, Klarkowski & Gutwin 2020**, CHI PLAY, "Risking Treasure: Testing Loss Aversion in an Adventure Game",
  [doi:10.1145/3410404.3414250](https://doi.org/10.1145/3410404.3414250). 96 players, 18 gold wagers: about half took
  a 2:1 wager, 74% took 4:1, and 90% refused the mirror 1:4. **Moderate.**
- **Thaler & Johnson 1990**, *Management Science*: after a gain people take more risk ("house money"); after a loss
  they prefer chances to break even. **Moderate** (money, not games).
- No peer-reviewed study compares randomness before a decision (what is offered) with randomness after it (what an
  effect does). That idea comes from designers (below).

**For the store and the cash-in prototype:** a gamble a player will take has to pay well above even odds (2:1 is a
coin flip for most players); offer it on a hot streak, not after a loss.

### Feedback: medium juice, scaled to success

- **Kao 2020**, *Entertainment Computing*, [doi:10.1016/j.entcom.2020.100359](https://doi.org/10.1016/j.entcom.2020.100359).
  N = 3,018: no juice and extreme juice both lowered play time, experience and performance against medium or high.
  **Strong.**
- **Kao, Ballou & Gerling 2024**, CHI, [doi:10.1145/3613904.3642656](https://doi.org/10.1145/3613904.3642656). Pre-registered,
  n = 1,699: feedback that scaled with success helped; amplification for its own sake hurt; curiosity was the only
  predictor of voluntary play time. **Strong.**

**For the store:** when a relic fires, show it, in proportion to what it did. A relic the player never sees fire is
a relic they cannot value.

### Working memory holds about four things

- **Cowan 2001**, *Behavioral and Brain Sciences*, [doi:10.1017/S0140525X01003922](https://doi.org/10.1017/S0140525X01003922).
  Short-term memory holds about 3-5 chunks. **Strong.**
- No study measures how many concurrent systems a memory-matching player can track. In a game whose core verb *is*
  working memory, every rule the player must hold while flipping competes with the cards.

**For the relics:** at most about four modifiers a player must track while flipping (four slots already fits), and
relic triggers the board shows rather than counts the player keeps.

### Head start and goal gradient

- **Kivetz, Urminsky & Zheng 2006**, *Journal of Marketing Research*, [doi:10.1509/jmkr.43.1.39](https://doi.org/10.1509/jmkr.43.1.39).
  Effort rises as a reward gets closer; an illusory head start speeds completion. **Moderate** (not games).

## Industry evidence and designers' accounts

| Source | What it says | Strength |
|---|---|---|
| Mega Crit, Slay the Spire telemetry ([Game Developer, 2018](https://www.gamedeveloper.com/design/how-i-slay-the-spire-i-s-devs-use-data-to-balance-their-roguelike-deck-builder); [GDC 2019](https://www.gdcvault.com/play/1025731/Slay-the-Spire-Metrics-Driven)) | Balance by pick rate when offered and win rate, logging what each pick was taken over; a card nobody picks is "basically not a card in our game" | Data method |
| LocalThunk, Balatro ([Rogueliker, 2024](https://rogueliker.com/balatro-interview/); [GameDiscoverCo, 2024](https://newsletter.gamediscover.co/p/how-balatro-hit-1-million-sales-in)) | The first shop sold plain card upgrades and felt lacking; jokers came in for strategy. Score is the pass/fail gate. Heavy imbalance "makes decisions meaningless"; 1-hour retention is the hook metric | Opinion + sales data |
| Sid Meier, GDC 2012 ([Game Developer](https://www.gamedeveloper.com/design/gdc-2012-sid-meier-on-how-to-see-games-as-sets-of-interesting-decisions)) | A choice is not interesting if you always take the first or pick at random; interesting choices have a cost, depend on the situation, last, and trade risk for reward | Opinion |
| Riot, "/dev: Midseason and Mythics" ([2023](https://www.leagueoflegends.com/en-us/news/dev/dev-midseason-and-mythics/)) | Putting choice and optimisation above satisfying items was a mistake; players bought dull items more than the ones they wanted | Opinion (large live team) |
| Keith Burgun ([2014](https://www.gamedeveloper.com/design/randomness-and-game-design)) | Output randomness (luck between choice and result) breaks cause and effect and slows learning; input randomness (luck shown before you choose) is fine | Opinion |
| Dan DiIorio, Luck be a Landlord ([2023](https://blog.trampolinetales.com/questions-and-danswers/)) | Designed so players "never think 'that's not fair'"; hidden mercy (a broken player gets 1 coin); commons first, complex symbols later; the pool does not steer toward what you own | Opinion |
| Justin Ma, Into the Breach ([2018](https://www.gamedeveloper.com/design/-i-into-the-breach-i-dev-on-ui-design-sacrifice-cool-ideas-for-the-sake-of-clarity-every-time-)) | "Sacrifice cool ideas for the sake of clarity every time"; show what will happen before it happens; animated previews beat text | Opinion |
| Mark Rosewater, "Come Together" ([2003](https://magic.wizards.com/en/articles/archive/making-magic/come-together-2003-10-06-0)) | Linear synergy comforts newer players; modular synergy appeals to experts and intimidates newcomers; complexity belongs at higher rarity | Opinion |
| Quantic Foundry, 1.57 million players 2015-2024 ([Game Developer, 2024](https://www.gamedeveloper.com/business/if-strategy-game-sales-are-persistent-why-are-players-less-interested-in-strategic-thinking-)) | About two thirds of today's players are less interested in long-range strategic planning than the 2015 average player; read as a preference for shorter planning horizons | Data (survey) |
| Supergiant, Hades God Mode ([Inverse, 2021](https://www.inverse.com/gaming/hades-god-mode-interview)) | "It inherently feels bad to die"; the assist makes the player tougher rather than the enemies weaker | Opinion |

**The tension.** Meier and the failure research favour weighty decisions with real consequences. Quantic Foundry,
Riot and Rosewater push toward items that are simple, readable and satisfying. Both can hold if the depth comes
from clear trade-offs that bear on survival, not from long item text or long investment chains.

## The rules (each with its evidence and a test)

| # | Rule | Evidence | Test |
|---|---|---|---|
| R1 | **The store must change what ends runs.** Most relics act on lives, mistakes, or what the player knows; or score becomes a gate | Our ablation; Ryan 2006 (competence predicts play); Klimmt 2007 (effectance); Balatro (score is the gate) | Re-run the no-store ablation: store-on must beat store-off by at least one stop's worth (3 floors) in median depth for the average player |
| R2 | **No score-only relics as the main course.** Keep a few as rare greed pieces | Andersen 2011; Deci 1999; Mekler 2017 | Under 20% of the pool is pure score |
| R3 | **Deterministic effects, random offers.** "Your first miss each floor is free", not "20% chance to..." | Burgun; Clark 2009; Juul 2009 | Under 20% of relics have a chance-based trigger |
| R4 | **Simple and distinct offers; one clause on the first shelf, complexity at higher rarity** | Chernev 2015; Rosewater; DiIorio | First-time testers predict a relic's effect after one exposure, 80% correct |
| R5 | **At most about four modifiers to track while flipping; the board shows triggers** | Cowan 2001 (and the game's own core verb is working memory) | Flip errors and time per flip do not rise with relics held |
| R6 | **Every relic shows when it fires, in proportion** | Kao 2020, 2024; Andersen 2011 (animation) | Testers notice at least 80% of triggers |
| R7 | **Every offer is a trade-off; no dominant or useless relic** | Meier; Mega Crit; LocalThunk | Pick rate per relic between 5% and 70% when offered; none in over 50% of top-quartile builds |
| R8 | **Do not cut a satisfying relic only for balance; rework it** | Riot 2023 | Playtest rates fun and power separately; cut only what is low on both |
| R9 | **Short payback: a relic pays within a floor or two** | Quantic Foundry 2024 | Median floors to payback at most 2 |
| R10 | **Gambles pay well above even** (at least 3:1 to 4:1), **offered on a streak** | Tomé 2020; Thaler & Johnson 1990 | Acceptance rate by ratio and timing in the cash-in prototype |
| R11 | **Hidden mercy at the stop:** a broken run is never stranded | DiIorio; Hades | Runs that die within one floor of a stop with nothing affordable: near 0% |
| R12 | **Death names the cause, and which relic or tool would have helped** | Juul 2009; Allison 2015; Petralito 2017 | Replay rate with vs without the line |
| R13 | **Measure success by voluntary replay**, then depth | Ryan 2006 (behaviour); Lomas 2013 vs Abuhamdeh 2012 | The playtest's headline number is "started another run unprompted" |
| R14 | **Instrument pick rate, outcome and what each pick was taken over**, conditioned on the floor it was seen | Mega Crit; survivorship in community relic stats | The soak and telemetry report it per relic |
| R15 | **Describe relics honestly; no near-miss staging** | Denisova & Cairns 2015 ([doi:10.1145/2793107.2793109](https://doi.org/10.1145/2793107.2793109)); Zendle & Cairns 2018 ([doi:10.1371/journal.pone.0206767](https://doi.org/10.1371/journal.pone.0206767)) | Wording review |

## Gaps

No peer-reviewed work found on: roguelite meta-progression; in-run shops; randomness before vs after a decision;
how many options per pick work in games; memory-matching games specifically. Industry gaps: no per-relic or per-joker
win-rate dataset with sample sizes; Quantic Foundry's own site refused automated reads (its numbers come via Game
Developer).
