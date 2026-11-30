import { gameplayInteractionGraph } from './gameplay-interaction-graph';

/**
 * What was examined, and what came of it, for every system in the game.
 *
 * "Refine every system" is a claim about coverage, and a claim about coverage is worth exactly as
 * much as the thing that checks it. This is the record of that pass in a shape a test can walk, so
 * the claim is checkable rather than asserted.
 *
 * A system's verdict is one of three, and each means something different:
 *
 *   `changed`   - the pass found something wrong and this is what was done about it.
 *   `confirmed` - the pass looked and found the system already in its refined state. The note says
 *                 what was checked and what the evidence was, so "confirmed" is never a shrug.
 *   `removed`   - the pass concluded the system should not exist, and it is gone. Kept in the
 *                 ledger so the next reader knows it was decided rather than forgotten.
 *
 * The gate is `system-refinement-ledger.test.ts`: every mechanic in the interaction graph must have
 * an entry, every entry must name a real mechanic, and no note may be shorter than a sentence.
 * A new mechanic therefore cannot ship without someone saying what state it is in.
 */
export type SystemRefinementVerdict = 'changed' | 'confirmed' | 'removed';

/**
 * The generation the whole ledger was last walked against the game as it stands.
 *
 * Gen 261. Gen 213 set this constant because the ledger recorded *what* had been examined and never
 * *when relative to the game*, and wrote the rule the walk is held to: "An entry written before any
 * of that is not evidence about this game; it is evidence about a game that used to be here,
 * indistinguishable from the real thing by reading."
 *
 * By its own rule it was due. Forty-six of the forty-eight entries still said Gen 213, and in the
 * generations since, par gave the opening a turn (220), stopped being one rate for every palette
 * (259) and started being read off the board rather than the floor number; the recovery floor's deal
 * changed (260); and the in-run chrome was rebuilt three times over (239, 240, 257, 258). The gate
 * passed the whole time, because it only ever asked whether the stamp was at or after the constant.
 *
 * So the gate requires every entry to be stamped at or after this constant. Raising it is the act of
 * re-walking all forty-eight, and the evidence fields below are what stop that walk from being a
 * stamp: raising the constant without looking leaves the numbers and the greps to fail.
 *
 * What the Gen 261 walk re-ran rather than re-read: the softlock sweep (430/430 playable, 0 fairness
 * issues), the endless health check (430 sampled floors, 0 issue floors, 997 trait floors, 0 dead),
 * the 384-step core replay (deterministic, no invariant violations), both occupancy censuses, the
 * eleven-key sampled-audio manifest, the ten mutator ids, and the one remaining singleton key. What
 * it found wrong: eight notes, listed in their own entries - a miss-rate ceiling quoted 0.012 high
 * and a margin four times narrower than stated, a share mislabelled as the miss rate, a HUD entry
 * that stopped forty-nine generations short, and three floor-identity surfaces naming a palette the
 * board does not deal.
 */
export const SYSTEM_REFINEMENT_SWEEP_GENERATION = 261;

export interface SystemRefinementEntry {
    /** Mechanic id from the interaction graph, or a `surface.` id for a system the graph omits. */
    readonly id: string;
    readonly verdict: SystemRefinementVerdict;
    /** Which generation last passed over it. Must be at or after the sweep constant. */
    readonly generation: number;
    readonly note: string;
    /**
     * The occupancy counter this entry's note quotes its share from (Gen 208).
     *
     * A note that says "0.408 of floors" is a measurement, and a measurement written into prose
     * goes stale the moment the game moves - `power.gambit` said 0.408 while the census said 0.446,
     * and the turn resolution said 4.46 a floor while the census said 4.95. Naming the counter lets
     * the gate re-measure it instead of trusting the sentence: the note has to quote the counter's
     * live share to three decimals somewhere, so a figure that drifts fails rather than rots.
     */
    readonly counter?: string;
    /**
     * Text whose absence from the live game is this entry's finding (Gen 213).
     *
     * Half this ledger records a removal - a lane, a currency, a power, a promise - and a removal
     * is the one kind of finding that can silently come undone: nothing stops a later generation
     * from reintroducing the string, and nothing was checking. The gate re-greps each of these
     * against today's source with comments stripped, so a record of what went is re-proven rather
     * than remembered. Comments are stripped because a comment saying a thing is gone is the
     * record, not the thing.
     */
    readonly gone?: readonly string[];
    /**
     * Text whose presence in the live game this entry depends on (Gen 213).
     *
     * The mirror of `gone`, and the evidence for the systems whose finding is that something is
     * still wired: a charge field with a tool that spends it, a gate that still runs, a slot range
     * that still matches its last slot. If the thing is renamed or deleted, the entry stops being
     * true, and the next person is made to re-examine the system rather than inherit the sentence.
     */
    readonly present?: readonly string[];
}

