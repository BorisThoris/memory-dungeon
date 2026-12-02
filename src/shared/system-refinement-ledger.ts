import { gameplayInteractionGraph } from './gameplay-interaction-graph';
import { assembleList } from '../mechanics/assemble';
import { blockLedgerEntry, mechanicBlockSlot } from '../mechanics/define';
import { MECHANIC_BLOCKS } from '../mechanics/index';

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

/**
 * The entries written here, plus the mechanic blocks' (`mechanic.ts` in `src/mechanics`): a
 * migrated mechanic leaves a `mechanicBlockSlot` where its entry was, so the printed order holds,
 * and a new block's entry is appended (`docs/internal-wiki/MECHANIC_BLOCKS.md`).
 */
export const SYSTEM_REFINEMENT_LEDGER: readonly SystemRefinementEntry[] = assembleList<SystemRefinementEntry>('the refinement ledger', [
    // ---- The cascade: the loop the game is actually about. -------------------------------------
    mechanicBlockSlot('board.chain_chunk_fever'),
    mechanicBlockSlot('board.cleanup'),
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
    mechanicBlockSlot('trait.echo'),
    mechanicBlockSlot('trait.heavy'),
    mechanicBlockSlot('trait.conduit'),
    mechanicBlockSlot('trait.stasis'),

    // ---- The powers a player can press. --------------------------------------------------------
    mechanicBlockSlot('power.peek'),
    mechanicBlockSlot('power.pin'),
    mechanicBlockSlot('power.flash_pair'),
    mechanicBlockSlot('power.tile_swap'),
    mechanicBlockSlot('power.shuffle'),
    mechanicBlockSlot('power.region_shuffle'),
    mechanicBlockSlot('power.undo_resolve'),
    mechanicBlockSlot('power.gambit'),
    mechanicBlockSlot('power.wild_match'),

    // ---- The charges behind those powers. ------------------------------------------------------
    mechanicBlockSlot('inventory.peek_charge'),
    mechanicBlockSlot('inventory.shuffle_charge'),
    mechanicBlockSlot('inventory.region_shuffle_charge'),
    mechanicBlockSlot('inventory.flash_pair_charge'),
    mechanicBlockSlot('inventory.undo_charge'),
    mechanicBlockSlot('inventory.gambit_token'),
    mechanicBlockSlot('inventory.wild_match_token'),
    mechanicBlockSlot('board.wild_joker_tile'),

    // ---- Memory, board and floor. --------------------------------------------------------------
    {
        id: 'phase.memorize',
        verdict: 'confirmed',
        generation: 261,
        present: ['memorizeMs'],
        note: 'Exempt from the census by argument rather than omission: every floor opens with it, so a counter would read 1.00 on every row and prove nothing. What can be checked is that the window is still a run-creation value a mutator can move, which is what the mutator-effect audit presses it through.'
    },
    mechanicBlockSlot('hazard.magpie_thief'),
    mechanicBlockSlot('board.n_back_anchor'),
    mechanicBlockSlot('board.lantern_light'),
    mechanicBlockSlot('hazard.looking_glass'),
    mechanicBlockSlot('board.combo_heat_perks'),
    mechanicBlockSlot('hazard.void_spew'),
    mechanicBlockSlot('board.turncoat_pair'),
    mechanicBlockSlot('findable.hourglass_pair'),
    mechanicBlockSlot('hazard.colossus'),
    mechanicBlockSlot('power.ignition_zone'),
    mechanicBlockSlot('board.element_groups'),
    mechanicBlockSlot('board.realm_sway'),
    mechanicBlockSlot('board.realm_weather'),
    mechanicBlockSlot('board.element_alchemy'),
    mechanicBlockSlot('board.element_resonance'),
    mechanicBlockSlot('economy.realm_travel'),
    mechanicBlockSlot('hazard.skittish_cards'),
    mechanicBlockSlot('hazard.restless_floor'),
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
    mechanicBlockSlot('inventory.relic_evolutions'),
    mechanicBlockSlot('inventory.rarity_ranks'),
    mechanicBlockSlot('progression.boss_reward'),
    mechanicBlockSlot('board.layers'),
    mechanicBlockSlot('board.match_rule'),
    mechanicBlockSlot('board.flurry'),
    mechanicBlockSlot('board.fold'),
    mechanicBlockSlot('board.wanderers'),
    mechanicBlockSlot('board.dread_composition'),
    mechanicBlockSlot('progression.depths'),
    mechanicBlockSlot('board.learned_rule'),
    mechanicBlockSlot('board.spiral'),
    mechanicBlockSlot('board.sleepers'),
    mechanicBlockSlot('board.masks'),
    mechanicBlockSlot('power.reprise'),
    mechanicBlockSlot('power.carve'),
    mechanicBlockSlot('power.hold'),
    mechanicBlockSlot('hazard.endless_rent'),
    mechanicBlockSlot('hazard.cartographer'),
    mechanicBlockSlot('hazard.keeper'),
    mechanicBlockSlot('hazard.warden'),
    mechanicBlockSlot('progression.dread'),
    mechanicBlockSlot('inventory.still_bell_charge'),
    mechanicBlockSlot('inventory.storm_glass_charge'),
    mechanicBlockSlot('findable.curio'),
    mechanicBlockSlot('inventory.crucible_charge'),
    mechanicBlockSlot('inventory.meteor_charge'),
    mechanicBlockSlot('objective.featured_streak'),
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
    mechanicBlockSlot('progression.run_setup'),
    {
        id: 'mode.wild_run',
        verdict: 'changed',
        generation: 261,
        gone: ['stray-remove'],
        present: ['CHAOS_MUTATORS'],
        note: 'The one surviving setup flavour, and after Gen 111 it is a setup rather than a mode: the catalog now offers Classic and Pass and Play, and every preset row is the record of where its options went. Gen 213 found that record still crediting Wild with a stray-remove charge, three generations after the charge left, and corrected it to the joker and the three mutators the setup actually builds.'
    },
    mechanicBlockSlot('inventory.mutator_loadout'),
    mechanicBlockSlot('inventory.contract_loadout'),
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
    mechanicBlockSlot('simulation.gameplay_replay'),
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
    mechanicBlockSlot('economy.miss_bank'),
    mechanicBlockSlot('economy.gold'),
    mechanicBlockSlot('progression.store_stop'),
    mechanicBlockSlot('power.bomb'),
    mechanicBlockSlot('power.sweep'),
    mechanicBlockSlot('power.inscribe'),
    mechanicBlockSlot('inventory.relics'),
    mechanicBlockSlot('inventory.deciding_relics'),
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
], MECHANIC_BLOCKS, (block) => [blockLedgerEntry(block)]);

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
