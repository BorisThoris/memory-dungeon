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
    mechanicBlockSlot('core.board_turn_resolution'),
    mechanicBlockSlot('objective.floor_clear'),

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
    mechanicBlockSlot('phase.memorize'),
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
    mechanicBlockSlot('safety.softlock_fairness'),
    mechanicBlockSlot('findable.score_glint'),
    mechanicBlockSlot('findable.meteor_shard'),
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
    mechanicBlockSlot('economy.score_and_rewards'),
    mechanicBlockSlot('stats.session_tracking'),

    // ---- Run shape, setup and persistence. -----------------------------------------------------
    mechanicBlockSlot('progression.run_flow'),
    mechanicBlockSlot('progression.run_setup'),
    mechanicBlockSlot('mode.wild_run'),
    mechanicBlockSlot('inventory.mutator_loadout'),
    mechanicBlockSlot('inventory.contract_loadout'),
    mechanicBlockSlot('persistence.run_summary'),

    // ---- The machinery around the game. --------------------------------------------------------
    mechanicBlockSlot('core.gameplay_commands'),
    mechanicBlockSlot('feedback.gameplay_hud'),
    mechanicBlockSlot('simulation.gameplay_replay'),
    mechanicBlockSlot('simulation.build_evaluation'),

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