export const SYSTEM_REFINEMENT_LEDGER: readonly SystemRefinementEntry[] = [
    // ---- The cascade: the loop the game is actually about. -------------------------------------
    {
        id: 'board.chain_chunk_fever',
        counter: 'feverBreaks',
        verdict: 'confirmed',
        generation: 261,
        // The combo pays (rules 106): the match at the ladder's multiplier, gold at its rungs.
        present: ['comboMultiplierFor', 'comboRungGold', 'COMBO_PAYS_FROM'],
        note: 'Rules 115 census (2026-11-30): 0.400 x 0.50 with the trait charges. Rules 114 census (2026-11-29): 0.308 x 0.37 with the relic pool seam. Rules 113 census (2026-11-29): 0.321 x 0.40 with the stop’s choices. Rules 112 census (2026-11-29): 0.358 x 0.45 with the streak relics. Rules 111 census (2026-11-28): 0.342 x 0.42 with scarce gold. Rules 110 census (2026-11-28): 0.325 x 0.40 with the relic rework. Rules 109 census (2026-11-27): 0.329 x 0.40 with relics that decide the run. Rules 108 census (2026-11-09): 0.350 x 0.41 with the Turncoat retired. Rules 107 census (2026-10-30): 0.292 x 0.38 with the Colossus that reads the combo. Rules 106 census (2026-10-30): 0.346 x 0.41 with the combo that pays. Rules 105 census (2026-10-29): 0.296 x 0.35 with the crawl retired. Rules 103 census (2026-10-28): 0.421 x 0.52 with relics that awaken. Rules 102 census (2026-10-28): 0.362 x 0.45 with fusions. Rules 100 census (2026-10-28): 0.317 x 0.42 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.292 x 0.34 with the Flurry. Rules 98 census (2026-10-27): 0.263 x 0.32 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.313 x 0.39 with Sequences. Rules 96 census (2026-10-26): 0.321 x 0.41 with Triples. Rules 95 census (2026-10-26): 0.275 x 0.35 with Element pairs. Rules 94 census (2026-10-25): 0.354 x 0.45 with the match rules. Rules 93 census (2026-10-25): 0.313 x 0.41 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.375 x 0.47 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.342 x 0.43 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.308 x 0.38 after each run took its own Gate. Rules 89 census (2026-10-24): 0.346 x 0.44 after the verb staircase. Rules 88 census (2026-10-24): 0.333 x 0.41 after the meteor-wall reseed. Rules 87 census (2026-10-23): 0.329 x 0.43 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.379 x 0.48 after the learned-rule reseed. Rules 85 census (2026-10-22): 0.329 x 0.42 after the Spiral reseed. Rules 84 census (2026-10-22): 0.346 x 0.41 after the Sleepers reseed. Rules 83 census (2026-10-22): 0.308 x 0.40 after the Reprise reseed. Rules 82 census (2026-10-22): 0.362 x 0.47 after the Cartographer reseed. Rules 81 census (2026-10-22): 0.338 x 0.41 after the Keeper reseed. Rules 80 census (2026-10-21): 0.321 x 0.40 after the Masks reseed. Rules 79 census (2026-10-21): 0.346 x 0.46 after the Carve reseed. Rules 78 census (2026-10-21): 0.367 x 0.45 after the complete Warden reseed. Rules 77 census (2026-10-21): 0.342 x 0.44 after the evolutions reseed. Rules 76 census (2026-10-21): 0.300 x 0.39 after the relic-slots reseed. Rules 75 census (2026-10-21): 0.379 x 0.45 after the boss-doors reseed. Rules 74 census (2026-10-21): 0.325 x 0.39 after the Layers-apart reseed. Rules 71 census (2026-10-20): 0.317 x 0.40 after the Fold reseed. Descent census (2026-10-19, floor 24 an act boss): 0.287. Rules 69 census (2026-10-19): 0.283 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.342 x 0.42 after the Miser\u2019s Purse reseed. Rules 67 census (2026-10-18): 0.300 x 0.36 after the reseed that brought the Storm Glass. Rules 66 census (2026-10-18): 0.271 after the reseed that brought the Curios. Looking-glass census (2026-10-17): 0.321 x 0.39 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 0.313 x 0.38 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.358 x 0.43. Rules 63 census (2026-10-09): 0.304 x 0.39 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.329 x 0.43 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.346 x 0.44 after the rules-version reseed. Rules 55 census (2026-10-03): 0.308 x 0.38 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.358 x 0.44 after the elemental cast rules and deal reseed. Combo carry census (2026-09-29): 0.321 x 0.42, because a miss now ends the combo instead of halving it, so the ladder climbs again from zero after every miss; the combo crosses floors whole but the ladder still takes one link. Rules 51 census (2026-09-28): 0.350 x 0.45 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.333 x 0.39 after the seeded opening and rules-version reseed. Re-measured 2026-09-25 once sticky fingers blocked a card that could still be played: 0.371 x 0.46. On 2026-09-23, after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.383 x 0.47, Fever lands on more floors because momentum is matches now and a floor has twice as many. Before: Ladder re-measured at none 1.63 / clean 2.40 / sharp 6.12 / fever 7.70 pairs per match, and the multiplier climbs strictly at every rung. Fever itself lands on 0.217 of floors, which is the top of the ladder being reachable rather than decorative. sim:cascade and sim:pop both hold their bands. Gen 260 moved both numbers: giving the recovery floor a two-suit deal put four more floors a cycle on the narrow palette, where one suit sits in bigger clumps - so a break takes more pairs and a floor ends sooner, which is fewer floors reaching the top rung and a larger break when one does. The meter follows it; CHAIN_RUNG_PAIRS says eight pairs at Fever now. Gen 262 also stopped the stairs wiping the chain: a floor clear is the first link of the next floor’s chain (`chain-carryover-rules.ts`), one link and no tier, because capping the carry one under Sharp ended five of the curve’s floors in under two turns. Gen 263 re-measured it from 0.392 x 0.47 when floor 11 traded a flat score tax for skittish cards. Gen 263 re-measured it from 0.388 x 0.47 when floor 10 became the lantern hall.'
    },
    {
        id: 'board.cleanup',
        counter: 'chunkPairsDropped',
        verdict: 'confirmed',
        generation: 261,
        note: 'Rules 115 census (2026-11-30): 0.996 x 2.98 with the trait charges. Rules 114 census (2026-11-29): 0.983 x 2.90 with the relic pool seam. Rules 113 census (2026-11-29): 0.971 x 2.91 with the stop’s choices. Rules 112 census (2026-11-29): 1.000 x 3.04 with the streak relics. Rules 111 census (2026-11-28): 0.983 x 2.92 with scarce gold. Rules 110 census (2026-11-28): 0.992 x 2.90 with the relic rework. Rules 109 census (2026-11-27): 0.983 x 2.86 with relics that decide the run. Rules 107 census (2026-10-30): 0.992 x 2.94 with the Colossus that reads the combo. Rules 106 census (2026-10-30): 1.000 x 2.92 with the combo that pays. Rules 105 census (2026-10-29): 0.996 x 2.86 with the crawl retired. Rules 103 census (2026-10-28): 0.988 x 2.90 with relics that awaken. Rules 102 census (2026-10-28): 0.996 x 2.96 with fusions. Rules 101 census (2026-10-28): 0.988 x 2.91 with the build that pays. Rules 100 census (2026-10-28): 0.983 x 2.92 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.992 x 2.95 with the Flurry. Rules 98 census (2026-10-27): 0.996 x 2.90 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.992 x 2.92 with Sequences. Rules 95 census (2026-10-26): 0.983 x 2.83 with Element pairs. Rules 94 census (2026-10-25): 0.988 x 2.88 with the match rules. Rules 92 census (2026-10-25): 0.996 x 2.84 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.996 x 2.85 after the Hold release learned to burst. Rules 89 census (2026-10-24): 0.971 x 2.82 after the verb staircase. Rules 88 census (2026-10-24): 0.967 x 2.83 after the meteor-wall reseed. Rules 87 census (2026-10-23): 0.983 x 2.84 after the Dread-spends reseed. Rules 86 census (2026-10-22): 1.000 x 2.88 after the learned-rule reseed. Rules 85 census (2026-10-22): 0.988 x 2.85 after the Spiral reseed. Rules 84 census (2026-10-22): 0.992 x 2.85 after the Sleepers reseed. Rules 83 census (2026-10-22): 0.988 x 2.83 after the Reprise reseed. Rules 82 census (2026-10-22): 0.988 x 2.85 after the Cartographer reseed. Rules 81 census (2026-10-22): 0.992 x 2.94 after the Keeper reseed. Rules 80 census (2026-10-21): 0.967 x 2.85 after the Masks reseed. Rules 79 census (2026-10-21): 0.996 x 2.87 after the Carve reseed. Rules 78 census (2026-10-21): 0.996 x 2.80 after the complete Warden reseed. Rules 77 census (2026-10-21): 0.996 x 2.84 after the evolutions reseed. Rules 76 census (2026-10-21): 0.992 x 2.90 after the relic-slots reseed. Rules 74 census (2026-10-21): 0.983 x 2.77 after the Layers-apart reseed. Rules 73 census (2026-10-21): 0.988 x 2.77 after the miss bank reseed. Rules 72 census (2026-10-20): 0.983 x 2.83 after the Layers reseed. Rules 71 census (2026-10-20): 0.988 x 2.87 after the Fold reseed. Rules 70 census (2026-10-20): 0.996 x 2.80 after the Wanderers reseed. Descent census (2026-10-19, floor 24 an act boss): 0.992 x 2.81. Rules 69 census (2026-10-19): 0.992 x 2.82 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.992 x 2.81 after the Miser\u2019s Purse reseed. Rules 67 census (2026-10-18): 0.975 x 2.79 after the reseed that brought the Storm Glass. Rules 66 census (2026-10-18): 0.979 after the reseed that brought the Curios. Looking-glass census (2026-10-17): 0.996 x 2.81 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 0.996 x 2.78 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 1.000 x 2.84. Rules 63 census (2026-10-09): 0.983 x 2.81 after the fixed-element Colossus reseed. Rules 57 census (2026-10-04): 0.992 x 2.76 after the rules-version reseed. Rules 55 census (2026-10-03): 0.988 x 2.84 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.983 x 2.75 after the elemental cast rules and deal reseed. Combo carry census (2026-09-29): 1.000 x 2.87, a touch more cleanup per floor once a miss ends the combo and the ladder restarts from zero. Rules 51 census (2026-09-28): 1.000 x 2.83 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.983 x 2.75 after the seeded opening and rules-version reseed. Re-measured 2026-09-25 once sticky fingers blocked a card that could still be played: 0.988 x 2.79. On 2026-09-23, after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.988 x 2.80, the drop is the last-pair mercy and fires on nearly every floor, banded core. Before: The pop takes only cards in contact (Gen 197), and the drop fires on 0.397 of chain-one matches at 1.38 pairs a drop in sim:pop. The census reads the same mechanism from the other side: the drop takes a severed suit on 0.854 of floors. Gen 260 moved it from 0.871 with the recovery floor’s two-suit deal - a narrow palette leaves fewer suits to sever, and a floor that ends sooner gives the drop fewer chances. Both are measurements rather than the rule being read back.'
    },
    {
        id: 'core.board_turn_resolution',
        counter: 'matchResolutions',
        verdict: 'confirmed',
        generation: 261,
        note: 'Rules 116 census (2026-11-30): 1.000 x 8.62 with one upgrade path. Rules 115 census (2026-11-30): 1.000 x 8.49 with the trait charges. Rules 114 census (2026-11-29): 1.000 x 8.63 with the relic pool seam. Rules 113 census (2026-11-29): 1.000 x 8.74 with the stop’s choices. Rules 112 census (2026-11-29): 1.000 x 8.50 with the streak relics. Rules 111 census (2026-11-28): 1.000 x 8.49 with scarce gold. Rules 110 census (2026-11-28): 1.000 x 8.54 with the relic rework. Rules 109 census (2026-11-27): 1.000 x 8.57 with relics that decide the run. Rules 108 census (2026-11-09): 1.000 x 8.52 with the Turncoat retired. Rules 107 census (2026-10-30): 1.000 x 8.59 with the Colossus that reads the combo. Rules 106 census (2026-10-30): 1.000 x 8.55 with the combo that pays. Rules 105 census (2026-10-29): 1.000 x 8.57 with the crawl retired. Rules 103 census (2026-10-28): 1.000 x 8.48 with relics that awaken. Rules 102 census (2026-10-28): 1.000 x 8.56 with fusions. Rules 101 census (2026-10-28): 1.000 x 8.55 with the build that pays. Rules 100 census (2026-10-28): 1.000 x 8.65 with the stop and relics that grow. Rules 99 census (2026-10-27): 1.000 x 8.58 with the Flurry. Rules 97 census (2026-10-27): 1.000 x 8.63 with Sequences. Rules 95 census (2026-10-26): 1.000 x 8.60 with Element pairs. Rules 94 census (2026-10-25): 1.000 x 8.63 with the match rules. Rules 93 census (2026-10-25): 1.000 x 8.58 on the forty-floor Descent. Rules 92 census (2026-10-25): 1.000 x 8.42 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 1.000 x 8.39 after the Hold release learned to burst. Rules 90 census (2026-10-24): 1.000 x 8.47 after each run took its own Gate. Rules 89 census (2026-10-24): 1.000 x 8.57 after the verb staircase. Rules 88 census (2026-10-24): 1.000 x 8.54 after the meteor-wall reseed. Rules 87 census (2026-10-23): 1.000 x 8.45 after the Dread-spends reseed. Rules 86 census (2026-10-22): 1.000 x 8.34 after the learned-rule reseed. Rules 85 census (2026-10-22): 1.000 x 8.45 after the Spiral reseed. Rules 84 census (2026-10-22): 1.000 x 8.46 after the Sleepers reseed. Rules 83 census (2026-10-22): 1.000 x 8.49 after the Reprise reseed. Rules 82 census (2026-10-22): 1.000 x 8.52 after the Cartographer reseed. Rules 81 census (2026-10-22): 1.000 x 8.55 after the Keeper reseed. Rules 79 census (2026-10-21): 1.000 x 8.47 after the Carve reseed. Rules 78 census (2026-10-21): 1.000 x 8.34 after the complete Warden reseed. Rules 77 census (2026-10-21): 1.000 x 8.56 after the evolutions reseed. Rules 76 census (2026-10-21): 1.000 x 8.47 after the relic-slots reseed. Rules 75 census (2026-10-21): 1.000 x 8.41 after the boss-doors reseed. Rules 74 census (2026-10-21): 1.000 x 8.49 after the Layers-apart reseed. Rules 73 census (2026-10-21): 1.000 x 8.54 after the miss bank reseed. Rules 72 census (2026-10-20): 1.000 x 8.55 after the Layers reseed. Rules 71 census (2026-10-20): 1.000 x 8.41 after the Fold reseed. Descent census (2026-10-19, floor 24 an act boss): 1.000 x 8.49. Rules 69 census (2026-10-19): 1.000 x 8.50 after the Still Bell reseed. Rules 68 census (2026-10-18): 1.000 x 8.41 after the Miser\u2019s Purse reseed. Rules 67 census (2026-10-18): 1.000 x 8.52 after the reseed that brought the Storm Glass. Rules 66 census (2026-10-18): 1.000 x 8.50 after the reseed that brought the Curios. Looking-glass census (2026-10-17): 1.000 x 8.55 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 1.000 x 8.58 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 1.000 x 8.50. Rules 63 census (2026-10-09): 1.000 x 8.71 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 1.000 x 8.59 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 1.000 x 8.68 after the rules-version reseed. Rules 55 census (2026-10-03): 1.000 x 8.51 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 1.000 x 8.62 after the elemental cast rules and deal reseed. Combo carry census (2026-09-29): 1.000 x 8.48, after a miss began ending the combo. Rules 51 census (2026-09-28): 1.000 x 8.35 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 1.000 x 8.41 after the seeded opening and rules-version reseed. Re-measured 2026-09-25 once sticky fingers blocked a card that could still be played: 1.000 x 8.40. Before: Re-measured 2026-09-23 after the pop was capped by rung: 1.000 x 8.43, because a floor is matched by hand now and takes twice the turns it did. Before: The census reads 1.000 x 4.80 on the reference pass: every floor resolves turns, which is the one row that would be alarming at any other value. Re-measured at Gen 213 against par as Gen 211 left it; Gen 260 took it from 4.95 to 4.80 a floor, because a narrow palette on the recovery floor clears in fewer turns. Par follows it - `parTurnsForBoard` reads the palette since Gen 259 - so this is the shorter floor rather than a looser one. Gen 263: 8.40 to 8.41 turns a floor once floor 11 began moving the cards a miss showed. The lantern hall took it to 8.43.'
    },
    {
        id: 'objective.floor_clear',
        verdict: 'changed',
        generation: 261,
        gone: ['exit is ready'],
        note: 'The in-run line at zero remaining pairs said "Next: exit is ready." There is no exit; a floor ends when the board does. It now says the floor is clear, and the phrase survives only in the comment recording that it went.'
    },

    // ---- The four traits. ----------------------------------------------------------------------
    {
        id: 'trait.echo',
        counter: 'trait.echo',
        verdict: 'changed',
        generation: 261,
        note: 'Rules 116 census (2026-11-30): 0.608 x 0.75 with one upgrade path. Rules 115 census (2026-11-30): 0.637 x 0.81 with the trait charges. Rules 114 census (2026-11-29): 0.642 x 0.79 with the relic pool seam. Rules 113 census (2026-11-29): 0.633 x 0.77 with the stop’s choices. Rules 111 census (2026-11-28): 0.637 x 0.83 with scarce gold. Rules 110 census (2026-11-28): 0.588 x 0.74 with the relic rework. Rules 109 census (2026-11-27): 0.617 x 0.77 with relics that decide the run. Rules 108 census (2026-11-09): 0.679 x 0.82 with the Turncoat retired. Rules 107 census (2026-10-30): 0.579 x 0.67 with the Colossus that reads the combo. Rules 106 census (2026-10-30): 0.642 x 0.79 with the combo that pays. Rules 105 census (2026-10-29): 0.662 x 0.84 with the crawl retired. Rules 102 census (2026-10-28): 0.575 x 0.72 with fusions. Rules 101 census (2026-10-28): 0.633 x 0.81 with the build that pays. Rules 100 census (2026-10-28): 0.667 x 0.88 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.650 x 0.78 with the Flurry. Rules 98 census (2026-10-27): 0.629 x 0.74 with rule floors grown by depth. Rules 96 census (2026-10-26): 0.571 x 0.72 with Triples. Rules 95 census (2026-10-26): 0.588 x 0.73 with Element pairs. Rules 94 census (2026-10-25): 0.629 x 0.78 with the match rules. Rules 93 census (2026-10-25): 0.608 x 0.80 on the forty-floor Descent. Rules 91 census (2026-10-25): 0.650 x 0.81 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.629 x 0.75 after each run took its own Gate. Rules 89 census (2026-10-24): 0.637 x 0.78 after the verb staircase. Rules 88 census (2026-10-24): 0.617 x 0.79 after the meteor-wall reseed. Rules 87 census (2026-10-23): 0.608 x 0.72 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.571 x 0.71 after the learned-rule reseed. Rules 85 census (2026-10-22): 0.671 x 0.80 after the Spiral reseed. Rules 84 census (2026-10-22): 0.617 x 0.74 after the Sleepers reseed. Rules 83 census (2026-10-22): 0.596 x 0.75 after the Reprise reseed. Rules 81 census (2026-10-22): 0.583 x 0.74 after the Keeper reseed. Rules 79 census (2026-10-21): 0.588 x 0.70 after the Carve reseed. Rules 78 census (2026-10-21): 0.633 x 0.78 after the complete Warden reseed. Rules 77 census (2026-10-21): 0.600 x 0.76 after the evolutions reseed. Rules 76 census (2026-10-21): 0.683 x 0.85 after the relic-slots reseed. Rules 75 census (2026-10-21): 0.600 x 0.72 after the boss-doors reseed. Rules 74 census (2026-10-21): 0.608 x 0.78 after the Layers-apart reseed. Rules 73 census (2026-10-21): 0.667 x 0.86 after the miss bank reseed. Rules 72 census (2026-10-20): 0.604 x 0.74 after the Layers reseed. Rules 71 census (2026-10-20): 0.621 x 0.79 after the Fold reseed. Rules 70 census (2026-10-20): 0.662 x 0.83 after the Wanderers reseed. Descent census (2026-10-19, floor 24 an act boss): 0.637 x 0.80. Rules 69 census (2026-10-19): 0.642 x 0.80 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.629 x 0.80 after the Miser\u2019s Purse reseed. Rules 66 census (2026-10-18): 0.646 after the reseed that brought the Curios. Looking-glass census (2026-10-17): 0.650 x 0.82 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 0.654 x 0.80 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.658 x 0.80. Rules 63 census (2026-10-09): 0.667 x 0.84 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.637 x 0.79 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.629 x 0.77 after the rules-version reseed. Rules 55 census (2026-10-03): 0.654 x 0.82 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.654 x 0.82 after the elemental cast rules and deal reseed. Combo carry census (2026-09-29): 0.629 x 0.81, after a miss began ending the combo. Rules 51 census (2026-09-28): 0.604 x 0.76 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.629 x 0.79 after the seeded opening and rules-version reseed. Re-measured 2026-09-23 after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.642 x 0.81, a floor takes twice the turns, so a trait pair is matched by hand more often. Before: Occupancy 0.388 x 0.42, banded common. Pays in peek charges, a currency the run still spends. Gen 205: it was the rarest of the four at 0.342, because two of the three interaction couples spend Conduit and Stasis and the fill meant to even the floor out drew uniformly instead. Re-measured at Gen 213 and the fill is still holding it level with Heavy. Gen 262 re-measured it from 0.625 x 0.80 after a miss on a Heavy card began costing two from the bank: floors that meet Heavy end sooner. Gen 263 re-measured it from 0.629 x 0.80 when floor 11 traded a flat score tax for skittish cards. Gen 263: 0.82 to 0.81 with the lantern hall on floor 10.'
    },
    {
        id: 'trait.heavy',
        counter: 'trait.heavy',
        verdict: 'changed',
        generation: 261,
        gone: ['never drains peek charges'],
        note: 'Rules 116 census (2026-11-30): 0.658 x 0.85 with one upgrade path. Rules 115 census (2026-11-30): 0.571 x 0.72 with the trait charges. Rules 114 census (2026-11-29): 0.650 x 0.80 with the relic pool seam. Rules 113 census (2026-11-29): 0.629 x 0.76 with the stop’s choices. Rules 112 census (2026-11-29): 0.654 x 0.80 with the streak relics. Rules 111 census (2026-11-28): 0.613 x 0.70 with scarce gold. Rules 110 census (2026-11-28): 0.662 x 0.82 with the relic rework. Rules 109 census (2026-11-27): 0.588 x 0.74 with relics that decide the run. Rules 108 census (2026-11-09): 0.667 x 0.78 with the Turncoat retired. Rules 107 census (2026-10-30): 0.704 x 0.87 with the Colossus that reads the combo. Rules 105 census (2026-10-29): 0.563 x 0.71 with the crawl retired. Rules 103 census (2026-10-28): 0.625 x 0.76 with relics that awaken. Rules 102 census (2026-10-28): 0.604 x 0.73 with fusions. Rules 101 census (2026-10-28): 0.658 x 0.79 with the build that pays. Rules 100 census (2026-10-28): 0.575 x 0.70 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.613 x 0.77 with the Flurry. Rules 98 census (2026-10-27): 0.650 x 0.83 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.625 x 0.78 with Sequences. Rules 96 census (2026-10-26): 0.625 x 0.81 with Triples. Rules 95 census (2026-10-26): 0.688 x 0.87 with Element pairs. Rules 92 census (2026-10-25): 0.621 x 0.79 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.654 x 0.82 after the Hold release learned to burst. Rules 89 census (2026-10-24): 0.613 x 0.76 after the verb staircase. Rules 87 census (2026-10-23): 0.588 x 0.73 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.613 x 0.80 after the learned-rule reseed. Rules 85 census (2026-10-22): 0.654 x 0.80 after the Spiral reseed. Rules 80 census (2026-10-21): 0.629 x 0.78 after the Masks reseed. Rules 79 census (2026-10-21): 0.625 x 0.79 after the Carve reseed. Rules 78 census (2026-10-21): 0.625 x 0.74 after the complete Warden reseed. Rules 77 census (2026-10-21): 0.621 x 0.75 after the evolutions reseed. Rules 76 census (2026-10-21): 0.600 x 0.74 after the relic-slots reseed. Rules 75 census (2026-10-21): 0.613 x 0.76 after the boss-doors reseed. Rules 71 census (2026-10-20): 0.592 x 0.75 after the Fold reseed. Descent census (2026-10-19, floor 24 an act boss): 0.617. Rules 69 census (2026-10-19): 0.608 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.646 x 0.81 after the Miser\u2019s Purse reseed. Rules 67 census (2026-10-18): 0.625 x 0.78 after the reseed that brought the Storm Glass. Rules 66 census (2026-10-18): 0.642 after the reseed that brought the Curios. Looking-glass census (2026-10-17): 0.625 x 0.81 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 0.629 x 0.81 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.637 x 0.82. Rules 63 census (2026-10-09): 0.629 x 0.77 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.625 x 0.76 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.637 x 0.78 after the rules-version reseed. Rules 55 census (2026-10-03): 0.596 x 0.75 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.667 x 0.81 after the elemental cast rules and deal reseed. Rules 51 census (2026-09-28): 0.637 x 0.80 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.596 x 0.77 after the seeded opening and rules-version reseed. Re-measured 2026-09-25 once sticky fingers blocked a card that could still be played: 0.604 x 0.75. Before: Re-measured 2026-09-23 after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.600 x 0.75, a floor takes twice the turns, so a trait pair is matched by hand more often. Before: Its mismatch line promised "costs +1 extra try but never drains peek charges". Nothing in the game drains a peek charge on a mismatch, so the clause promised the absence of an impossible penalty. Cut; the true half stayed. Occupancy 0.412 x 0.44, which is the trait appearing about as often as Echo and rather less than the two lock traits. Gen 262 re-measured it from 0.596 x 0.76 after a miss on a Heavy card began costing two from the bank: floors that meet Heavy end sooner.'
    },
    {
        id: 'trait.conduit',
        counter: 'trait.conduit',
        verdict: 'changed',
        generation: 261,
        gone: ['combo shard'],
        note: 'Rules 115 census (2026-11-30): 0.758 x 1.26 with the trait charges. Rules 114 census (2026-11-29): 0.796 x 1.36 with the relic pool seam. Rules 113 census (2026-11-29): 0.779 x 1.26 with the stop’s choices. Rules 112 census (2026-11-29): 0.808 x 1.26 with the streak relics. Rules 111 census (2026-11-28): 0.783 x 1.26 with scarce gold. Rules 110 census (2026-11-28): 0.738 x 1.23 with the relic rework. Rules 109 census (2026-11-27): 0.787 x 1.32 with relics that decide the run. Rules 108 census (2026-11-09): 0.779 x 1.25 with the Turncoat retired. Rules 107 census (2026-10-30): 0.779 x 1.21 with the Colossus that reads the combo. Rules 105 census (2026-10-29): 0.746 x 1.23 with the crawl retired. Rules 102 census (2026-10-28): 0.783 x 1.38 with fusions. Rules 101 census (2026-10-28): 0.796 x 1.27 with the build that pays. Rules 100 census (2026-10-28): 0.792 x 1.25 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.762 x 1.30 with the Flurry. Rules 98 census (2026-10-27): 0.742 x 1.24 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.775 x 1.23 with Sequences. Rules 96 census (2026-10-26): 0.725 x 1.21 with Triples. Rules 95 census (2026-10-26): 0.771 x 1.29 with Element pairs. Rules 94 census (2026-10-25): 0.775 x 1.27 with the match rules. Rules 93 census (2026-10-25): 0.762 x 1.25 on the forty-floor Descent. Rules 90 census (2026-10-24): 0.779 x 1.31 after each run took its own Gate. Rules 89 census (2026-10-24): 0.775 x 1.20 after the verb staircase. Rules 88 census (2026-10-24): 0.750 x 1.21 after the meteor-wall reseed. Rules 87 census (2026-10-23): 0.762 x 1.24 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.750 x 1.27 after the learned-rule reseed. Rules 85 census (2026-10-22): 0.754 x 1.25 after the Spiral reseed. Rules 83 census (2026-10-22): 0.742 x 1.20 after the Reprise reseed. Rules 82 census (2026-10-22): 0.746 x 1.24 after the Cartographer reseed. Rules 81 census (2026-10-22): 0.742 x 1.27 after the Keeper reseed. Rules 80 census (2026-10-21): 0.792 x 1.30 after the Masks reseed. Rules 79 census (2026-10-21): 0.758 x 1.21 after the Carve reseed. Rules 78 census (2026-10-21): 0.771 x 1.25 after the complete Warden reseed. Rules 77 census (2026-10-21): 0.796 x 1.32 after the evolutions reseed. Rules 76 census (2026-10-21): 0.733 x 1.21 after the relic-slots reseed. Rules 75 census (2026-10-21): 0.792 x 1.24 after the boss-doors reseed. Rules 74 census (2026-10-21): 0.783 x 1.28 after the Layers-apart reseed. Rules 73 census (2026-10-21): 0.758 x 1.20 after the miss bank reseed. Rules 72 census (2026-10-20): 0.742 x 1.20 after the Layers reseed. Rules 71 census (2026-10-20): 0.771 x 1.28 after the Fold reseed. Descent census (2026-10-19, floor 24 an act boss): 0.767. Rules 69 census (2026-10-19): 0.771 x 1.31 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.762 x 1.25 after the Miser\u2019s Purse reseed. Rules 67 census (2026-10-18): 0.754 x 1.34 after the reseed that brought the Storm Glass. Looking-glass census (2026-10-17): 0.733 x 1.19 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 0.746 x 1.21 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.738 x 1.18. Rules 63 census (2026-10-09): 0.779 x 1.26 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.775 x 1.34 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.733 x 1.25 after the rules-version reseed. Rules 55 census (2026-10-03): 0.783 x 1.29 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.783 x 1.30 after the elemental cast rules and deal reseed. Combo carry census (2026-09-29): 0.758 x 1.26, after a miss began ending the combo. Rules 51 census (2026-09-28): 0.754 x 1.22 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.771 x 1.27 after the seeded opening and rules-version reseed. Re-measured 2026-09-25 once sticky fingers blocked a card that could still be played: 0.738 x 1.18. Before: Re-measured 2026-09-23 after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.725 x 1.17, a floor takes twice the turns, so a trait pair is matched by hand more often. Before: Its Reprise payoff line, "Conduit + Reprise: peek spark", was sorted into a lane called Shard and drawn on the card back as a combo shard - a currency removed in Gen 184. It reads Tool now, which is what a returned peek charge is. Occupancy 0.487 x 0.61, and no live source names the shard. Gen 263 re-measured it from 0.729 x 1.18 when floor 11 traded a flat score tax for skittish cards. Gen 263 re-measured it from 0.733 x 1.18 when floor 10 became the lantern hall.'
    },
    {
        id: 'trait.stasis',
        counter: 'trait.stasis',
        verdict: 'confirmed',
        generation: 261,
        note: 'Rules 116 census (2026-11-30): 0.783 x 1.32 with one upgrade path. Rules 115 census (2026-11-30): 0.783 x 1.29 with the trait charges. Rules 114 census (2026-11-29): 0.721 x 1.17 with the relic pool seam. Rules 112 census (2026-11-29): 0.767 x 1.32 with the streak relics. Rules 111 census (2026-11-28): 0.767 x 1.27 with scarce gold. Rules 109 census (2026-11-27): 0.771 x 1.21 with relics that decide the run. Rules 106 census (2026-10-30): 0.771 x 1.26 with the combo that pays. Rules 105 census (2026-10-29): 0.779 x 1.29 with the crawl retired. Rules 103 census (2026-10-28): 0.800 x 1.35 with relics that awaken. Rules 101 census (2026-10-28): 0.758 x 1.27 with the build that pays. Rules 100 census (2026-10-28): 0.771 x 1.25 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.762 x 1.24 with the Flurry. Rules 98 census (2026-10-27): 0.804 x 1.32 with rule floors grown by depth. Rules 96 census (2026-10-26): 0.721 x 1.20 with Triples. Rules 95 census (2026-10-26): 0.767 x 1.26 with Element pairs. Rules 94 census (2026-10-25): 0.787 x 1.37 with the match rules. Rules 92 census (2026-10-25): 0.796 x 1.28 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.750 x 1.22 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.762 x 1.23 after each run took its own Gate. Rules 89 census (2026-10-24): 0.762 x 1.28 after the verb staircase. Rules 88 census (2026-10-24): 0.758 x 1.21 after the meteor-wall reseed. Rules 87 census (2026-10-23): 0.750 x 1.21 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.767 x 1.23 after the learned-rule reseed. Rules 85 census (2026-10-22): 0.754 x 1.20 after the Spiral reseed. Rules 84 census (2026-10-22): 0.750 x 1.15 after the Sleepers reseed. Rules 83 census (2026-10-22): 0.779 x 1.32 after the Reprise reseed. Rules 82 census (2026-10-22): 0.738 x 1.21 after the Cartographer reseed. Rules 81 census (2026-10-22): 0.767 x 1.28 after the Keeper reseed. Rules 80 census (2026-10-21): 0.750 x 1.27 after the Masks reseed. Rules 79 census (2026-10-21): 0.750 x 1.23 after the Carve reseed. Rules 78 census (2026-10-21): 0.758 x 1.20 after the complete Warden reseed. Rules 76 census (2026-10-21): 0.783 x 1.35 after the relic-slots reseed. Rules 75 census (2026-10-21): 0.792 x 1.31 after the boss-doors reseed. Rules 73 census (2026-10-21): 0.771 x 1.28 after the miss bank reseed. Rules 72 census (2026-10-20): 0.783 x 1.34 after the Layers reseed. Rules 71 census (2026-10-20): 0.783 x 1.25 after the Fold reseed. Rules 70 census (2026-10-20): 0.771 x 1.21 after the Wanderers reseed. Descent census (2026-10-19, floor 24 an act boss): 0.742. Rules 69 census (2026-10-19): 0.746 after the Still Bell reseed. Rules 67 census (2026-10-18): 0.767 x 1.22 after the reseed that brought the Storm Glass. Rules 66 census (2026-10-18): 0.775 after the reseed that brought the Curios. Looking-glass census (2026-10-17): 0.729 x 1.20 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 0.729 x 1.19 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.787 x 1.25. Rules 63 census (2026-10-09): 0.754 x 1.24 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.804 x 1.29 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.787 x 1.35 after the rules-version reseed. Rules 55 census (2026-10-03): 0.783 x 1.30 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.787 x 1.26 after the elemental cast rules and deal reseed. Combo carry census (2026-09-29): 0.762 x 1.25, after a miss began ending the combo. Rules 51 census (2026-09-28): 0.762 x 1.23 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.729 x 1.25 after the seeded opening and rules-version reseed. Re-measured 2026-09-25 once sticky fingers blocked a card that could still be played: 0.754 x 1.27. Before: Re-measured 2026-09-23 after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.750 x 1.24, a floor takes twice the turns, so a trait pair is matched by hand more often. Before: Occupancy 0.508 x 0.66, banded common and the most common of the four. Both its interaction lines land in the block lane, which is what a lock does, and the lane survived the Gen 202 cull on evidence rather than by being overlooked. Gen 262 re-measured it from 0.750 x 1.22 after a miss on a Heavy card began costing two from the bank: floors that meet Heavy end sooner. Gen 263: 1.23 to 1.22 a floor once floor 11 moved to skittish cards. Gen 263: back to 0.750 x 1.24 with the lantern hall on floor 10.'
    },

    // ---- The powers a player can press. --------------------------------------------------------
    {
        id: 'power.peek',
        counter: 'peek',
        verdict: 'confirmed',
        generation: 261,
        note: 'Rules 116 census (2026-11-30): 0.910 x 0.91 with one upgrade path. Rules 114 census (2026-11-29): 0.886 x 0.89 with the relic pool seam. Rules 110 census (2026-11-28): 0.875 x 0.87 with the relic rework. Rules 102 census (2026-10-28): 0.874 x 0.87 with fusions. Rules 101 census (2026-10-28): 0.877 x 0.88 with the build that pays. Rules 100 census (2026-10-28): 0.867 x 0.87 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.881 x 0.88 with the Flurry. Rules 96 census (2026-10-26): 0.898 x 0.90 with Triples. Rules 94 census (2026-10-25): 0.893 x 0.89 with the match rules. Rules 92 census (2026-10-25): 0.889 x 0.89 after the omens began to grow with the runs played. Rules 90 census (2026-10-24): 0.894 x 0.89 after each run took its own Gate. Rules 88 census (2026-10-24): 0.885 x 0.89 after the meteor-wall reseed. Rules 84 census (2026-10-22): 0.896 x 0.90 after the Sleepers reseed. Rules 81 census (2026-10-22): 0.879 x 0.88 after the Keeper reseed. Rules 77 census (2026-10-21): 0.880 x 0.88 after the evolutions reseed. Rules 75 census (2026-10-21): 0.887 x 0.89 after the boss-doors reseed. Rules 74 census (2026-10-21): 0.888 x 0.89 after the Layers-apart reseed. Rules 73 census (2026-10-21): 0.886 x 0.89 after the miss bank reseed. Rules 72 census (2026-10-20): 0.884 x 0.88 after the Layers reseed. Rules 71 census (2026-10-20): 0.891 x 0.89 after the Fold reseed. Rules 70 census (2026-10-20): 0.897 x 0.90 after the Wanderers reseed. Rules 69 census (2026-10-19): 0.895 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.890 x 0.89 after the Miser\u2019s Purse reseed, the run census now 160 runs. Rules 67 census (2026-10-18): 0.876 x 0.88 after the reseed that brought the Storm Glass. Rules 66 census (2026-10-18): 0.892 x 0.89 after the reseed that brought the Curios, banded common again under the 0.9 line. Looking-glass census (2026-10-17): 0.900 x 0.90 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 0.901 x 0.90 over the forty-run census (960 floors). Rules 64 census (2026-10-14): 0.904 x 0.90. Rules 62 census (2026-10-07): 0.933 x 0.93 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.892 x 0.89 after the rules-version reseed. Rules 55 census (2026-10-03): 0.883 x 0.88 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.908 x 0.91 after the elemental cast rules and deal reseed. Heat perks census (2026-09-30): 0.875 x 0.88, with the combo’s afterglow and wider pop on the reference player’s hot floors. Ladder carry census (2026-09-29): 0.871 x 0.87, once the whole chain ladder began crossing floors. Rules 51 census (2026-09-28): 0.904 x 0.90 with the starter bomb and rules-version reseed. Re-measured 2026-09-25 once sticky fingers blocked a card that could still be played: 0.925 x 0.93. Before: Re-measured 2026-09-23 after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.929 x 0.93, runs reach the census cap again with the bank held open. Before: Occupancy 0.908 across whole runs, banded core, and it is the one run-scoped charge that clears that bar honestly: a run starts with a single peek and three of the floor curios grant another, so the charge keeps coming back. Read a floor at a time it was 1.000, which was true of 240 first floors rather than of a run (Gen 207). Gen 262 re-measured it from 0.938 x 0.94 once the chain began carrying one link across the stairs: floors open one match nearer Clean and end a little sooner.'
    },
    {
        id: 'power.pin',
        counter: 'pin',
        verdict: 'changed',
        generation: 261,
        note: 'Rules 116 census (2026-11-30): 0.383 x 0.63 with one upgrade path. Rules 115 census (2026-11-30): 0.354 x 0.60 with the trait charges. Rules 114 census (2026-11-29): 0.358 x 0.62 with the relic pool seam. Rules 113 census (2026-11-29): 0.379 x 0.66 with the stop’s choices. Rules 112 census (2026-11-29): 0.350 x 0.69 with the streak relics. Rules 111 census (2026-11-28): 0.329 x 0.66 with scarce gold. Rules 110 census (2026-11-28): 0.375 x 0.70 with the relic rework. Rules 109 census (2026-11-27): 0.350 x 0.60 with relics that decide the run. Rules 108 census (2026-11-09): 0.338 x 0.57 with the Turncoat retired. Rules 106 census (2026-10-30): 0.321 x 0.62 with the combo that pays. Rules 105 census (2026-10-29): 0.338 x 0.67 with the crawl retired. Rules 103 census (2026-10-28): 0.242 x 0.39 with relics that awaken. Rules 101 census (2026-10-28): 0.308 x 0.55 with the build that pays. Rules 100 census (2026-10-28): 0.346 x 0.68 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.388 x 0.60 with the Flurry. Rules 98 census (2026-10-27): 0.383 x 0.70 with rule floors grown by depth. Rules 96 census (2026-10-26): 0.350 x 0.61 with Triples. Rules 95 census (2026-10-26): 0.375 x 0.72 with Element pairs. Rules 94 census (2026-10-25): 0.321 x 0.50 with the match rules. Rules 93 census (2026-10-25): 0.379 x 0.68 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.287 x 0.48 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.325 x 0.56 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.362 x 0.71 after each run took its own Gate. Rules 88 census (2026-10-24): 0.371 x 0.65 after the meteor-wall reseed. Rules 87 census (2026-10-23): 0.321 x 0.55 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.338 x 0.63 after the learned-rule reseed. Rules 84 census (2026-10-22): 0.350 x 0.65 after the Sleepers reseed. Rules 83 census (2026-10-22): 0.346 x 0.60 after the Reprise reseed. Rules 82 census (2026-10-22): 0.254 x 0.38 after the Cartographer reseed. Rules 81 census (2026-10-22): 0.296 x 0.47 after the Keeper reseed. Rules 80 census (2026-10-21): 0.300 x 0.53 after the Masks reseed. Rules 79 census (2026-10-21): 0.325 x 0.52 after the Carve reseed. Rules 77 census (2026-10-21): 0.313 x 0.55 after the evolutions reseed. Rules 76 census (2026-10-21): 0.313 x 0.49 after the relic-slots reseed. Rules 75 census (2026-10-21): 0.296 x 0.50 after the boss-doors reseed. Rules 73 census (2026-10-21): 0.350 x 0.58 after the miss bank reseed. Rules 72 census (2026-10-20): 0.325 x 0.61 after the Layers reseed. Rules 71 census (2026-10-20): 0.325 x 0.59 after the Fold reseed. Rules 70 census (2026-10-20): 0.317 x 0.51 after the Wanderers reseed. Rules 68 census (2026-10-18): 0.296 x 0.49 after the Miser\u2019s Purse reseed. Rules 66 census (2026-10-18): 0.342 after the reseed that brought the Curios. Looking-glass census (2026-10-17): 0.333 x 0.57 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 0.321 x 0.56 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.346 x 0.57. Rules 62 census (2026-10-07): 0.317 x 0.60 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.317 x 0.57 after the rules-version reseed. Rules 55 census (2026-10-03): 0.354 x 0.65 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.329 x 0.57 after the elemental cast rules and deal reseed. Combo carry census (2026-09-29): 0.338 x 0.57, after a miss began ending the combo. Rules 51 census (2026-09-28): 0.329 x 0.54 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.358 x 0.64 after the seeded opening and rules-version reseed. Re-measured 2026-09-25 once sticky fingers blocked a card that could still be played: 0.362 x 0.63. Before: Re-measured 2026-09-23 after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.367 x 0.65, more turns a floor is more moments worth pinning after a miss. Before: Re-banded core to common. It read 1.000 while the census pressed it at floor open regardless of the board; pressed after a miss, where a pin has a reason, it reads 0.158 of floors at 0.23 pins a floor. Gen 261 cut the clause calling 0.158 “the reference miss rate”: the miss rate is 0.471, and 0.158 is the share of floors on which the census finds a moment worth pinning at all. Gen 262 re-measured it from 0.438 x 0.75 after a miss on a Heavy card began costing two from the bank: floors that meet Heavy end sooner. Gen 263 re-measured it from 0.375 x 0.66 when floor 10 became the lantern hall.'
    },
    {
        id: 'power.flash_pair',
        counter: 'flashPair',
        verdict: 'changed',
        generation: 261,
        note: 'Rules 114 census (2026-11-29): 0.042 x 0.04 with the relic pool seam. Rules 75 census (2026-10-21): 0.041 x 0.04 after the boss-doors reseed. Rules 64 census (2026-10-14): 0.042 x 0.04. Rules 57 census (2026-10-04): 0.042 x 0.04 after the rules-version reseed. Rules 55 census (2026-10-03): 0.042 x 0.04 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.042 x 0.04 after the elemental cast rules and deal reseed. Re-banded common to rare at Gen 207. A setup charge the run hands out once and never refills: 0.042 of the floors in a run, against the 0.158 a fresh-run-per-floor census reported. Rare is what a once-a-run charge is.'
    },
    {
        id: 'power.tile_swap',
        counter: 'tileSwap',
        verdict: 'changed',
        generation: 261,
        note: 'Rules 64 census (2026-10-14): 1.000 x 1.00. Rules 57 census (2026-10-04): 1.000 x 1.00 after the rules-version reseed. Rules 55 census (2026-10-03): 1.000 x 1.00 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 1.000 x 1.00 after the elemental cast rules and deal reseed. Stays core, but on evidence: 1.000 of floors at 1.00 a floor, because nearly every board deals a pair whose halves are not touching. Before, it was pressed unconditionally and read 1.000 by construction, which is the instrument agreeing with itself.'
    },
    {
        id: 'power.shuffle',
        counter: 'shuffle',
        verdict: 'changed',
        generation: 261,
        note: 'Rules 114 census (2026-11-29): 0.198 x 0.20 with the relic pool seam. Rules 105 census (2026-10-29): 0.197 x 0.20 with the crawl retired. Rules 96 census (2026-10-26): 0.211 x 0.21 with Triples. Rules 95 census (2026-10-26): 0.205 x 0.20 with Element pairs. Rules 88 census (2026-10-24): 0.207 x 0.21 after the meteor-wall reseed. Rules 85 census (2026-10-22): 0.206 x 0.21 after the Spiral reseed. Rules 83 census (2026-10-22): 0.194 x 0.19 after the Reprise reseed. Rules 82 census (2026-10-22): 0.210 x 0.21 after the Cartographer reseed. Rules 81 census (2026-10-22): 0.195 x 0.19 after the Keeper reseed. Rules 79 census (2026-10-21): 0.191 x 0.19 after the Carve reseed. Rules 78 census (2026-10-21): 0.198 x 0.20 after the complete Warden reseed. Rules 77 census (2026-10-21): 0.202 x 0.20 after the evolutions reseed. Rules 74 census (2026-10-21): 0.188 x 0.19 after the Layers-apart reseed. Rules 71 census (2026-10-20): 0.190 x 0.19 after the Fold reseed. Rules 70 census (2026-10-20): 0.201 x 0.20 after the Wanderers reseed. Rules 69 census (2026-10-19): 0.203 after the Still Bell reseed. Rules 67 census (2026-10-18): 0.189 x 0.19 after the reseed that brought the Storm Glass. Rules 65 census (2026-10-15): 0.199 x 0.20 over the forty-run census (960 floors). Rules 65 census (2026-10-15): 0.221 x 0.22 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.208 x 0.21. Rules 63 census (2026-10-09): 0.212 x 0.21 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.192 x 0.19 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.200 x 0.20 after the rules-version reseed. Rules 55 census (2026-10-03): 0.163 x 0.16 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.204 x 0.20 after the elemental cast rules and deal reseed. Rules 51 census (2026-09-28): 0.229 x 0.23 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.138 x 0.14 after the seeded opening and rules-version reseed. Re-banded core to common at Gen 207. It read 1.000 of floors on a census that built a fresh run for every floor; across a real run it is 0.196, because a run starts with one shuffle charge and only one floor curio grants another. Nothing about the tool changed - the band was describing the instrument. Gen 205 also moved the census press off the halfway mark, where a break that empties the board in one turn skips it entirely.'
    },
    {
        id: 'power.region_shuffle',
        counter: 'regionShuffle',
        verdict: 'confirmed',
        generation: 261,
        note: 'Rules 81 census (2026-10-22): 0.988 x 0.99 after the Keeper reseed. Rules 64 census (2026-10-14): 0.996 x 1.00. Rules 62 census (2026-10-07): 0.992 x 0.99 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 1.000 x 1.00 after the rules-version reseed. Rules 55 census (2026-10-03): 0.996 x 1.00 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 1.000 x 1.00 after the elemental cast rules and deal reseed. Rules 50 useful-shuffle census (2026-09-28): 0.996 x 1.00; rows containing only indistinguishable twins no longer spend a charge. Previously: Occupancy 1.000 x 1.00, banded core - it sat at exactly 0.900 against a 0.900 bar until Gen 205 asked what the missing tenth was, and it was the census pressing at a moment a cascade can skip. It sets the same shuffle flag as the full shuffle, so the scholar-style objective catches it; checked against the rule rather than the field name.'
    },
    {
        id: 'power.undo_resolve',
        counter: 'undo',
        verdict: 'confirmed',
        generation: 261,
        note: 'Rules 114 census (2026-11-29): 0.688 x 0.69 with the relic pool seam. Rules 111 census (2026-11-28): 0.667 x 0.67 with scarce gold. Rules 99 census (2026-10-27): 0.746 x 0.75 with the Flurry. Rules 98 census (2026-10-27): 0.758 x 0.76 with rule floors grown by depth. Rules 95 census (2026-10-26): 0.738 x 0.74 with Element pairs. Rules 87 census (2026-10-23): 0.662 x 0.66 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.654 x 0.65 after the learned-rule reseed. Rules 85 census (2026-10-22): 0.637 x 0.64 after the Spiral reseed. Rules 80 census (2026-10-21): 0.679 x 0.68 after the Masks reseed. Rules 79 census (2026-10-21): 0.713 x 0.71 after the Carve reseed. Rules 70 census (2026-10-20): 0.696 x 0.70 after the Wanderers reseed. Rules 69 census (2026-10-19): 0.717 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.721 x 0.72 after the Miser\u2019s Purse reseed. Rules 67 census (2026-10-18): 0.725 x 0.72 after the reseed that brought the Storm Glass. Looking-glass census (2026-10-17): 0.688 x 0.69 after the looking-glass hall took floor 9 of the first cycle. Rules 64 census (2026-10-14): 0.700 x 0.70. Rules 63 census (2026-10-09): 0.675 x 0.68 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.692 x 0.69 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.683 x 0.68 after the rules-version reseed. Rules 55 census (2026-10-03): 0.708 x 0.71 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.658 x 0.66 after the elemental cast rules and deal reseed. Rules 51 census (2026-09-28): 0.642 x 0.64 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.704 x 0.70 after the seeded opening and useful-shuffle guarantees. Re-measured 2026-09-23 after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.671 x 0.67, more turns a floor is more resolving pairs to undo. Before: Occupancy 0.467 x 0.47, banded common, and correctly bounded: undo only exists while a pair is resolving, so it cannot exceed the miss rate by much. The reference miss rate is 0.471 of floors, which is the ceiling it sits just under. Gen 261 re-measured it: the note had said 0.483, so the margin it describes was reported as 0.016 when it is 0.004 - undo is now within a rounding step of the rate that bounds it, which is worth knowing before anything else moves the miss rate.'
    },
    {
        id: 'power.gambit',
        counter: 'gambit',
        verdict: 'confirmed',
        generation: 261,
        note: 'Rules 114 census (2026-11-29): 0.633 x 0.63 with the relic pool seam. Rules 109 census (2026-11-27): 0.625 x 0.63 with relics that decide the run. Rules 103 census (2026-10-28): 0.567 x 0.57 with relics that awaken. Rules 102 census (2026-10-28): 0.596 x 0.60 with fusions. Rules 98 census (2026-10-27): 0.675 x 0.68 with rule floors grown by depth. Rules 94 census (2026-10-25): 0.617 x 0.62 with the match rules. Rules 92 census (2026-10-25): 0.571 x 0.57 after the omens began to grow with the runs played. Rules 90 census (2026-10-24): 0.696 x 0.70 after each run took its own Gate. Rules 83 census (2026-10-22): 0.621 x 0.62 after the Reprise reseed. Rules 81 census (2026-10-22): 0.583 x 0.58 after the Keeper reseed. Rules 76 census (2026-10-21): 0.600 x 0.60 after the relic-slots reseed. Rules 72 census (2026-10-20): 0.608 x 0.61 after the Layers reseed. Rules 68 census (2026-10-18): 0.637 x 0.64 after the Miser\u2019s Purse reseed. Rules 66 census (2026-10-18): 0.613 after the reseed that brought the Curios. Looking-glass census (2026-10-17): 0.658 x 0.66 after the looking-glass hall took floor 9 of the first cycle. Rules 64 census (2026-10-14): 0.646 x 0.65. Rules 62 census (2026-10-07): 0.629 x 0.63 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.633 x 0.63 after the rules-version reseed. Rules 55 census (2026-10-03): 0.662 x 0.66 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.604 x 0.60 after the elemental cast rules and deal reseed. Rules 51 census (2026-09-28): 0.579 x 0.58 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.650 x 0.65 after the seeded opening and rules-version reseed. Re-measured 2026-09-25 once sticky fingers blocked a card that could still be played: 0.642 x 0.64. Before: Re-measured 2026-09-23 after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.654 x 0.65, more turns a floor is more first misses to spend the third flip on. Before: Occupancy 0.458 x 0.46, banded common. One third flip per floor, spent on the first miss, which is the only moment it can be spent - so its share tracks the chance a floor has a miss at all. Gen 262 re-measured it from 0.671 x 0.67 after a miss on a Heavy card began costing two from the bank: floors that meet Heavy end sooner.'
    },
    {
        id: 'power.wild_match',
        counter: 'wildMatch',
        verdict: 'changed',
        generation: 261,
        note: 'Rules 64 census (2026-10-14): 0.042 x 0.04. Rules 57 census (2026-10-04): 0.042 x 0.04 after the rules-version reseed. Rules 55 census (2026-10-03): 0.042 x 0.04 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.042 x 0.04 after the elemental cast rules and deal reseed. Re-banded core to rare at Gen 207, and it is the clearest thing the run census found: the joker read 1.000 of floors because the census built a new setup run for every floor, and across a real run it is 0.042 - spent on floor one and never seen again, on all ten seeds. That is the setup sheet working exactly as written, one joker a run, so the power is unchanged and the claim about it is.'
    },

    // ---- The charges behind those powers. ------------------------------------------------------
    {
        id: 'inventory.peek_charge',
        verdict: 'confirmed',
        generation: 261,
        present: ['peekCharges'],
        note: 'Spent as a fall rather than read as a value, so an Echo refund mid-floor cannot hide a spend. That distinction is the reason the census reports charges the way it does, and the field is still the one the dock, the HUD announcement and the tool catalog all read.'
    },
    {
        id: 'inventory.shuffle_charge',
        verdict: 'confirmed',
        generation: 261,
        present: ['shuffleCharges'],
        note: 'One charge, one dock tool, one spend path; the run-shell tool catalog gate proves no charge field exists without a tool that spends it. Gen 213 re-checked the other direction too - the field is still read by the catalog, so the tool has not been left pointing at nothing.'
    },
    {
        id: 'inventory.region_shuffle_charge',
        verdict: 'confirmed',
        generation: 261,
        present: ['regionShuffleCharges'],
        note: 'Shared by the row shuffle and the tile swap, which is why the census gives them separate counter ids on separate passes rather than one row - and why a Scholar contract, which gates this field, forbids the swap as well as the two shuffles.'
    },
    {
        id: 'inventory.flash_pair_charge',
        counter: 'flashPair',
        verdict: 'confirmed',
        generation: 261,
        present: ['flashPairCharges'],
        note: 'Rules 114 census (2026-11-29): 0.042 x 0.04 with the relic pool seam. Rules 75 census (2026-10-21): 0.041 x 0.04 after the boss-doors reseed. Rules 64 census (2026-10-14): 0.042 x 0.04. Rules 57 census (2026-10-04): 0.042 x 0.04 after the rules-version reseed. Rules 55 census (2026-10-03): 0.042 x 0.04 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.042 x 0.04 after the elemental cast rules and deal reseed. Granted by a run setup rather than a plain endless run, which is exactly why the setup pass exists; its spend tracks the flash at 0.042 of the floors in a run. The field is still wired to the dock and to the arming sound.'
    },
    {
        id: 'inventory.undo_charge',
        verdict: 'confirmed',
        generation: 261,
        present: ['undoUsesThisFloor'],
        note: 'A per-floor budget rather than a run charge, and the field name says so. The one condition - a pair mid-resolution - is told to the player in the tool reason and taken by the dock from the same rule, so the button and the sentence cannot disagree.'
    },
    {
        id: 'inventory.gambit_token',
        verdict: 'confirmed',
        generation: 261,
        present: ['gambitAvailableThisFloor', 'gambitThirdFlipUsed'],
        note: 'A per-floor flag rather than a tally, read through the census as 0 or 1, because the gambit either happened on a floor or did not. Two fields carry it - whether the window is open and whether the flip was taken - and both are still written by the floor transition.'
    },
    {
        id: 'inventory.wild_match_token',
        verdict: 'confirmed',
        generation: 261,
        present: ['wildMatchesRemaining'],
        note: 'The token and the joker tile are two halves of one system and move together: the count the run carries is the count of joker matches left, and Gen 207 showed both landing on floor one of a setup run and nowhere else.'
    },
    {
        id: 'board.wild_joker_tile',
        verdict: 'confirmed',
        generation: 261,
        present: ['SINGLETON_UTILITY_PAIR_KEYS'],
        note: 'The last singleton in the game. Gen 196 removed the decoy, the exit, the lever and the shop door; the singleton key list is now exactly one key, pinned by a test, and Gen 213 re-read it to confirm the joker is still the only card in the game without a partner.'
    },

    // ---- Memory, board and floor. --------------------------------------------------------------
    {
        id: 'phase.memorize',
        verdict: 'confirmed',
        generation: 261,
        present: ['memorizeMs'],
        note: 'Exempt from the census by argument rather than omission: every floor opens with it, so a counter would read 1.00 on every row and prove nothing. What can be checked is that the window is still a run-creation value a mutator can move, which is what the mutator-effect audit presses it through.'
    },
    {
        id: 'hazard.magpie_thief',
        counter: 'magpieThefts',
        verdict: 'changed',
        generation: 261,
        note: 'Rules 98 census (2026-10-27): 0.004 x 0.00 with rule floors grown by depth. Rules 95 census (2026-10-26): 0.003 x 0.00 with Element pairs. Rules 93 census (2026-10-25): 0.002 x 0.00 on the forty-floor Descent. Rules 81 census (2026-10-22): 0.015 x 0.02 after the Keeper reseed. Rules 80 census (2026-10-21): 0.024 x 0.03 after the Masks reseed. Rules 75 census (2026-10-21): 0.022 x 0.02 after the boss-doors reseed. Rules 73 census (2026-10-21): 0.018 x 0.02 after the miss bank reseed. Rules 68 census (2026-10-18): 0.019 x 0.02 after the Miser\u2019s Purse reseed. Rules 66 census (2026-10-18): 0.021 x 0.02 after the reseed that brought the Curios. Looking-glass census (2026-10-17): 0.020 x 0.02 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 0.016 x 0.02 over the forty-run census (960 floors). Rules 65 census (2026-10-15): 0.021 x 0.03 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.021 x 0.02. Rules 62 census (2026-10-07): 0.025 x 0.04 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.008 x 0.01 after the rules-version reseed. Rules 55 census (2026-10-03): 0.013 x 0.01 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.017 x 0.02 after the elemental cast rules and deal reseed. Ladder carry census (2026-09-29): 0.017 x 0.02, once the whole chain ladder began crossing floors. Rules 51 census (2026-09-28): 0.025 x 0.03 with the starter bomb and rules-version reseed. Re-measured 2026-09-23 after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.029 x 0.03, a floor takes twice the turns, so the third miss of the run arrives while the bird\'s floor is still open. Before:Occupancy 0.008 across whole runs, banded rare, and until Gen 208 it had no counter at all and was not in the interaction graph - so the ledger claim to cover every system had never covered the one mechanic that takes finished work back off the player. The floor census reads it SILENT, true of 240 first floors and false of the game: the bird arrives on every third mismatch OF THE RUN, so a census that restarts every floor almost never reaches it. It is announced when it steals (Gen 113) and the graph now records that reader. Gen 260 took it from 0.013 to 0.008: the breather it rides deals two suits now, so the floor ends in fewer turns and the bird’s every-third-miss trigger lands on it less often. Still reachable and still banded by the run census, but the nest is the wrong floor for it now - a thief is not relief, and a pressure floor would give it more to take.'
    },
    {
        id: 'board.n_back_anchor',
        counter: 'anchorClaims',
        verdict: 'changed',
        generation: 261,
        present: ['resolveAnchorAfterMatch', 'anchorMarkedTileId', 'ANCHOR_BONUS_LINKS'],
        note: 'Rules 116 census (2026-11-30): 0.050 x 0.09 with one upgrade path. Rules 115 census (2026-11-30): 0.054 x 0.10 with the trait charges. Rules 114 census (2026-11-29): 0.042 x 0.08 with the relic pool seam. Rules 113 census (2026-11-29): 0.037 x 0.07 with the stop’s choices. Rules 111 census (2026-11-28): 0.054 x 0.08 with scarce gold. Rules 110 census (2026-11-28): 0.063 x 0.13 with the relic rework. Rules 109 census (2026-11-27): 0.050 x 0.08 with relics that decide the run. Rules 108 census (2026-11-09): 0.042 x 0.06 with the Turncoat retired. Rules 107 census (2026-10-30): 0.058 x 0.09 with the Colossus that reads the combo. Rules 106 census (2026-10-30): 0.063 x 0.12 with the combo that pays. Rules 105 census (2026-10-29): 0.054 x 0.07 with the crawl retired. Rules 103 census (2026-10-28): 0.058 x 0.10 with relics that awaken. Rules 100 census (2026-10-28): 0.058 x 0.13 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.054 x 0.10 with the Flurry. Rules 98 census (2026-10-27): 0.042 x 0.07 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.046 x 0.08 with Sequences. Rules 96 census (2026-10-26): 0.050 x 0.10 with Triples. Rules 95 census (2026-10-26): 0.058 x 0.12 with Element pairs. Rules 94 census (2026-10-25): 0.054 x 0.11 with the match rules. Rules 93 census (2026-10-25): 0.054 x 0.12 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.063 x 0.10 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.063 x 0.15 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.063 x 0.11 after each run took its own Gate. Rules 89 census (2026-10-24): 0.067 x 0.13 after the verb staircase. Rules 88 census (2026-10-24): 0.075 x 0.13 after the meteor-wall reseed. Rules 85 census (2026-10-22): 0.071 x 0.13 after the Spiral reseed. Rules 84 census (2026-10-22): 0.067 x 0.11 after the Sleepers reseed. Rules 83 census (2026-10-22): 0.075 x 0.10 after the Reprise reseed. Rules 82 census (2026-10-22): 0.071 x 0.11 after the Cartographer reseed. Rules 81 census (2026-10-22): 0.058 x 0.11 after the Keeper reseed. Rules 79 census (2026-10-21): 0.075 x 0.13 after the Carve reseed. Rules 78 census (2026-10-21): 0.079 x 0.12 after the complete Warden reseed. Rules 77 census (2026-10-21): 0.079 x 0.14 after the evolutions reseed. Rules 75 census (2026-10-21): 0.063 x 0.10 after the boss-doors reseed. Rules 74 census (2026-10-21): 0.071 x 0.15 after the Layers-apart reseed. Rules 72 census (2026-10-20): 0.067 x 0.12 after the Layers reseed. Rules 71 census (2026-10-20): 0.079 x 0.15 after the Fold reseed. Rules 70 census (2026-10-20): 0.067 x 0.10 after the Wanderers reseed. Rules 69 census (2026-10-19): 0.063 x 0.11 after the Still Bell reseed. Rules 67 census (2026-10-18): 0.075 x 0.12 after the reseed that brought the Storm Glass. Rules 66 census (2026-10-18): 0.071 x 0.11 after the reseed that brought the Curios. Rules 65 census (2026-10-15): 0.063 x 0.13 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.054 x 0.09. Rules 63 census (2026-10-09): 0.067 x 0.12 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.079 x 0.20 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.071 x 0.13 after the rules-version reseed. Rules 55 census (2026-10-03): 0.071 x 0.15 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.071 x 0.15 after the elemental cast rules and deal reseed. Combo carry census (2026-09-29): 0.071 x 0.15, after a miss began ending the combo. Rules 51 census (2026-09-28): 0.075 x 0.15 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.058 x 0.09 after the seeded opening and rules-version reseed. Gen 263. The n-back anchor named the pair just matched every second match - a pair already off the board - and the board tinted it only while face up in play, which a matched pair never is again: floor 5 carried a mutator nobody could see or use (the test hall found it). Now, after a match, the floor picks a fully face-down pair and marks one of its cards; matching that pair pays an extra chain link, and two other matches move the anchor on. Census 0.071 x 0.13 of floors: floor 5 of 12, on the floors where the reference player takes the marked pair before it moves.'
    },
    {
        id: 'board.lantern_light',
        counter: 'lanternLights',
        verdict: 'changed',
        generation: 261,
        present: ['resolveLanternLight', 'lantern_hall', 'LANTERN_MAX_LIT'],
        note: 'Rules 116 census (2026-11-30): 0.021 x 0.11 with one upgrade path. Rules 112 census (2026-11-29): 0.021 x 0.10 with the streak relics. Rules 110 census (2026-11-28): 0.021 x 0.11 with the relic rework. Rules 109 census (2026-11-27): 0.021 x 0.13 with relics that decide the run. Rules 107 census (2026-10-30): 0.021 x 0.11 with the Colossus that reads the combo. Rules 103 census (2026-10-28): 0.021 x 0.10 with relics that awaken. Rules 102 census (2026-10-28): 0.021 x 0.11 with fusions. Rules 101 census (2026-10-28): 0.021 x 0.10 with the build that pays. Rules 99 census (2026-10-27): 0.021 x 0.11 with the Flurry. Rules 98 census (2026-10-27): 0.021 x 0.12 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.021 x 0.11 with Sequences. Rules 96 census (2026-10-26): 0.021 x 0.10 with Triples. Rules 94 census (2026-10-25): 0.021 x 0.11 with the match rules. Rules 93 census (2026-10-25): 0.021 x 0.10 on the forty-floor Descent. Rules 91 census (2026-10-25): 0.083 x 0.65 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.083 x 0.59 after each run took its own Gate. Rules 89 census (2026-10-24): 0.083 x 0.65 after the verb staircase. Rules 88 census (2026-10-24): 0.083 x 0.67 after the meteor-wall reseed. Rules 87 census (2026-10-23): 0.083 x 0.68 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.083 x 0.70 after the learned-rule reseed. Rules 84 census (2026-10-22): 0.083 x 0.69 after the Sleepers reseed. Rules 83 census (2026-10-22): 0.083 x 0.65 after the Reprise reseed. Rules 81 census (2026-10-22): 0.083 x 0.69 after the Keeper reseed. Rules 80 census (2026-10-21): 0.083 x 0.68 after the Masks reseed. Rules 79 census (2026-10-21): 0.083 x 0.70 after the Carve reseed. Rules 78 census (2026-10-21): 0.083 x 0.68 after the complete Warden reseed. Rules 77 census (2026-10-21): 0.083 x 0.72 after the evolutions reseed. Rules 76 census (2026-10-21): 0.083 x 0.69 after the relic-slots reseed. Rules 75 census (2026-10-21): 0.083 x 0.65 after the boss-doors reseed. Rules 74 census (2026-10-21): 0.083 x 0.67 after the Layers-apart reseed. Rules 73 census (2026-10-21): 0.083 x 0.63 after the miss bank reseed. Rules 72 census (2026-10-20): 0.083 x 0.67 after the Layers reseed. Rules 71 census (2026-10-20): 0.083 x 0.66 after the Fold reseed. Rules 70 census (2026-10-20): 0.083 x 0.69 after the Wanderers reseed. Rules 69 census (2026-10-19): 0.083 x 0.68 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.083 x 0.69 after the Miser\u2019s Purse reseed. Rules 67 census (2026-10-18): 0.083 x 0.65 after the reseed that brought the Storm Glass. Rules 66 census (2026-10-18): 0.083 x 0.68 after the reseed that brought the Curios. Rules 65 census (2026-10-15): 0.083 x 0.67 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.083 x 0.68. Rules 63 census (2026-10-09): 0.083 x 0.70 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.083 x 0.71 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.083 x 0.70 after the rules-version reseed. Rules 55 census (2026-10-03): 0.083 x 0.67 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.083 x 0.64 after the elemental cast rules and deal reseed. Combo carry census (2026-09-29): 0.083 x 0.69, after a miss began ending the combo. Rules 51 census (2026-09-28): 0.083 x 0.67 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.083 x 0.66 after the seeded opening and rules-version reseed. Gen 263. Floor 10 was the second treasure gallery of the cycle, the same room as floor 3 with a different objective. It is the Lantern Hall now: every match lights up to three face-down cards touching the matched pair until the next flip. The reward-shaped dynamic beside the skittish hall and the restless floor: its clock is the player’s matches, and it makes where to match a choice, since a pair at the edge lights little and one in the unread middle the most. It is not a peek - its own field, so no objective or achievement that forbids peeking is tripped. Census 0.083 x 0.70 of floors: every floor 10 of the cycle, about eight lights a visit.'
    },
    {
        id: 'hazard.looking_glass',
        counter: 'lookingGlassTurns',
        verdict: 'changed',
        generation: 265,
        present: ['lookingGlassSwaps', 'lookingGlassTurnsOnMatch', 'mirror_hall', 'LOOKING_GLASS_EVERY_MATCHES'],
        note: 'Rules 116 census (2026-11-30): 0.042 x 0.09 with one upgrade path. Rules 112 census (2026-11-29): 0.042 x 0.08 with the streak relics. Rules 110 census (2026-11-28): 0.042 x 0.09 with the relic rework. Rules 108 census (2026-11-09): 0.042 x 0.08 with the Turncoat retired. Rules 106 census (2026-10-30): 0.042 x 0.09 with the combo that pays. Rules 103 census (2026-10-28): 0.042 x 0.08 with relics that awaken. Rules 102 census (2026-10-28): 0.042 x 0.09 with fusions. Rules 99 census (2026-10-27): 0.042 x 0.08 with the Flurry. Rules 97 census (2026-10-27): 0.042 x 0.09 with Sequences. Rules 94 census (2026-10-25): 0.042 x 0.08 with the match rules. Rules 93 census (2026-10-25): 0.042 x 0.09 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.042 x 0.08 after the omens began to grow with the runs played. Rules 90 census (2026-10-24): 0.042 x 0.09 after each run took its own Gate. Rules 87 census (2026-10-23): 0.042 x 0.10 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.042 x 0.09 after the learned-rule reseed. Rules 85 census (2026-10-22): 0.042 x 0.10 after the Spiral reseed. Rules 84 census (2026-10-22): 0.042 x 0.11 after the Sleepers reseed. Rules 81 census (2026-10-22): 0.042 x 0.10 after the Keeper reseed. Rules 80 census (2026-10-21): 0.042 x 0.09 after the Masks reseed. Rules 79 census (2026-10-21): 0.042 x 0.10 after the Carve reseed. Rules 77 census (2026-10-21): 0.042 x 0.11 after the evolutions reseed. Rules 74 census (2026-10-21): 0.042 x 0.10 after the Layers-apart reseed. Rules 72 census (2026-10-20): 0.042 x 0.09 after the Layers reseed. Rules 67 census (2026-10-18): 0.042 x 0.10 after the reseed that brought the Storm Glass. The looking glass (2026-10-17). Every mover in the game made knowledge go stale: the restless floor moves cards the player may never have seen, the skittish hall nudges the two just missed, the magpie puts a cleared pair back. This one keeps every fact true and transforms all of them at once: on every third match of the floor the board turns over in a mirror across its long side (left to right on a wide board, top to bottom on a tall one), each card trading places with its reflection. Pinned cards and the pair just matched stay. Its clock is the player\u2019s matches, so they always know when it is coming. It opens the floor-9 boss rotation as the Looking-Glass Hall, taking the turn of the spotlight hunt, which floor 12 already is every cycle. Census 0.042 x 0.09 of floors: floor 9 of the first cycle, about two turns of the glass a visit.'
    },
    {
        id: 'board.combo_heat_perks',
        counter: 'heatPerkTurns',
        verdict: 'changed',
        generation: 264,
        present: ['comboHeatPerks', 'runComboHeatPerks', 'COMBO_HEAT_PERKS', 'heatPerkTurnsThisFloor'],
        note: 'Rules 116 census (2026-11-30): 0.463 x 1.16 with one upgrade path. Rules 115 census (2026-11-30): 0.458 x 1.19 with the trait charges. Rules 114 census (2026-11-29): 0.408 x 1.07 with the relic pool seam. Rules 113 census (2026-11-29): 0.412 x 1.02 with the stop’s choices. Rules 112 census (2026-11-29): 0.433 x 1.14 with the streak relics. Rules 111 census (2026-11-28): 0.446 x 1.06 with scarce gold. Rules 110 census (2026-11-28): 0.400 x 1.01 with the relic rework. Rules 109 census (2026-11-27): 0.442 x 1.18 with relics that decide the run. Rules 108 census (2026-11-09): 0.404 x 1.06 with the Turncoat retired. Rules 107 census (2026-10-30): 0.404 x 1.04 with the Colossus that reads the combo. Rules 106 census (2026-10-30): 0.429 x 1.07 with the combo that pays. Rules 105 census (2026-10-29): 0.433 x 1.04 with the crawl retired. Rules 103 census (2026-10-28): 0.500 x 1.30 with relics that awaken. Rules 102 census (2026-10-28): 0.421 x 1.14 with fusions. Rules 101 census (2026-10-28): 0.442 x 1.20 with the build that pays. Rules 100 census (2026-10-28): 0.367 x 1.03 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.388 x 0.97 with the Flurry. Rules 98 census (2026-10-27): 0.400 x 0.90 with rule floors grown by depth. Rules 96 census (2026-10-26): 0.404 x 1.10 with Triples. Rules 95 census (2026-10-26): 0.371 x 0.88 with Element pairs. Rules 94 census (2026-10-25): 0.463 x 1.25 with the match rules. Rules 92 census (2026-10-25): 0.442 x 1.24 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.433 x 1.09 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.396 x 0.84 after each run took its own Gate. Rules 89 census (2026-10-24): 0.408 x 1.06 after the verb staircase. Rules 88 census (2026-10-24): 0.421 x 1.12 after the meteor-wall reseed. Rules 87 census (2026-10-23): 0.383 x 1.08 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.421 x 0.99 after the learned-rule reseed. Rules 85 census (2026-10-22): 0.408 x 1.02 after the Spiral reseed. Rules 84 census (2026-10-22): 0.404 x 1.00 after the Sleepers reseed. Rules 83 census (2026-10-22): 0.442 x 1.09 after the Reprise reseed. Rules 82 census (2026-10-22): 0.463 x 1.24 after the Cartographer reseed. Rules 81 census (2026-10-22): 0.467 x 1.22 after the Keeper reseed. Rules 80 census (2026-10-21): 0.404 x 0.99 after the Masks reseed. Rules 79 census (2026-10-21): 0.429 x 1.16 after the Carve reseed. Rules 78 census (2026-10-21): 0.425 x 0.99 after the complete Warden reseed. Rules 77 census (2026-10-21): 0.454 x 1.21 after the evolutions reseed. Rules 76 census (2026-10-21): 0.396 x 1.04 after the relic-slots reseed. Rules 75 census (2026-10-21): 0.500 x 1.20 after the boss-doors reseed. Rules 74 census (2026-10-21): 0.421 x 1.00 after the Layers-apart reseed. Rules 73 census (2026-10-21): 0.429 x 0.98 after the miss bank reseed. Rules 72 census (2026-10-20): 0.396 x 1.07 after the Layers reseed. Rules 71 census (2026-10-20): 0.417 x 1.02 after the Fold reseed. Rules 70 census (2026-10-20): 0.408 x 1.04 after the Wanderers reseed. Rules 69 census (2026-10-19): 0.379 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.417 x 0.99 after the Miser\u2019s Purse reseed. Rules 67 census (2026-10-18): 0.408 x 1.02 after the reseed that brought the Storm Glass. Rules 66 census (2026-10-18): 0.408 x 1.06 after the reseed that brought the Curios. Looking-glass census (2026-10-17): 0.404 x 1.02 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 0.404 x 1.03 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.400 x 1.07. Rules 63 census (2026-10-09): 0.408 x 1.17 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.421 x 1.16 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.479 x 1.25 after the rules-version reseed. Rules 55 census (2026-10-03): 0.421 x 1.05 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.438 x 1.19 after the elemental cast rules and deal reseed. Heat perks census (2026-09-30): 0.412 x 1.10, with the combo’s afterglow and wider pop on the reference player’s hot floors. Heat perks (2026-09-30). Until now the combo heat was presentation only, and the combo study said so on purpose. The owner overrode it: the hot player gets a different board, the way NBA Jam, Peggle and the pool tables do it. From Hot every match lights face-down cards beside it until the next flip (one, two at Blazing, three from Inferno - the lantern on a shorter wick); from Blazing a break may take one pair over its rung cap; from Inferno the first wave walks a step further. Measured first (yarn sim:pop-share, perfect player): matched share of a floor 0.38 before the perks, 0.34 with them, biggest break 0.34 to 0.38 of the board; a second pair at Legendary read 0.33 and 0.41 and was cut. The heat carried into the turn is what counts. No perk touches the miss bank: a run stays as punishing at Legendary as at cold, so the combo has more to lose for having burned. Counted by matches resolved with any perk on; the reference player never misses, so the census reads it on most floors past the first.'
    },
    {
        id: 'hazard.void_spew',
        verdict: 'changed',
        generation: 264,
        present: ['resolveVoidSpew', 'voidSpewPairs', 'VOID_SPEW_FROM', 'voidSpewsThisFloor'],
        note: 'The void spews (2026-10-01). The black hole had been the room only: a great combo died and the dungeon plate turned to the void while the board went on as before. The owner asked for it to spawn new cards and reshuffle the entire board. A miss that kills a combo of Inferno or better now lays brand-new pairs - fresh pair keys, faces the floor has not shown - into the cells of pairs already cleared (one, plus one for every ten links over sixteen, three at most; pop casualties first), and then every face-down card on the board trades places, pinned ones included. Every card glides to its new cell. No census row (the floor census never reaches Inferno); the soak requires a spew.'
    },
    {
        id: 'board.turncoat_pair',
        verdict: 'changed',
        generation: 265,
        present: ['dealOddCards', 'resolveOddCardTurn', 'turncoatNextSuit', 'turncoatTurnsThisFloor', 'OddCardLegend'],
        note: 'Retired from rules 108 (2026-11-09): the owner found it really confusing, so no new run deals one; a run begun before keeps it, and every rule that reads one stays for that run. The Turncoat (2026-10-07), rules 62, dealt beside the Colossus when the owner asked for varying card types. A pair whose element turns every turn, match or miss, both halves together. Five traits were cut for being rules held in the head; this one is read off the board: the back is the element it is, the corner is already turned to the one it will be. It turns only to elements another standing pair holds, counts as what it is when matched (for the pop, a cast and a Colossus), and holds still while the realm has hold of it, which the soak found: a card that turned under vines became a grove card in vines, a thing no rule makes. A bomb takes its mark with it. The soak counts floors dealt one and turns, and holds three invariants over it; the turncoat room walks a miss, a match, a peek and its own match.'
    },
    {
        id: 'findable.hourglass_pair',
        verdict: 'changed',
        generation: 265,
        present: ['dealOddCards', 'resolveOddCardTurn', 'HOURGLASS_GOLD', 'hourglassesCaughtThisRun', 'hourglassLegend'],
        note: 'The Hourglass (2026-10-07), rules 62. A pair with a prize and turns of sand on its back: matched or burst before the sand runs out it pays gold and score, after that it is a plain pair. Running out takes the prize and nothing else, so it asks which pair to go for first and never punishes the one who does not. The soak found that a bombed Hourglass kept its mark and would have paid on the next turn; a bomb takes no score, so it now takes the mark. Two hall rooms walk the catch and the run-out, and the soak requires both to happen.'
    },
    {
        id: 'hazard.colossus',
        verdict: 'changed',
        generation: 265,
        present: ['raiseColossus', 'resolveColossusTurn', 'COLOSSUS_CHIPS_PER_HIT', 'colossusHitsThisFloor', 'ColossusCard', 'COLOSSUS_FIXED_FROM', 'COLOSSUS_BREAK_PAIRS', 'ColossusStone', 'comboColossusBlows'],
        note: 'Rules 107 (2026-10-30): a hit landed with the combo at Fever lands twice (`comboColossusBlows`); the boss reads the combo the player built. Rules 63 (2026-10-09): the Colossus stands on the board, two cells by two at the head of the grid (ColossusStone), shows one element all fight long that the floor holds enough pairs of, takes a hit only from a turn that takes a pair of it (no chips), cracks as it is hit, and out of turns breaks into two face-down pairs of its own element; the rules-62 turning Colossus is kept for runs dealt under it. The soak checks the break (pairs of its element, face down). The Colossus (2026-10-07), rules 62. The owner asked for bigger boss cards that need matches of the element they currently are, switch element every turn, and split into more cards when not matched in time, all of it fair. A boss floor was a tag and a multiplier; now a great card stands over it. It turns through the elements the floor\u2019s deck holds in an order fixed at the deal and shown whole, takes a hit from a pair of the element it shows (the pop\u2019s pairs count), and a chip from any other pair, two chips to a hit: without the chip, taking every pair you know spends the pairs the fight needs and the boss becomes unbeatable without the player seeing why. Two to four hits by floor size, twice that and two turns to do it. Out of turns it splits once into a pair per hit left, two at most, dealt into cleared cells and shown face up until the next flip. Felled, it pays score and gold. It is not on the grid (cells are indices and the grid reflows) and never holds the floor open. No census row (the census has no boss floors with a realm deck); the soak requires a fall and a split.'
    },
    {
        id: 'power.ignition_zone',
        verdict: 'changed',
        generation: 264,
        present: ['igniteZone', 'zoneFlipTile', 'resolveZone', 'ZONE_BONUS_PER_PAIR_SQUARED', 'zonesThisRun'],
        note: 'The Zone (2026-09-30), the new concept the combo study asked for after its twelfth round: Tetris Effect stops time and lets the player break a base rule; Guitar Hero earns the power on the streak and lets the player spend it. Here the base rule is that a turn is two cards. At Inferno or better, on a clean board, the player may ignite: the combo burns to zero and the Zone opens for three pairs (four at Legendary, one more per ascension, six at most, never more than the pairs still hidden). Cards turned inside it stay up and nothing resolves; the last allowed card, or the player, ends it. The resolve plays what is face up through the game\u2019s own turns: every complete pair first, so the chain climbs and the pop widens through them, then the leftovers as misses two at a time at full price from the bank, and a lone leftover for nothing. A bonus of 100 x matched squared on top. Never safer: the combo is the entry fee and a bad Zone costs the misses the same cards would have cost. No census row (no census player ignites); the soak is the proof.'
    },
    {
        id: 'board.element_groups',
        verdict: 'changed',
        generation: 267,
        present: ['castElement', 'cardsWithinReach', 'ELEMENT_CAST_KIND', 'ELEMENT_HOLD_CAP_GROUP', 'elementCastsThisFloor'],
        note: 'Rules 57 living elements (2026-10-03). Every match casts and changes persistent ground. Fire cleanses and ignites even during calm; Steam or Thaw quenches it. Water carries and nurtures; Frost freezes vulnerable blocks; Grove binds them with vines and harvest seeds. Holds block turning, preserve whole cohorts of at least two pairs, and leave a free pair. Existing cohorts take priority; cuts, bombs and expiry release incomplete cohorts. Combo, resonance, popped pairs and multiplier strengthen reach, block budgets, ice duration and blooming vines. Every cast retains a final result and blocked reasons. Bounded particles, static flames, ice and cross-card vines remain distinct from the optional combo pops. See docs/gameplay/living-elements.md. No census row: realm-free census floors.'
    },
    {
        id: 'board.realm_sway',
        verdict: 'changed',
        generation: 266,
        present: ['swayAfterTurn', 'swayTip', 'leadingSway', 'REALM_SWAY_TIP', 'SUIT_REALM', 'realmTipsThisFloor'],
        note: 'The sway (2026-10-01): the owner asked for the cards to change the world, not only the world the cards. Each suit belongs to a realm (ember to the Cinder Deep, tide to the Drowned Vault, moss to the Overgrown Crypt, bone to the Frozen Reach). Every pair matched of a suit whose realm the floor is not in, pops included, leans the world toward it; the lean carries between floors with the combo and a miss wipes it. At five pairs of one suit the floor tips into that realm with the omen\u2019s reaction, keeping its severity, at most once a floor; unlike an omen it clears nothing and pays nothing. Measured before it was built: a per-floor count tipped 15% of floors at 82% of the way through, too late to matter; carried with the combo, at five, careful play tipped 21% of realm floors, average 7%, sloppy none, around turn three. The storm has no suit: a floor can be tipped out of it, never into it. The realm chip counts the lean and the leaning suit\u2019s backs take on the coming realm.'
    },
    {
        id: 'board.realm_weather',
        verdict: 'changed',
        generation: 265,
        present: ['resolveRealmTurn', 'releaseRealmHoldsIfStuck', 'isTileFlipBlocked', 'WILDFIRE_FUSE', 'FROSTBITE_TURNS', 'isRealmPeak', 'BLOOM_CUT_GOLD', 'resolveRealmBacklash', 'SCALD_FUSE'],
        note: 'Realms (2026-09-30). The owner asked for environments to be a prominent factor that changes how a floor plays, not how it looks. Every floor is in one of five realms, and each has weather on a clock the player winds: a blizzard slides a row with the wind and snows the backs over (the suit is the one thing a back tells you, and the snow takes it), wildfire lights a card on a three-turn fuse that burns a gold and spreads if it runs out, the tide runs a column down a step, lightning swaps two cards and leaves them lit, vines hold cards so they cannot be turned. The realm also answers the player: a miss in the frost freezes both cards for two turns, a match beside vines cuts them for gold, a burning card matched in time is doused for gold. A guard after every turn and every bomb frees the ice and the vines if they would leave no pair that can be turned. Every third weather of a floor is the realm\u2019s peak (2026-10-01): a whiteout snows over every back, a firestorm spreads every fire at once, a spring tide runs two columns, a thunderclap lights a whole row (the one peak that pays in sight), and the grove blooms, each bloom worth three gold to cut. A raging realm strikes back at a miss (2026-10-01): the ember scalds both cards on a two-turn fuse, the tide drags each a cell down its column, the storm throws each across the board unlit, the grove snares both in vines. No census row: the census builds realm-free floors to measure the pair curve; the soak requires every answer and a peak to happen and checks the guard on every action.'
    },
    {
        id: 'board.element_alchemy',
        verdict: 'changed',
        generation: 268,
        present: ['elementAlchemy', 'elementLands', 'ELEMENT_NEUTRALIZES', 'CHARGES_PER_GOLD', 'tileCharge', 'chargeKin', 'elementEmpoweredThisFloor', 'elementNeutralizedThisFloor', 'ElementCardBack'],
        note: 'Elemental alchemy (2026-10-01), which retired the omen cards. The owner: the cards with the effect in the top right should not be added any more; every card is elemental now by its group; find a way to tell what a card is without icons, make the cards literally out of water, fire, ice and growth; and give them immunities, or have them neutralized or empowered by an element trying to hit them, an alchemy, a living world. So no pair carries an omen sigil, the sway alone turns a realm (a tip now counts as the reaction), and every back is painted as its element (char and molten veins, a caustic web, faceted ice, moss and leaves) with the rune carved low. Wherever an element would act on a face-down card (frostbite, a raging backlash, a matched group\u2019s cast, every weather) the card answers first: its own element it drinks and is empowered (it glows, and pays a gold when matched); the element its own puts out (water puts out fire, fire melts frost, frost kills growth, roots hold against water) does nothing; the other two land. A hold spent on an immune card holds nothing. Every test-hall realm room was re-dealt in cards its element lands on, and two rooms walk kin and counter. Measured with the soak, 60 seeds a player: the average player went from 8.7 floors a run to 9.5 on the immunities alone and 10.2 with the empowered gold (gold earned 5404 to 7083); the careful player stayed near 27 and the sloppy one near 2.3. A softening the owner asked for, recorded here so it can be weighed.'
    },
    {
        id: 'board.element_resonance',
        verdict: 'changed',
        generation: 269,
        present: ['resonanceAfterMatch', 'resonanceAfterMiss', 'resonanceTier', 'STREAK_PRIMED', 'ELEMENT_REACTIONS', 'resolveElementReaction', 'reactionPotency', 'elementResonance', 'elementStreak', 'realmStillTurns', 'attunementGoldBonus', 'realmBacklashRuns', 'deepenFloorDeck', 'ElementResonanceStrip', 'elementPopSpec', 'resolveReactionBurst'],
        note: 'Resonance, reactions and depth (2026-10-02). The owner: expand the elemental system, make the elements infinitely stacking - keep picking the same zone or element and it should stack without end - have the cards show their type through the particle system, and make the alchemy combinations matter; theorycraft it first. The theory is in docs/REALMS.md. Three numbers lost their caps: every pair matched of an element is a stack of its resonance for the run (score on its matches, a step of cast reach a tier at 2, 6, 12, 20 ... stacks), a card’s charge is a count and a cast charges its own kind a step short of its reach, and attunement is the realm’s depth: a level a clear, two a clean one, every other realm fading by one, with gold that keeps climbing, the realm’s element taking over a pair of the floor a level, and the realm striking back at misses from wild at depth three and calm at six. Alchemy got a body: two matches of one element in a row prime the streak, and a different element matched next spends it as one of six reactions - Steam lights cards, Blaze burns every vine for gold, Thaw frees all ice for score, Freeze-over holds the floor still, Flood feeds both elements, Frostbloom charges the cards nearest. Measured with the soak, 60 seeds a player, before and after: careful 27.0 floors a run to 28.5 and 15.6 gold a floor to 19.5, average 10.2 to 10.0 and 11.6 to 12.8, sloppy 2.4 to 2.5; a first cut that counted the streak in pairs reacted on 42% of turns and paid two and a half times the gold, so the streak counts turns, a charge pays a gold in four and the deep gold step is a twentieth. No census row: realm-free census floors. Then the owner said what was meant: the reactions should be the chain reaction, not sit beside it. So on a realm floor a plain match takes its own pair and nothing pops, and a reaction bursts the nearest pairs of the two elements that met, as many of each as its potency (elementPopSpec, resolveReactionBurst); a run with no realm keeps the contact pop. Measured: the old contact rule under a reaction popped nothing 42% of the time, so the burst takes the nearest pairs; careful 28.5 floors to 30.8, average 10.0 to 11.2, sloppy 2.5 to 1.7.'
    },
    {
        id: 'economy.realm_travel',
        verdict: 'changed',
        generation: 265,
        present: ['rollRealmDoors', 'chooseRealmDoor', 'nextFloorRealmDoor', 'realmClearGold', 'REALM_SEVERITIES', 'CONFLUENCE_GOLD_MULTIPLIER', 'realmCarryoverAtClear', 'applyRealmChill', 'applyRealmSmokeToStudy'],
        note: 'Realm travel (2026-09-30), the Shape of Dreams paths the owner asked for. Every floor clear offers three doors - three realms, one calm, one wild, one raging - after the beat and after the store on a store floor. Calm weather comes a turn later and pays the base gold; raging comes a turn sooner, takes two cards a time, and pays half again at the clear. A run opens in a seeded calm realm. Consequences carry (2026-10-01): every fire that burnt out leaves smoke that cuts the next floor\u2019s study twelve per cent (up to three), a floor that froze four cards sends a chill that holds at least two complete pairs on the next, and a realm floor cleared clean by its own measure (no frostbite, no burnout, within par, two vines cut) attunes the player to that realm, a quarter more gold on its clears per level, up to three - so the route is a build. From the fourth floor about one clear in three turns its wild door into a confluence: two realms at once, their weather by turns, both answering the player, double gold. A shared table takes the first door without stopping. The scene, the snow, the embers and the combo\u2019s stamps follow the realm the floor is in, so the place is felt as well as played.'
    },
    {
        id: 'hazard.skittish_cards',
        counter: 'skittishFlinches',
        verdict: 'changed',
        generation: 261,
        present: ['resolveSkittishFlinch', 'skittish_hall'],
        gone: ['parasite_tithe'],
        note: 'Rules 116 census (2026-11-30): 0.042 x 0.09 with one upgrade path. Rules 115 census (2026-11-30): 0.046 x 0.08 with the trait charges. Rules 114 census (2026-11-29): 0.046 x 0.11 with the relic pool seam. Rules 113 census (2026-11-29): 0.033 x 0.10 with the stop’s choices. Rules 111 census (2026-11-28): 0.042 x 0.08 with scarce gold. Rules 110 census (2026-11-28): 0.042 x 0.09 with the relic rework. Rules 109 census (2026-11-27): 0.025 x 0.05 with relics that decide the run. Rules 108 census (2026-11-09): 0.042 x 0.07 with the Turncoat retired. Rules 107 census (2026-10-30): 0.037 x 0.07 with the Colossus that reads the combo. Rules 106 census (2026-10-30): 0.042 x 0.11 with the combo that pays. Rules 105 census (2026-10-29): 0.029 x 0.07 with the crawl retired. Rules 103 census (2026-10-28): 0.037 x 0.06 with relics that awaken. Rules 102 census (2026-10-28): 0.037 x 0.07 with fusions. Rules 101 census (2026-10-28): 0.042 x 0.09 with the build that pays. Rules 99 census (2026-10-27): 0.046 x 0.10 with the Flurry. Rules 98 census (2026-10-27): 0.042 x 0.08 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.042 x 0.11 with Sequences. Rules 96 census (2026-10-26): 0.033 x 0.07 with Triples. Rules 95 census (2026-10-26): 0.050 x 0.11 with Element pairs. Rules 94 census (2026-10-25): 0.037 x 0.08 with the match rules. Rules 93 census (2026-10-25): 0.037 x 0.10 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.050 x 0.08 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.037 x 0.05 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.046 x 0.13 after each run took its own Gate. Rules 89 census (2026-10-24): 0.054 x 0.15 after the verb staircase. Rules 88 census (2026-10-24): 0.071 x 0.19 after the meteor-wall reseed. Rules 87 census (2026-10-23): 0.067 x 0.13 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.063 x 0.17 after the learned-rule reseed. Rules 85 census (2026-10-22): 0.063 x 0.12 after the Spiral reseed. Rules 84 census (2026-10-22): 0.071 x 0.21 after the Sleepers reseed. Rules 83 census (2026-10-22): 0.075 x 0.16 after the Reprise reseed. Rules 82 census (2026-10-22): 0.054 x 0.09 after the Cartographer reseed. Rules 81 census (2026-10-22): 0.050 x 0.11 after the Keeper reseed. Rules 80 census (2026-10-21): 0.063 x 0.13 after the Masks reseed. Rules 79 census (2026-10-21): 0.071 x 0.16 after the Carve reseed. Rules 78 census (2026-10-21): 0.075 x 0.15 after the complete Warden reseed. Rules 77 census (2026-10-21): 0.071 x 0.15 after the evolutions reseed. Rules 76 census (2026-10-21): 0.075 x 0.17 after the relic-slots reseed. Rules 75 census (2026-10-21): 0.050 x 0.09 after the boss-doors reseed. Rules 74 census (2026-10-21): 0.054 x 0.10 after the Layers-apart reseed. Rules 73 census (2026-10-21): 0.050 x 0.08 after the miss bank reseed. Rules 72 census (2026-10-20): 0.058 x 0.15 after the Layers reseed. Rules 71 census (2026-10-20): 0.058 x 0.10 after the Fold reseed. Rules 70 census (2026-10-20): 0.067 x 0.15 after the Wanderers reseed. Rules 69 census (2026-10-19): 0.063 x 0.17 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.071 x 0.16 after the Miser\u2019s Purse reseed. Rules 67 census (2026-10-18): 0.079 x 0.17 after the reseed that brought the Storm Glass. Rules 66 census (2026-10-18): 0.058 x 0.14 after the reseed that brought the Curios. Rules 65 census (2026-10-15): 0.067 x 0.17 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.063 x 0.12. Rules 63 census (2026-10-09): 0.067 x 0.13 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.067 x 0.18 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.058 x 0.13 after the rules-version reseed. Rules 55 census (2026-10-03): 0.063 x 0.15 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.063 x 0.13 after the elemental cast rules and deal reseed. Rules 51 census (2026-09-28): 0.054 x 0.11 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.063 x 0.13 after the seeded opening and rules-version reseed. Gen 263. Floor 11 carried distraction_channel, whose only effect with its HUD off (the default) was a flat four points off every match, under a hint about a channel hissing over the study window that nobody saw; and its encounter copy was the anchor floor’s, about a pair it never asked for. Skittish cards took the slot: on every miss, each of the two cards the miss showed trades places with one face-down neighbour. The clock is the player’s own misses, it moves exactly the facts the miss revealed, and only one step, so the damage is to where a card is rather than whether it is known. Pinned cards never move. Census 0.063 x 0.14 of floors: floor 11 of 12, on the floors where the reference player misses at all.'
    },
    {
        id: 'hazard.restless_floor',
        counter: 'restlessDrifts',
        verdict: 'changed',
        generation: 261,
        gone: ['category_letters'],
        present: ['resolveRestlessDrift'],
        note: 'Rules 116 census (2026-11-30): 0.087 x 0.28 with one upgrade path. Rules 115 census (2026-11-30): 0.087 x 0.26 with the trait charges. Rules 114 census (2026-11-29): 0.087 x 0.28 with the relic pool seam. Rules 113 census (2026-11-29): 0.087 x 0.30 with the stop’s choices. Rules 112 census (2026-11-29): 0.087 x 0.29 with the streak relics. Rules 111 census (2026-11-28): 0.087 x 0.26 with scarce gold. Rules 110 census (2026-11-28): 0.087 x 0.27 with the relic rework. Rules 109 census (2026-11-27): 0.087 x 0.26 with relics that decide the run. Rules 107 census (2026-10-30): 0.087 x 0.25 with the Colossus that reads the combo. Rules 105 census (2026-10-29): 0.087 x 0.28 with the crawl retired. Rules 103 census (2026-10-28): 0.087 x 0.27 with relics that awaken. Rules 102 census (2026-10-28): 0.087 x 0.29 with fusions. Rules 99 census (2026-10-27): 0.087 x 0.26 with the Flurry. Rules 98 census (2026-10-27): 0.087 x 0.28 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.087 x 0.27 with Sequences. Rules 96 census (2026-10-26): 0.087 x 0.28 with Triples. Rules 95 census (2026-10-26): 0.087 x 0.27 with Element pairs. Rules 94 census (2026-10-25): 0.087 x 0.25 with the match rules. Rules 93 census (2026-10-25): 0.087 x 0.27 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.075 x 0.20 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.075 x 0.19 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.075 x 0.22 after each run took its own Gate. Rules 89 census (2026-10-24): 0.083 x 0.24 after the verb staircase. Rules 88 census (2026-10-24): 0.083 x 0.23 after the meteor-wall reseed. Rules 87 census (2026-10-23): 0.083 x 0.24 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.083 x 0.25 after the learned-rule reseed. Rules 85 census (2026-10-22): 0.083 x 0.23 after the Spiral reseed. Rules 83 census (2026-10-22): 0.083 x 0.25 after the Reprise reseed. Rules 82 census (2026-10-22): 0.083 x 0.23 after the Cartographer reseed. Rules 81 census (2026-10-22): 0.083 x 0.27 after the Keeper reseed. Descent census (2026-10-19, floor 24 an act boss): 0.125. Rules 69 census (2026-10-19): 0.083 x 0.25 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.083 x 0.24 after the Miser\u2019s Purse reseed. Rules 67 census (2026-10-18): 0.083 x 0.25 after the reseed that brought the Storm Glass. Rules 64 census (2026-10-14): 0.083 x 0.24. Rules 63 census (2026-10-09): 0.083 x 0.24 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.083 x 0.25 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.083 x 0.24 after the rules-version reseed. Rules 55 census (2026-10-03): 0.083 x 0.24 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.083 x 0.23 after the elemental cast rules and deal reseed. Rules 51 census (2026-09-28): 0.083 x 0.23 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.083 x 0.27 after the seeded opening and rules-version reseed. Gen 262. Floor 8 carried category_letters, a symbol-band swap at generation; faces have been illustrations since the raster deck, so the band never reached a face and the mutator did nothing a player could see - the effect audit passed it only because it read the symbol string. It is gone. The restless floor took the slot: the one mutator that iterates while the floor is played, trading hidden cards\' cells every third resolved turn and moving one more pair per drift up to three. Census 0.083 x 0.23 of floors (floor 8 of 12, and only when the reference player takes three turns on it), so it is reachable and banded rare; the announcement names how many pairs moved and never where.'
    },
    {
        id: 'safety.softlock_fairness',
        verdict: 'confirmed',
        generation: 261,
        present: ['runSoftlockSeedGate'],
        note: 'A guarantee rather than an occurrence, so its gate is the softlock seed sweep - 0 issue floors across the endless health check - not an occupancy row. Re-run at Gen 261 against the par Gens 220 and 259 set and the palette Gen 260 dealt: 430 of 430 playable floors and 0 fairness issues on every seed in the sweep, which is the first time this has been checked since par stopped being one rate for every palette.'
    },
    {
        id: 'findable.score_glint',
        verdict: 'changed',
        generation: 261,
        gone: ['destroyText', 'forfeited by destroying the carrier'],
        note: 'Its reward row carried a field saying Destroy forfeits the score. Replaced with the rule that is true: a break which takes the carrier spills the glint and pays it. Gen 213 found the same dead promise a second time in the economy row for findable pickups and repointed it; Gen 214 found that row had no reader at all and removed it, so the rule now lives in one place rather than two.'
    },
    {
        id: 'findable.meteor_shard',
        verdict: 'changed',
        generation: 268,
        present: ['meteor_shard', 'meteorCharges', 'itemDropsBetween'],
        note: 'The meteor shard (2026-10-08): a pickup pair that grants a meteor. Its face-down carrier no longer wears a corner diamond or an orange ring (player-visible-board.ts strips pickup identity off face-down cards: the owner, the dots on the bottom right gave pairs away), and claiming it is an item drop, rare, rather than a stamp gone in under a second.'
    },
    {
        id: 'inventory.relic_evolutions',
        verdict: 'changed',
        generation: 281,
        present: ['availableEvolutions', 'applyEvolution', 'misersVaultCatches', 'footprintTurns', 'KEYSTONE_HEART_PAIRS', 'campUpgradeIdsFor'],
        counter: 'deep.evolutions',
        note: 'Rules 115 census (2026-11-30): 0.103 x 0.10 with the trait charges. Rules 114 census (2026-11-30): 0.058 x 0.06 with the relic pool. Rules 114 census (2026-11-30): 0.024 x 0.02 with the risk relics ready (the shelves draw them). Rules 114 census (2026-11-29): 0.076 x 0.08 with the relic pool seam. Rules 113 census (2026-11-29): 0.139 x 0.14 with the stop’s choices. Rules 112 census (2026-11-29): 0.047 x 0.05 with the streak relics. Rules 111 census (2026-11-28): 0.036 x 0.04 with scarce gold. Rules 111 census (2026-11-28): 0.000 x 0.00 with scarce gold. Rules 109 census (2026-11-27): 0.013 x 0.01 with relics that decide the run. Rules 100 census (2026-10-28): 0.025 with the stop and relics that grow. Rules 93 census (2026-10-25): 0.232 on the forty-floor Descent. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.303 of a run’s floors. Relic evolutions (2026-10-21, DGE-014, rules 77): two relics at rank 3 plus the act boss\u2019s blueprint evolve at camp, once, for thirty gold; the camp buys one before anything else and one it cannot pay for is gone for the run. The Tallow Candle became a fourth ranked camp upgrade (four of the six recipes need it at rank 3), which makes the four relic slots bind. Live: Lantern of Recall, Miser\u2019s Vault, Cartographer\u2019s Thread, Keystone Heart; Unmasking Glass and Echo Chamber wait for Masks and Echo.'
    },
    {
        id: 'inventory.rarity_ranks',
        verdict: 'changed',
        generation: 295,
        present: ['RARITY_RANKS_FROM', 'RANKED_RELIC_IDS', 'offerRank', 'rankedOfferListedPrice', 'drawStopShelfRanked', 'rollStopOfferRanks', 'stopOfferRanks'],
        note: 'Rules 116 (2026-11-30, ST-6): one upgrade path a player can name. Long Look, Deep Pockets, Gilded Chain and the Tallow Candle no longer sell ranks: each sits in its own rarity bucket of the shelf draw and shares one place in each other bucket (so the rare relics keep their share), and is offered at the rank of the bucket it came from (common 1, uncommon 2, rare 3), priced at what that rank cost on its own, and held at that rank to the end of the run. A held relic is never shelved, so no rank is bought again; a set-aside relic keeps its rarity. Evolutions stay (the chasing soak player reached one in a third to a half of careful runs at rules 115) and ask for two ingredients found uncommon or rarer; at rules 116 that chaser reaches one in 7-9% of careful runs and the planned buyers in none, an owner call. The soak holds every ranked purchase to its offer and every held rank still.'
    },
    {
        id: 'progression.boss_reward',
        verdict: 'changed',
        generation: 280,
        present: ['offersBossDoors', 'applyBossReward', 'BLUEPRINT_ORDER', 'bossDoorRewardLine'],
        counter: 'deep.bossRewards',
        note: 'Rules 93 census (2026-10-25): 0.045 on the forty-floor Descent. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.032 of a run’s floors. Boss rewards by the door (2026-10-21, DGE-026, rules 75): doors were retired between floors, so they return on one clear only, the one before an act boss: calm pays the clear, wild twelve gold, raging the next blueprint in order (a later boss beaten first still drops the first). The owner asked for what retention research favours; autonomy predicts replay most strongly, and Dead Cells throttles boss blueprints by the tier the player opts into. Blueprints are kept on the run for DGE-014.'
    },
    {
        id: 'board.layers',
        verdict: 'changed',
        generation: 279,
        present: ['dealLayers', 'promoteBeneath', 'promoteRunBeneath', 'allBoardCards', 'LAYERS_COVER'],
        counter: 'deep.layerFloors',
        note: 'Rules 93 census (2026-10-25): 0.127 on the forty-floor Descent. Rules 90 census (2026-10-24): 0.176 after each run took its own Gate. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.167 of a run’s floors. Layers (2026-10-20, DGE-017, rules 72): the Deep\u2019s floors (not its boss, not a Fold) hide a second deck under two cells in five, its own pairs in two elements, fresh faces, never shown at the study window. A card rises face down, with the id it was dealt, when the card above leaves its cell: after every turn and after the bomb, the meteor, the Crucible, the release and the shuffles. A held cell waits for the release. When no whole pair is face down on the grid while cards wait beneath (a card moved over its partner, two over each other\u2019s, a held cell over the last one\u2019s), a waiting card steps out into the nearest open cell. The floor completes only when nothing waits beneath, and the inspector and the soak count both decks and the cards risen over (spent). Two in five, not half: half took floors 37-39 past the curve\u2019s 24 turns.'
    },
    {
        id: 'board.match_rule',
        verdict: 'changed',
        generation: 292,
        present: ['dealOpposites', 'matchRuleFor', 'OPPOSITE_SUIT', 'shownSuit', 'dealTriples', 'pendingTripleKey', 'dealSequences', 'inSequenceOrder', 'matchRuleFloorsFor', 'ruleFloorCountFor'],
        counter: 'deep.matchRuleFloors',
        note: 'Rules 98 census (2026-10-27): 0.217 with rule floors grown by depth. Rules 98 (2026-10-27): rule floors grow with depth - the Gate keeps one, the Living Dungeon takes two, the Deep three, the Abyss every plain floor after its first; a 40-floor run meets 10 rule floors, up from 4, and Warden reach at 15% misses went from 65 to 69 of 100. Rules 97 (2026-10-27): Sequences, past the Gate - Triples whose cards wear their place (one, two, three pips) and are claimed only in that order; 171 scheduled floors in 200 Descents, none in the Gate. Rules 96 (2026-10-26): Triples joins Opposites and Element pairs - three plain pairs dealt as two threes, two of a three wait face up for the third. Rules 94 census (2026-10-25): 0.087 with the match rules. The owner: more powers, but the core turn never changes. One plain floor of every act changes what makes a pair; Opposites first.'
    },
    {
        id: 'board.flurry',
        verdict: 'changed',
        generation: 293,
        present: ['flurryPress', 'canFlurryGrab', 'isFlurryFloor', 'returnFlurryHeld', 'FLURRY_KEEPS_SHARE', 'studyWithFlurry'],
        counter: 'deep.flurryGrabs',
        note: 'Rules 116 census (2026-11-30): 0.379 x 0.38 with one upgrade path. Rules 115 census (2026-11-30): 0.366 x 0.37 with the trait charges. Rules 114 census (2026-11-29): 0.375 x 0.38 with the relic pool seam. Rules 112 census (2026-11-29): 0.368 x 0.37 with the streak relics. Rules 110 census (2026-11-28): 0.373 x 0.37 with the relic rework. Rules 107 census (2026-10-30): 0.370 with the Colossus that reads the combo. Rules 103 census (2026-10-28): 0.375 with relics that awaken. Rules 101 census (2026-10-28): 0.377 with the build that pays. Rules 100 census (2026-10-28): 0.382 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.380 with the Flurry. Rules 99 (2026-10-27): the Flurry - past the Gate the study is a grab: two cards of a pair tapped while the faces are up are claimed at once through the floor’s turn, two that are not end the study with no miss, and it stops when half the floor’s pairs are gone. The first rule since 90 that changes what the hands do rather than what is dealt; the owner said rules 98 was still samey. Warden reach at 15% misses 72/100 (69 before), at 10% 98.'
    },
    {
        id: 'board.fold',
        verdict: 'changed',
        generation: 278,
        present: ['foldCutsEdge', 'foldDoorOpenFor', 'foldBoard', 'FOLD_CYCLE_FLOORS'],
        counter: 'deep.foldFloors',
        note: 'Rules 93 census (2026-10-25): 0.152 on the forty-floor Descent. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.121 of a run’s floors. Rules 88 (2026-10-24): a meteor aimed into one room keeps its blast there; its struck pairs still go whole. Rules 87 (2026-10-23): the realm’s row-wide weather keeps to one room. The Fold (2026-10-20, DGE-010, rules 71): from floor 13 the fourth and eleventh floor of every twelve (never a boss) are two rooms with a wall down the middle and a two-row doorway; each room leans to two elements. The wall is a cut in adjacency on the whole grid, so every pair is still two cards and every index still row-major; every neighbour walk asks foldCutsEdge, and the pop crosses the doorway only when the match stood in it. A Fold board is never reflowed.'
    },
    {
        id: 'board.wanderers',
        verdict: 'changed',
        generation: 277,
        present: ['dealWanderers', 'applyWandererTurn', 'wandererFootprintCells', 'WANDERER_STEP_EVERY_TURNS'],
        counter: 'wandererSteps',
        note: 'Rules 116 census (2026-11-30): 0.437 x 2.48 with one upgrade path. Rules 115 census (2026-11-30): 0.448 x 2.52 with the trait charges. Rules 114 census (2026-11-29): 0.447 x 2.54 with the relic pool seam. Rules 113 census (2026-11-29): 0.437 x 2.44 with the stop’s choices. Rules 112 census (2026-11-29): 0.445 x 2.53 with the streak relics. Rules 111 census (2026-11-28): 0.443 x 2.52 with scarce gold. Rules 110 census (2026-11-28): 0.444 x 2.49 with the relic rework. Rules 107 census (2026-10-30): 0.432 with the Colossus that reads the combo. Rules 106 census (2026-10-30): 0.423 with the combo that pays. Rules 105 census (2026-10-29): 0.434 with the crawl retired. Rules 103 census (2026-10-28): 0.427 with relics that awaken. Rules 102 census (2026-10-28): 0.424 with fusions. Rules 101 census (2026-10-28): 0.433 with the build that pays. Rules 100 census (2026-10-28): 0.435 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.422 with the Flurry. Rules 98 census (2026-10-27): 0.556 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.550 with Sequences. Rules 96 census (2026-10-26): 0.562 with Triples. Rules 94 census (2026-10-25): 0.552 with the match rules. Rules 93 census (2026-10-25): 0.557 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.450 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.441 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.447 after each run took its own Gate. Rules 89 census (2026-10-24): 0.371 after the verb staircase. Rules 87 census (2026-10-23): 0.381 after the Dread-spends reseed. Rules 85 census (2026-10-22): 0.379 after the Spiral reseed. Rules 82 census (2026-10-22): 0.384 after the Cartographer reseed. Rules 80 census (2026-10-21): 0.377 after the Masks reseed. Rules 76 census (2026-10-21): 0.380 after the relic-slots reseed. Rules 75 census (2026-10-21): 0.385 after the boss-doors reseed. Rules 74 census (2026-10-21): 0.386 after the Layers-apart reseed. Rules 73 census (2026-10-21): 0.382 after the miss bank reseed. Rules 72 census (2026-10-20): 0.383 after the Layers reseed. Rules 71 census (2026-10-20): 0.376 after the Fold reseed. The Wanderers (2026-10-20, DGE-009, rules 70): two pairs a floor from 13, three from 25, step one cell every third turn into a face-down unpinned neighbour and leave a footprint for one turn. The back mark the plan asked for was left off: nothing face down may set a pair apart (player-visible-board.ts). Run census: the Wanderers step on 0.388 of a run’s floors, which bands them common, from the floor-13 deal on.'
    },
    {
        id: 'board.dread_composition',
        verdict: 'changed',
        generation: 291,
        present: ['dreadPurchase', 'dreadBudget', 'DREAD_PRICES', 'wandererCountFor', 'maskCountFor', 'sleeperCountFor'],
        counter: 'deep.dreadBuys',
        note: 'Rules 93 census (2026-10-25): 0.612 on the forty-floor Descent. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.730 of a run’s floors. The Dread spends (2026-10-23, DGE-003/009, rules 87; the owner chose it layered on the schedules): from Awake each floor has six points a doubling of its Dread, spent round the plan’s priced table dearest first (Sleeper pair 9, mask 6, Wanderer pair 4), up to two more of each family the floor already deals, skipping a family under an eighth of the budget. Told on the board crown. Rules 87 also keeps the realm’s row-wide weather inside one room of a Fold floor (DGE-010).'
    },
    {
        id: 'progression.depths',
        verdict: 'changed',
        generation: 290,
        present: ['DEPTH_RUNGS', 'depthHas', 'depthRung', 'runDepth', 'bestDepth'],
        counter: 'deep.depthRules',
        note: 'Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.917 of a run’s floors. The Depths (2026-10-22, DGE-025): felling the Warden at Depth n opens n + 1, up to twenty. Each rung is one existing constant made a step harder (a shorter study, no misses sold, two to open, no calm boss door, a smaller bank, a dearer camp, the boss clocks wound, the families earlier and larger, a dearer Hold and Carve, no opening shuffle, the Warden complete behind every door), named on the board crown. Depth 0 is the game as it was, so no rules-version reseed.'
    },
    {
        id: 'board.learned_rule',
        verdict: 'changed',
        generation: 289,
        present: ['pickLearnedRule', 'mostMatchedSuit', 'preferredDrawIndex', 'LEARNED_RULE_TABLE'],
        counter: 'deep.learnedRules',
        note: 'Rules 93 census (2026-10-25): 0.435 on the forty-floor Descent. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.394 of a run’s floors. The dungeon learns you (2026-10-22, DGE-022, rules 86): from floor 41 each floor tells one rule from a fixed table about the element the run matched most - it hides behind the masks, it wanders, or it sleeps. Each rule only chooses which pairs a dealer lands on, never how many; the rule is drawn from the run seed and the floor, so the same run gets the same rule. Told on the board crown before the first flip (thesis \u00a725.13: no hidden adjustment).'
    },
    {
        id: 'board.spiral',
        verdict: 'changed',
        generation: 288,
        present: ['sealSpiralRings', 'applySpiralTurn', 'spiralHolds', 'spiral_hall', 'SPIRAL_DESCENT_FLOORS'],
        counter: 'deep.spiralRings',
        note: 'Rules 114 census (2026-11-29): 0.036 x 0.06 with the relic pool seam. Rules 110 census (2026-11-28): 0.043 x 0.07 with the relic rework. Rules 100 census (2026-10-28): 0.034 with the stop and relics that grow. Rules 97 census (2026-10-27): 0.038 with Sequences. Rules 96 census (2026-10-26): 0.040 with Triples. Rules 94 census (2026-10-25): 0.036 with the match rules. Rules 93 census (2026-10-25): 0.042 on the forty-floor Descent. Rules 91 census (2026-10-25): 0.028 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.027 after each run took its own Gate. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.030 of a run’s floors. Rules 88 census (2026-10-24): 0.032 after the meteor-wall reseed. The Spiral (2026-10-22, DGE-021, rules 85): floors 44 and 56 are survived, not cleared. A cleared live ring (outside in, \u0060boardRings\u0060) seals, and fresh pairs are dealt into the cleared cells inside it; the floor ends at par or with the last ring. Sealed cells take nothing: the void spew and the Sleepers skip them. A sealed ring is a slab of stone on the board (SpiralSeals.tsx, DGE-030).'
    },
    {
        id: 'board.sleepers',
        verdict: 'changed',
        generation: 287,
        present: ['dealSleepers', 'applySleeperTurn', 'wakeSleeper', 'wakeAllSleepers', 'SLEEPER_CHAIN_HOLDS'],
        counter: 'deep.sleepersWoken',
        note: 'Rules 116 census (2026-11-30): 0.107 x 0.14 with one upgrade path. Rules 114 census (2026-11-29): 0.141 x 0.20 with the relic pool seam. Rules 111 census (2026-11-28): 0.109 x 0.16 with scarce gold. Rules 107 census (2026-10-30): 0.114 with the Colossus that reads the combo. Rules 103 census (2026-10-28): 0.118 with relics that awaken. Rules 102 census (2026-10-28): 0.096 with fusions. Rules 101 census (2026-10-28): 0.132 with the build that pays. Rules 100 census (2026-10-28): 0.121 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.120 with the Flurry. Rules 98 census (2026-10-27): 0.138 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.154 with Sequences. Rules 96 census (2026-10-26): 0.123 with Triples. Rules 95 census (2026-10-26): 0.143 with Element pairs. Rules 94 census (2026-10-25): 0.129 with the match rules. Rules 92 census (2026-10-25): 0.134 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.146 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.145 after each run took its own Gate. Rules 89 census (2026-10-24): 0.140 after the verb staircase. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.136 of a run’s floors. Rules 88 census (2026-10-24): 0.131 after the meteor-wall reseed. Sleepers (2026-10-22, DGE-020, rules 84): from the Abyss two pairs a floor (three from 51) come back face down in other cleared cells four turns after a match on a chain under three; a chain of three keeps them down. A board cleared with one asleep wakes it. Face only, never on the back (the owner\u2019s rule for face-down cards); the plan\u2019s Dread price became a floor count.'
    },
    {
        id: 'board.masks',
        verdict: 'changed',
        generation: 283,
        present: ['dealMasks', 'dropMask', 'unmaskOnFlip', 'unmaskBoard', 'MASK_FROM_FLOOR'],
        counter: 'deep.masksDropped',
        note: 'Rules 116 census (2026-11-30): 0.611 x 1.26 with one upgrade path. Rules 114 census (2026-11-29): 0.589 x 1.26 with the relic pool seam. Rules 113 census (2026-11-29): 0.623 x 1.32 with the stop’s choices. Rules 112 census (2026-11-29): 0.625 x 1.25 with the streak relics. Rules 110 census (2026-11-28): 0.620 x 1.26 with the relic rework. Rules 109 census (2026-11-27): 0.612 x 1.31 with relics that decide the run. Rules 108 census (2026-11-09): 0.614 x 1.26 with the Turncoat retired. Rules 106 census (2026-10-30): 0.583 with the combo that pays. Rules 105 census (2026-10-29): 0.589 with the crawl retired. Rules 103 census (2026-10-28): 0.571 with relics that awaken. Rules 102 census (2026-10-28): 0.609 with fusions. Rules 100 census (2026-10-28): 0.594 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.607 with the Flurry. Rules 98 census (2026-10-27): 0.645 with rule floors grown by depth. Rules 96 census (2026-10-26): 0.630 with Triples. Rules 95 census (2026-10-26): 0.636 with Element pairs. Rules 94 census (2026-10-25): 0.627 with the match rules. Rules 93 census (2026-10-25): 0.638 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.650 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.648 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.646 after each run took its own Gate. Rules 89 census (2026-10-24): 0.605 after the verb staircase. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.610 of a run’s floors. Rules 88 census (2026-10-24): 0.563 after the meteor-wall reseed. Masks (2026-10-21, DGE-016, rules 80): from the Deep two cards a floor (three from floor 33) wear a back of an element not their own until first turned; never both cards of a pair. The lie lives only in the player-visible board, as a Turncoat\u2019s dealt element does, so every rule reads the true element. The Unmasking Glass evolution drops them all as the floor is dealt. The plan\u2019s Dread price (6) became a floor count: no priced table was ever built.'
    },
    {
        id: 'power.reprise',
        verdict: 'changed',
        generation: 286,
        present: ['canReprise', 'recordRepriseTurn', 'repriseTurnsFor', 'verbReached'],
        counter: 'deep.reprises',
        note: 'Rules 114 census (2026-11-29): 0.826 with the relic pool seam. Rules 96 census (2026-10-26): 0.824 with Triples. Rules 94 census (2026-10-25): 0.826 with the match rules. Rules 93 census (2026-10-25): 0.822 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.848 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.846 after the Hold release learned to burst. Rules 89 census (2026-10-24): 0.847 after the verb staircase. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.394 of a run’s floors. Reprise (2026-10-22, DGE-019, rules 83): from the Abyss, once a floor, the last three turns pay again in order - each match its score and a chain link, each miss its miss and the chain. No card moves, no turn counts. The owner chose replaying outcomes over cells or cards. The Echo Chamber evolution replays five and is live.'
    },
    {
        id: 'power.carve',
        verdict: 'changed',
        generation: 282,
        present: ['canCarve', 'spendCarveOnPop', 'onCarvedSide', 'CARVE_LINKS', 'CARVE_BURST_EXTRA_PAIRS'],
        counter: 'deep.carvesSpent',
        note: 'Rules 115 census (2026-11-30): 0.609 x 0.95 with the trait charges. Rules 114 census (2026-11-29): 0.639 x 0.97 with the relic pool seam. Rules 113 census (2026-11-29): 0.621 x 0.96 with the stop’s choices. Rules 112 census (2026-11-29): 0.603 x 0.90 with the streak relics. Rules 110 census (2026-11-28): 0.643 x 0.96 with the relic rework. Rules 109 census (2026-11-27): 0.600 x 0.93 with relics that decide the run. Rules 108 census (2026-11-09): 0.596 x 0.92 with the Turncoat retired. Rules 106 census (2026-10-30): 0.616 with the combo that pays. Rules 105 census (2026-10-29): 0.612 with the crawl retired. Rules 103 census (2026-10-28): 0.598 with relics that awaken. Rules 102 census (2026-10-28): 0.601 with fusions. Rules 101 census (2026-10-28): 0.625 with the build that pays. Rules 99 census (2026-10-27): 0.592 with the Flurry. Rules 98 census (2026-10-27): 0.605 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.654 with Sequences. Rules 96 census (2026-10-26): 0.649 with Triples. Rules 95 census (2026-10-26): 0.607 with Element pairs. Rules 94 census (2026-10-25): 0.618 with the match rules. Rules 93 census (2026-10-25): 0.639 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.699 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.693 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.663 after each run took its own Gate. Rules 89 census (2026-10-24): 0.633 after the verb staircase. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.485 of a run’s floors. Carve (2026-10-21, DGE-015, rules 79): from the Deep, two links of the Hold\u2019s meter aim the next pop. A realm\u2019s reaction burst takes the pairs on the carved side first and one pair more of each element; a contact pop takes the carved side first under its cap and walks one more step along the axis. A held match pops nothing, so a carve waits through the Hold and shapes the release. A carve with nothing on its side is spent by the plain pop. Never a turn or a miss.'
    },
    {
        id: 'power.hold',
        verdict: 'changed',
        generation: 276,
        present: ['startHold', 'releaseHold', 'applyHoldTurn', 'heldSeedIds', 'HOLD_METER_SEGMENTS'],
        counter: 'deep.holdReleases',
        note: 'Rules 116 census (2026-11-30): 0.600 x 0.74 with one upgrade path. Rules 115 census (2026-11-30): 0.612 x 0.73 with the trait charges. Rules 114 census (2026-11-29): 0.596 x 0.73 with the relic pool seam. Rules 113 census (2026-11-29): 0.583 x 0.71 with the stop’s choices. Rules 110 census (2026-11-28): 0.592 x 0.72 with the relic rework. Rules 106 census (2026-10-30): 0.621 with the combo that pays. Rules 105 census (2026-10-29): 0.630 with the crawl retired. Rules 102 census (2026-10-28): 0.616 with fusions. Rules 101 census (2026-10-28): 0.609 with the build that pays. Rules 100 census (2026-10-28): 0.620 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.578 with the Flurry. Rules 98 census (2026-10-27): 0.569 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.596 with Sequences. Rules 96 census (2026-10-26): 0.603 with Triples. Rules 95 census (2026-10-26): 0.591 with Element pairs. Rules 94 census (2026-10-25): 0.587 with the match rules. Rules 93 census (2026-10-25): 0.585 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.655 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.628 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.668 after each run took its own Gate. Rules 89 census (2026-10-24): 0.634 after the verb staircase. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.611 of a run’s floors. The Hold (2026-10-20, DGE-008): from floor 13, six links of the chain arm it; held matches score and cast as ever but keep their pops, and the release fires every held pair\u2019s break at once, one per suit, at the chain the run holds then, the multiplier applied once per break. A miss halves the stack (the oldest half), never empties it. The probe before it (BALANCE_NOTES) found it cannot raise the late pop share - deferring a pop takes targets from it - and the owner chose to build it as planned, a verb of timing and score.'
    },
    {
        id: 'hazard.endless_rent',
        verdict: 'changed',
        generation: 275,
        present: ['endlessRentForFloor', 'settleEndlessRent', 'endlessRentDue', 'rent_unpaid', 'ENDLESS_RENT_SHARE'],
        counter: 'deep.rentOwed',
        note: 'Rules 93 census (2026-10-25): 0.130 on the forty-floor Descent. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.091 of a run’s floors. Endless\u2019s rent (2026-10-20, DGE-006): past the Warden every floor owes a score, half of what its pairs pay cleared at the Clean rung from a standing start, the share rising 1.25x a cycle; a clear that pays less ends the run (THE DEPTHS COLLECT). A score bar, never a clock: the run bar shows the rent and what the floor has paid in the milestone\u2019s place. Measured on 80 soak runs to floor 100, the slowest tenth of floors pay 4.2 to 6.1 references at every depth, so a clean floor pays the rent to cycle 4 and the soak\u2019s careful player starts falling short near cycle 11.'
    },
    {
        id: 'hazard.cartographer',
        verdict: 'changed',
        generation: 285,
        present: ['rotateLowerLayer', 'applyCartographerTurn', 'boardRings', 'cartographer_hall', 'chartBeneath'],
        counter: 'deep.cartographerTurns',
        note: 'Rules 93 census (2026-10-25): 0.022 on the forty-floor Descent. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.015 of a run’s floors. The Cartographer (2026-10-22, DGE-018, rules 82): the Deep\u2019s boss on floor 40 became its own hall, the one boss floor dealt two decks deep. The study window charts the lower deck (each waiting edge in its element\u2019s ink); every third match the lower deck turns a quarter, ring by ring, clockwise, a bijection on any shape; pinned cells hold. The looking glass and the flinch left the floor: one board-mover is the rule.'
    },
    {
        id: 'hazard.keeper',
        verdict: 'changed',
        generation: 284,
        present: ['swapRooms', 'applyKeeperTurn', 'keeper_hall', 'KEEPER_SWAP_EVERY_TURNS'],
        counter: 'deep.keeperSwaps',
        note: 'Rules 93 census (2026-10-25): 0.022 on the forty-floor Descent. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.015 of a run’s floors. Rules 88 census (2026-10-24): 0.016 after the meteor-wall reseed. The Keeper of Halls (2026-10-22, DGE-011, rules 81): the Living Dungeon\u2019s boss on floor 24 became its own hall, a Fold whose rooms swap sides every fourth resolved turn, each card keeping its place inside its room; pinned cards and the cells across from them hold. The swap runs before the Wanderers step. The boss keeps the spotlight and drops the restless drift. Its reward is the door taken before it (DGE-026).'
    },
    {
        id: 'hazard.warden',
        verdict: 'changed',
        generation: 274,
        present: ['applyWardenTurn', 'wardenRedeal', 'endRunAfterWardenClear', 'warden_hall', 'warden_cleared', 'wardenTestHolds', 'wardenDealsAgain', 'WARDEN_FELL_PAIRS'],
        counter: 'deep.wardenRedeals',
        note: 'Rules 93 census (2026-10-25): 0.022 on the forty-floor Descent. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.015 of a run’s floors. The Warden (2026-10-20, DGE-005), floor 60 and the Descent\u2019s designed end: every turn past par takes a miss from the bank, matched or not, and every fifth turn the face-down cards are dealt again among their cells, pinned cards staying. Clearing it wins the run (THE WARDEN FALLS on the results stamp); falling on it is marked. The rules live on its hall, so no mutator moves a card in the same turn. Schedule-only: floors before 60 deal as they did. The complete Warden (2026-10-21, DGE-023, rules 78): behind the wild or raging door it is a test of a planned build, falling only to a Hold released at twelve pairs; an empty board is dealt six fresh pairs and the floor goes on, and the re-deal waits while a Hold is held. Behind the calm door clearing still wins.'
    },
    {
        id: 'progression.dread',
        verdict: 'changed',
        generation: 273,
        present: ['dreadForRun', 'dreadTier', 'DREAD_TIERS', 'countDreadFloor', 'dreadRagingFloors'],
        counter: 'deep.dreadAwake',
        note: 'Rules 93 census (2026-10-25): 0.612 on the forty-floor Descent. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.730 of a run’s floors. Dread (2026-10-19, DGE-003): one number, three per floor multiplied by 1.15 for every raging floor and 1.05 for every wild floor entered, read as eight named tiers from Quiet to It is coming, the next always named on the run bar before it arrives. Realm severities are seeded at each clear and a sway tip keeps the severity, so play never moves it; it never falls, and past the last tier it counts doublings. The priced composition arrives with DGE-009, whose board builder spends it, in one rules bump.'
    },
    {
        id: 'inventory.still_bell_charge',
        verdict: 'changed',
        generation: 272,
        present: ['canRingStillBell', 'applyStillBell', 'stillBellCharges', 'realm.stilled'],
        note: 'The Still Bell (2026-10-19), the fourth curio item and the owner\u2019s neutralizer: on a realm floor with nothing face up and cards held, every frozen, snowed, vined or burning card is let go at once, and the realm answers with one strike of its everyday weather on top of its clock, which keeps its count. A freed fire or vine pays nothing. Its effect is a still white ring and a breath of vapour on each card let go, then the answer sparking in the realm\u2019s colour, over a long hand bell on A.'
    },
    {
        id: 'inventory.storm_glass_charge',
        verdict: 'changed',
        generation: 271,
        present: ['canBreakStormGlass', 'applyStormGlass', 'callRealmWeather', 'stormGlassCharges'],
        note: 'The Storm Glass (2026-10-18), the second curio item and the owner\u2019s arena trigger: on a realm floor with nothing face up it calls the realm\u2019s peak now - whiteout, firestorm, springtide, thunderclap, bloom - on top of the clock, which keeps its count. On calm and wild floors, where the clock never runs, it is the only weather there is. A called storm blows at least as hard as a raging one and is struck again if it found nothing (fire that only met its own kind charges those cards instead); the cards a moving storm moved stay lit until the next flip. Its effect is glass shards and the realm\u2019s light on every card it reached, a bolt running card to card, and a high shatter over a rolling storm.'
    },
    {
        id: 'findable.curio',
        verdict: 'changed',
        generation: 270,
        present: ['curioReplacesGlint', 'claimCurio', 'CURIO_GLINT_SHARE', 'lastCurioDrop'],
        note: 'The Curio (2026-10-18): the owner asked for more items that do interesting and different things. With no store screen, items reach the player on the board: a fifth of the score glints from floor 2 on are Curios, on their own seeded roll so no other pickup moves, and matching one puts a curio item in hand with an epic drop. One pickup carries every curio item, so the next items need no new marker.'
    },
    {
        id: 'inventory.crucible_charge',
        verdict: 'changed',
        generation: 270,
        present: ['crucibleTargetTileId', 'applyCrucible', 'crucibleCharges', 'board.transmuted'],
        note: 'The Crucible (2026-10-18), the first curio item: aimed at the one face-up card, it melts that pair (no turn, miss or score, never the last pair) and recasts every other face-down pair of its element as the element it puts out, new faces shuffled among the same cells. The pro is a free pair and a board leaning to another element; the con is that everything memorised about that element is gone. Its effect melts the pair its element\u2019s way and runs a wave of the new element across the recast cards, with a molten hiss and an A-E chime.'
    },
    {
        id: 'inventory.meteor_charge',
        verdict: 'changed',
        generation: 268,
        present: ['callMeteor', 'canAimMeteor', 'meteor_charge', 'METEOR_IMPACT_DELAY_SECONDS'],
        note: 'The meteor (2026-10-08): the owner asked for actual effects on meteors and bombs. A strike now lands with two shockwaves, a crater of fire, thrown molten shards and dust, the largest trauma pulse an item adds (0.85, shake scaled by the Screen shake setting), and a CC0 impact under its own falling whistle, timed to the strike shader.'
    },
    {
        id: 'objective.featured_streak',
        counter: 'featuredStreak',
        verdict: 'changed',
        generation: 262,
        gone: ['no shuffle, swap, or destroy'],
        note: 'Rules 114 census (2026-11-29): 0.651 x 0.65 with the relic pool seam. Rules 110 census (2026-11-28): 0.655 x 0.66 with the relic rework. Rules 109 census (2026-11-27): 0.650 x 0.65 with relics that decide the run. Rules 107 census (2026-10-30): 0.656 x 0.66 with the Colossus that reads the combo. Rules 103 census (2026-10-28): 0.646 x 0.65 with relics that awaken. Rules 102 census (2026-10-28): 0.649 x 0.65 with fusions. Rules 101 census (2026-10-28): 0.647 x 0.65 with the build that pays. Rules 100 census (2026-10-28): 0.645 x 0.65 with the stop and relics that grow. Rules 97 census (2026-10-27): 0.661 x 0.66 with Sequences. Rules 96 census (2026-10-26): 0.651 x 0.65 with Triples. Rules 95 census (2026-10-26): 0.652 x 0.65 with Element pairs. Rules 94 census (2026-10-25): 0.654 x 0.65 with the match rules. Rules 93 census (2026-10-25): 0.653 x 0.65 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.668 x 0.67 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.675 x 0.68 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.670 x 0.67 after each run took its own Gate. Rules 83 census (2026-10-22): 0.685 x 0.69 after the Reprise reseed. Rules 82 census (2026-10-22): 0.677 x 0.68 after the Cartographer reseed. Rules 81 census (2026-10-22): 0.683 x 0.68 after the Keeper reseed. Rules 77 census (2026-10-21): 0.681 x 0.68 after the evolutions reseed. Rules 72 census (2026-10-20): 0.682 x 0.68 after the Layers reseed. Rules 70 census (2026-10-20): 0.684 x 0.68 after the Wanderers reseed. Descent census (2026-10-19, floor 24 an act boss): 0.673. Rules 69 census (2026-10-19): 0.676 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.686 x 0.69 after the Miser\u2019s Purse reseed. Rules 67 census (2026-10-18): 0.674 x 0.67 after the reseed that brought the Storm Glass. Rules 66 census (2026-10-18): 0.680 x 0.68 after the reseed that brought the Curios. Looking-glass census (2026-10-17): 0.679 x 0.68 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 0.690 x 0.69 over the forty-run census (960 floors). Rules 65 census (2026-10-15): 0.700 x 0.70 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.692 x 0.69. Rules 62 census (2026-10-07): 0.787 x 0.79 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.792 x 0.79 after the rules-version reseed. Rules 55 census (2026-10-03): 0.792 x 0.79 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.808 x 0.81 after the elemental cast rules and deal reseed. Ladder carry census (2026-09-29): 0.817 x 0.82, once the whole chain ladder began crossing floors. Combo carry census (2026-09-29): 0.771 x 0.77, after a miss began ending the combo. Rules 51 census (2026-09-28): 0.792 x 0.79 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.779 x 0.78 after the seeded opening and rules-version reseed. Re-measured 2026-09-23 after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.813 x 0.81, within-par reads the re-derived par. Before: The scholar-style objective told the player "no shuffle, swap, or destroy" while its rule watched one field that covers swap too, so only the dead third was cut; Gen 213 found the same phrasing describing the Scholar preset and cut it there. Gen 216 finally counted the thing: 0.821 of a run’s floors clear their featured objective, and every floor carries one. Gen 259 moved it from 0.829: the within-par objective now reads the palette its floor was dealt, so on the third of floors held to two suits it is a target rather than a formality. Its census exemption had said it needed the run-level census, which shipped at Gen 207 - the line went on excusing the mechanic for eight generations after its own stated blocker was gone. Gen 262 re-measured it from 0.808 x 0.81 once the chain began carrying one link across the stairs: floors open one match nearer Clean and end a little sooner.'
    },
    {
        id: 'economy.score_and_rewards',
        verdict: 'changed',
        generation: 261,
        gone: ['stray-remove', 'RUN_ECONOMY_DEFINITIONS'],
        present: ['turn-match-scoring-summary-rules', 'level-clear-rules'],
        note: 'Gen 200 took the Destroy and Stray rows out of the economy projection rather than showing them at zero; Gen 213 read the rows that stayed and found both still describing sinks the game does not have - a pickup "forfeited by destroying the carrier", charges spent on "destroy" and "stray-remove". Gen 214 then asked who reads that projection and the answer was nobody: it hung off the dead Inventory screen model, and it is gone. The score itself is unaffected and always was somewhere else - the two modules named here are what the interaction graph has always cited as this mechanic.'
    },
    {
        id: 'stats.session_tracking',
        verdict: 'changed',
        generation: 261,
        gone: ['pairsDestroyed'],
        note: 'The destroyed-pairs stat could only ever be zero once Destroy left - it had no other writer. The field, its normalizer entry and the long-run feedback branch that listed "destroy pair" among a player’s actions are all gone, and no live source names it.'
    },

    // ---- Run shape, setup and persistence. -----------------------------------------------------
    {
        id: 'progression.run_flow',
        verdict: 'confirmed',
        generation: 261,
        present: ['createGameplayFloorAdvanceCommand'],
        note: 'Exempt from the census because it is the frame the census steps; a floor ends when the board is empty, proven by the endless simulation clearing 1.00 of floors at every miss rate. The advance is still one typed command rather than a screen between boards, which is what Gen 182 left. Re-run at Gen 261: 430 sampled floors, 0 issue floors, 997 trait floors and 0 dead ones over a thousand-floor sweep.'
    },
    {
        id: 'progression.run_setup',
        verdict: 'changed',
        generation: 261,
        gone: ['initialStrayRemoveCharges'],
        present: ['CHAOS_MUTATORS'],
        note: 'A chaos setup granted a stray-remove charge alongside the joker. Stray is gone, so it grants the joker and the three chaos mutators - which is what a chaos run was for. Gen 213 re-checked the grant against the setup builder rather than against the sentence describing it.'
    },
    {
        id: 'mode.wild_run',
        verdict: 'changed',
        generation: 261,
        gone: ['stray-remove'],
        present: ['CHAOS_MUTATORS'],
        note: 'The one surviving setup flavour, and after Gen 111 it is a setup rather than a mode: the catalog now offers Classic and Pass and Play, and every preset row is the record of where its options went. Gen 213 found that record still crediting Wild with a stray-remove charge, three generations after the charge left, and corrected it to the joker and the three mutators the setup actually builds.'
    },
    {
        id: 'inventory.mutator_loadout',
        verdict: 'changed',
        generation: 261,
        gone: ['score_parasite'],
        present: ['MUTATOR_IDS'],
        note: 'Exempt from the census as a pre-floor choice, but its documentation still listed a mutator removed in Gen 183. The document now lists the ten in the id list and says why the eleventh went. Gen 209 went further and made every one of the ten prove it changes the game, so the loadout is covered by measurement as well as by inventory.'
    },
    {
        id: 'inventory.contract_loadout',
        verdict: 'changed',
        generation: 261,
        gone: ['noDestroy'],
        present: ['noShuffle'],
        note: 'The no-destroy clause went with Destroy, so a contract is a no-shuffle contract - and because the row-shuffle charge is what the tile swap spends, the one flag forbids board shuffle, row shuffle and swap alike. Gen 213 re-read the flag against what it gates rather than against its name, and repointed the last sentence that still said otherwise.'
    },
    {
        id: 'persistence.run_summary',
        verdict: 'confirmed',
        generation: 261,
        present: ['createValidatedGameOverRunSummary'],
        note: 'Written once when a run ends, so the floor census cannot see it; the save-field policy gate covers it instead, and no removed field is written back. The summary still goes through validation on the way out, which is what stops a run ending with a shape the save cannot read.'
    },

    // ---- The machinery around the game. --------------------------------------------------------
    {
        id: 'core.gameplay_commands',
        verdict: 'changed',
        generation: 261,
        present: ['GAMEPLAY_CONTENT_DEFINITIONS', 'definitions.length + 8', 'definitions.length + 7'],
        note: 'The simulation drew from a slot range with a dead slot in it after the destroy and stray commands left, wasting one pick in every n on nothing. The slots were compacted, and Gen 213 re-checked the arithmetic rather than the story: the range is the definition count plus eight and the last special slot is plus seven, so every slot in the range still reaches a command.'
    },
    {
        id: 'feedback.gameplay_hud',
        verdict: 'changed',
        generation: 261,
        present: ['FloorResident', 'resident-conversation', 'resident-reply'],
        gone: ['guard cache', 'patrol path'],
        note: 'Twenty-one branches of the in-run feedback rail watched for announcements the game cannot produce - guard caches, patrol paths, shop gold. Removed, and gated so no branch can outlive its announcement. Gen 212 then checked the rail the other way, laying the HUD out around the seven-digit score a sixty-floor run really carries rather than the three digits floor one produces. Gen 261 brought the entry up to the chrome that shipped after it, because the rail was the most-changed surface in the game and this note stopped forty-nine generations short: the chain HUD overlapped at 1.1 (Gen 239), the chain rail was drawn over the floor-clear beat at the same scale (Gen 240, 257 - the box never contained its own read), and the dock declared a toolbar it had wired none of (Gen 258). All three were painted-versus-layout px, all three are now measured by the fit contract and gate:controller at every scale the slider offers.'
    },
    {
        id: 'simulation.gameplay_replay',
        verdict: 'confirmed',
        generation: 261,
        present: ['runGameplayCoreSimulation'],
        note: 'A tool for verifying the game rather than a rule in it. Its 384-step run stays deterministic and schema-clean after the command slots were compacted, and Gen 261 re-ran it against the par Gen 259 made palette-aware and the deal Gen 260 changed: 384 steps, replayDeterministic true, no invariant violations - so the determinism is the simulation rather than the boards it happened to be given.'
    },
    {
        id: 'simulation.build_evaluation',
        verdict: 'confirmed',
        generation: 261,
        present: ['runBalanceSimulation'],
        note: 'A tool for tuning rather than a rule. It is the thing that produced the re-bands in this ledger, which is the argument for exempting it from being censused by itself - but not from being checked: it still feeds the long-run depth gate, so a broken evaluator fails a gate rather than quietly agreeing with whatever it is asked.'
    },

    // ---- Systems the interaction graph does not model, checked anyway. --------------------------
    {
        id: 'surface.floor_identity_coaching',
        verdict: 'changed',
        generation: 261,
        gone: ['the parasite clock', 'finding the exit'],
        present: ['getFloorIdentityContract'],
        note: 'The four sentences a player reads on the floor they are standing on taught traps, disarms, keys, locks, guard, the parasite clock and finding the exit. Rewritten around what an archetype now decides: whether the suits are clumped, scattered or two-suit. The contract that supplies them is still the one the game screen reads. Gen 261 found the tag and the archetype confused in it: the cycle tags floors 3 and 10 `breather` while giving both `treasure_gallery`, so Gen 260’s rewrite for the breather archetype’s new two-suit deal told those two four-suit floors they dealt two - and left the clear line beside it still saying four, contradicting the two sentences above. Read off the deal now, and gated.'
    },
    {
        id: 'surface.boss_identity',
        verdict: 'changed',
        generation: 261,
        gone: ['Favor', 'Keystone Pair'],
        note: 'It promised +2 Favor, a currency removed in Gen 175, and a Keystone Pair board anchor that exists nowhere in the game - in a string shown in the HUD title. Gen 201 fixed the constant and Gen 213 found the phantom anchor still being injected by the builder a real boss floor goes through, thirty lines below the comment saying it appears nowhere. Gen 261 found what replaced it wrong twice over. It said every boss floor deals its suits scattered - but the position-nine rotation also tags `treasure_gallery` boss, which is clumped and deals four, so one boss floor in three named the wrong palette in three sentences at once (“two suits, long chains” on a four-suit board). And it had the physics backwards: scattered means SCATTERED_SUIT_CEILING, which is two suits, and two suits is the WIDEST reach a pop gets (0.74 of a four-suit board’s turns per pair, Gen 259) - while the line said a scattered deal gives many small pops rather than one big one. Every palette sentence reads `floorPaletteRead` now, and boss-encounters.test.ts walks all eleven archetypes against the board each one actually deals.'
    },
    {
        id: 'surface.trait_interaction_lanes',
        verdict: 'changed',
        generation: 261,
        gone: ['trait-lane-shard'],
        present: ['TraitInteractionLaneId'],
        note: 'Seven lanes for four interactions. The shard, guard and risk lanes went with their colours and their beat tiers - except on the board, which Gen 213 found still publishing all seven in its lane contract, cast to the lane id type to make it compile, and defaulting the audio cue to the shard the game lost in Gen 184. The score lane was being announced under a dead currency name. The contract is now the lane order itself and every lane names its own cue.'
    },
    {
        id: 'economy.miss_bank',
        verdict: 'changed',
        generation: 261,
        present: ['grantMisses', 'missBankCap', 'missBankGrantLastFloor'],
        note: 'The miss budget became an earned, expiring bank: three to start, one per floor clear and one per fifth link, each grant kept for three floors, capped at four (five with Deep Pockets). Not in the graph until the test hall asked for it. `yarn soak` checks the cap and the shelf on every action of every run; the run-soak test requires grants to happen.'
    },
    {
        id: 'economy.gold',
        verdict: 'changed',
        generation: 261,
        present: ['floorClearGold', 'GOLD_BY_CLEAR_TIER', 'runGold'],
        note: 'Gold came back with the store: paid at each floor clear by chain tier and turns under par, never negative, spent only at the stop. The soak holds every purchase to its exact price and requires a run to earn some.'
    },
    {
        id: 'progression.store_stop',
        verdict: 'changed',
        generation: 261,
        present: ['STORE_STOP_EVERY_FLOORS', 'isStoreStopFloor', 'buyStoreItem', 'STOP_RELIC_OFFER', 'evolveAtStop', 'STOP_CHOICE_FROM', 'drawStopShelf', 'RELIC_RARITY', 'RELIC_WORKS_WITH', 'worksWithHeld', 'stopRerollPrice', 'relicSellValue', 'rerollStopShelf', 'sellRelic', 'setAsideRelic', 'stopShelfRelics'],
        note: 'Rules 113 (2026-11-29, ST-3): every stop a real choice. The shelf draws three relics by rarity (70/25/5 at the Gate, rising to 50/30/20 in Endless), never one held, and swaps the last for one that works with the build when none does; a reroll costs the spec’s 2 gold +1 per reroll scaled like relic prices (18, 27, 36 at the Gate); a relic sells for half the gold paid for it and its ranks, freeing the slot; one shelf relic can be set aside to the next stop. In the 200-seed ablation the store is worth +4.14 floors to the average player (+3.46 at rules 112) and +9.50 to the careful one, and careful runs ending with over two stops of gold fell from 26% to 3%. Rules 100 (2026-10-28): the stop is the player’s again - the automatic camp (rules 61) stops buying, and every third floor the stop opens with misses, a peek, a bomb and three relics drawn from the seed out of twelve, and any evolution on offer; Descend goes on. Before it every deep run bought the same four relics (240 over 60 careful soak runs). Rules 58 replace elemental purchases with camp every third floor. Gold buys three ranked run upgrades or misses, peeks and bombs. Descriptions show each next benefit and exact shortfall. The practice room buys Long Look; the soak verifies spending and the new economy.'
    },
    {
        id: 'power.bomb',
        verdict: 'changed',
        generation: 261,
        present: ['bombTargetTileId', 'applyBomb', 'bombCharges'],
        note: 'Rules 51 start normal runs with one bomb. Aim it with one face-up card, and its pair goes with no turn, miss or score, never the floor’s last pair. Rules 58 camps replenish bombs with gold; rules 55–57 retain their historical elemental economy. The soak holds every bomb to costing exactly one charge.'
    },
    {
        id: 'power.sweep',
        verdict: 'changed',
        generation: 294,
        // The trait charges (rules 115, `trait-charge-rules.ts`).
        present: ['TRAIT_CHARGES_FROM', 'sweepBlocked', 'sweepTargetPair', 'applySweep', 'takePairOffBoard', 'sweepCharges'],
        note: 'Rules 115 (2026-11-30, ST-5): the stop sells a Sweep beside the bomb, priced like it and dearer each time. Spent on the board, it names a trait by a card picked through the dock, and one face-down pair carrying that trait leaves the bomb’s way: no turn, miss or score, never the floor’s last pair, and greyed with the reason when no pair can go. The pair is drawn from the seed among those the player has not turned a card of. The soak holds every sweep to one charge and one pair of its trait.'
    },
    {
        id: 'power.inscribe',
        verdict: 'changed',
        generation: 294,
        present: ['INSCRIBE_TRAITS', 'inscribeBlocked', 'applyInscribe', 'recordSighting', 'sightedTileIds', 'inscribeCharges'],
        note: 'Rules 115 (2026-11-30, ST-5): an Inscription writes Echo, Conduit or Stasis onto a plain face-down pair both of whose cards the player turned this floor (a flip or a peek; the study does not count), and the pair then plays by that trait and feeds the relics that read it. Heavy is left out: it only adds a life at risk, which the Lead Apron merely refunds. The soak holds every inscription to a seen pair and a trait it may write.'
    },
    {
        id: 'inventory.relics',
        verdict: 'changed',
        generation: 261,
        present: ['RELICS', 'hasRelic', 'LONG_LOOK_MS', 'tallow_candle', 'misers_purse', 'misersPurseGold', 'RELIC_SLOTS', 'giveUpRelic', 'SNOWBALL_RELICS', 'relicScoreMultiplier', 'countElementMatch', 'interestFor', 'availableFusions', 'applyFusion', 'heartGoldFor', 'floorKeepsCrown', 'AWAKENINGS', 'awakenGrownRelics', 'snowballRelicTitle'],
        note: 'Rules 100 (2026-10-28): relics that grow - eight new ones (four Hearts, Minted Halo, Frenzy Dial, Glass Crown, Interest Coin), each multiplying every match by something the run does, and multiplying each other. The owner asked for a build that snowballs; in the 60-seed soak the careful player’s build peaked at ×24.6 and the planned player’s at ×46.9. Rules 76 (2026-10-21, DGE-013): four relic slots (RELIC_SLOTS); the camp never buys a fifth, and the Purse on a full set names the relic it replaces, its ranks gone with it. Today the camp sells three ranked relics and a Curio the Purse, so the ceiling is met but not passed; it is the ground DGE-014\u2019s evolutions stand on. Rules 58 camps sell three ranks of Long Look, Deep Pockets and Gilded Chain. Ranks add study time, miss capacity or gold on every fifth consecutive match. Gold and ranks persist across floors and reset with a new run. Historical relics remain effective under their original rules.'
    },
    {
        id: 'inventory.deciding_relics',
        verdict: 'changed',
        generation: 294,
        present: ['relicMissWaiver', 'applyRelicMatch', 'frenzyDialLivesLeft', 'recordFrenzyDialGrab', 'SECOND_WIND_RELIC', 'RELIC_BODIES_FROM_109', 'isRecastRelic', 'FUSIONS_RETIRED_AT_109', 'relicAwakens', 'missMercyOffered', 'relicText', 'RELIC_STREAK_FROM', 'applyTideHeartMatch', 'applyFrenzyDialChain', 'gamblersPurseWin', 'gamblersPurseExtraCost', 'streakRelicOffered', 'RELIC_POOL_FROM', 'RELIC_POOL_READY', 'poolComboShield', 'TRAIT_POOL_HOOKS', 'traitLightBeside', 'HEAVY_MALLET_GOLD', 'CONDUIT_LENS_LINKS', 'ECHO_DRUM_PER_FLOOR', 'BOARD_POOL_HOOKS', 'chalkMarkedTileIds', 'boardPoolLit', 'KEYSTONE_LINKS', 'RISK_POOL_HOOKS', 'HOT_STREAK_MATCH_GOLD', 'BLOOD_PRICE_GOLD', 'mendThreadLife', 'CLEAN_SWEEP_GOLD'],
        note: 'Rules 112 (2026-11-29): the relic-value soak held per player on two seed bases. The Tide Heart forgives one miss a floor and its first Tide match shows a face-down Tide pair (it paid back too late at rules 111); the Frenzy Dial holds a life for every three matches in a row, up to two, at every stop; the Tallow Candle lights three matches, not four; and Gambler’s Purse, offered only after a floor cleared without a miss, gives three lives over the cap after a Sharp clear and charges a life more for a miss at Sharp or better (at least 3.65 lives won and spent per life lost). Rules 109 (2026-11-27): relics that decide the run. The store ablation found store-on and store-off reached the same depth, because most relics multiplied score and a run ends on the one floor whose misses pass the bank’s cap. So the four Hearts became four different relics acting on that floor - the Cinder Heart lights the cards beside an Ember match, the Tide Heart forgives two misses a floor that turn a Tide card, the Moss Heart gives a lost life back on a Moss match twice a floor, the Bone Heart shows one card on a Bone match - the Frenzy Dial holds a life above the cap for every two Flurry grabs (up to two a floor), and Second Wind forgives one miss a floor. Each records a trigger the board shows. Twin Hearts, the Gilded Heart and the Hearts’ and Dial’s awakenings retire with the score rule they read. A stop sells a life once at the gold held when the purse is short and the bank holds under half its cap (R11). Older rules are untouched.'
    },
    {
        id: 'surface.codex',
        verdict: 'changed',
        generation: 261,
        gone: ['Destroy pair', 'Remove stray'],
        present: ['MECHANICS_GLOSSARY_TERMS'],
        note: 'Eleven entries still taught Destroy and Stray the day after both were removed: findables, powers, dense pickups, shifting spotlight, charges, perfect memory, recall focus, the scholar objective and the scholar contract. Gen 213 re-read the glossary against the powers that exist and found nothing left teaching either.'
    },
    {
        id: 'surface.audio',
        verdict: 'changed',
        generation: 261,
        gone: ['destroy-pair', 'stray-power'],
        present: ['SFX_SAMPLE_KEYS'],
        note: 'Two sampled effects and their manifest rows went with the powers that played them, along with the OGG and WAV files. The audio coverage gate confirms every remaining cue has a manifest entry and a file, and Gen 213 re-read the manifest: eleven entries, none of them named for a power that no longer exists.'
    },
    {
        id: 'surface.removed_powers',
        verdict: 'removed',
        generation: 261,
        gone: ['destroyPairCharges', 'strayRemoveCharges'],
        note: 'Destroy could never be pressed - no code path grants a charge - and Stray had only one legal target left, the wild joker, so pressing it deleted the player’s own wild match. Recorded in docs/REMOVED_POWERS.md, and Gen 213 re-greps both charge fields to prove the removal has not quietly come back.'
    }
];

export const systemRefinementLedgerById = (): Map<string, SystemRefinementEntry> =>
    new Map(SYSTEM_REFINEMENT_LEDGER.map((entry) => [entry.id, entry]));

/** Graph mechanics with no ledger entry: systems nobody has said anything about. */
export const unexaminedSystemIds = (): string[] => {
    const ledger = systemRefinementLedgerById();
    return gameplayInteractionGraph.mechanics.map((mechanic) => mechanic.id).filter((id) => !ledger.has(id));
};

/** Ledger entries naming a mechanic the graph does not have, excluding the `surface.` ids. */
export const strandedLedgerIds = (): string[] => {
    const known = new Set(gameplayInteractionGraph.mechanics.map((mechanic) => mechanic.id));
    return SYSTEM_REFINEMENT_LEDGER.map((entry) => entry.id).filter(
        (id) => !known.has(id) && !id.startsWith('surface.')
    );
};

/**
 * Entries carrying no evidence a test can re-check: a sentence and nothing behind it.
 *
 * There is deliberately no exemption. A system argued exempt from the census - the memorize window,
 * the run frame, the tuning simulation - is exempt from being *counted*, not from being checked,
 * and each of the three names something whose presence says the argument still holds.
 */
export const unevidencedLedgerIds = (): string[] =>
    SYSTEM_REFINEMENT_LEDGER.filter(
        (entry) => !entry.counter && (entry.gone?.length ?? 0) === 0 && (entry.present?.length ?? 0) === 0
    ).map((entry) => entry.id);

/** Entries last walked before the current sweep: a verdict about a game that has since moved. */
export const staleLedgerIds = (): string[] =>
    SYSTEM_REFINEMENT_LEDGER.filter((entry) => entry.generation < SYSTEM_REFINEMENT_SWEEP_GENERATION).map(
        (entry) => entry.id
    );
