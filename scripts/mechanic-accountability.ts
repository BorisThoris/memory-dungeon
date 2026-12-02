/**
 * Every mechanic the game declares has to answer for itself.
 *
 * The interaction graph names the game's mechanics and the occupancy census watches its counters.
 * Nothing joined the two, and the gap is where this repo's most expensive failures have lived: the
 * pop shipped dead for six floors, and the ripple went from 7% of breaks to zero and stayed there
 * for three generations.
 *
 * The third example this comment used to give was the magpie - "taking back cleared pairs with no
 * counter, no graph node and no test that it ever happens in a real run". Gen 194 wrote that down
 * and left it there; Gen 208 closed it, and the closing is worth keeping because of how the bird
 * read once it was counted: SILENT across 240 floors of the floor census, 0.013 across whole runs.
 * It arrives on every third mismatch OF THE RUN, so an instrument that starts a new run every floor
 * cannot see it at all. A mechanic can be counted and still be invisible if the counting is done
 * over the wrong unit.
 *
 * None of those were bugs a unit test could see. Every one had passing tests, because a fixture is
 * built to make the rule fire, which is exactly what hides a rule that never fires on a real board.
 *
 * So this audit walks the graph and asks three questions of every mechanic:
 *
 * 1. **Does anything count it?** Either a `RunState` counter is in the occupancy census, or the
 *    mechanic is exempt with a written reason. An exemption is a debt with a name on it, not a
 *    pass: the list below is meant to shrink.
 * 2. **Does its evidence exist?** A mechanic pointing at a deleted module is a graph that lies,
 *    and a graph that lies is worse than no graph.
 * 3. **Does it carry tests, and do they exist?**
 *
 * Run it with `yarn audit:mechanic-accountability`. It is in `gate:systems`, so a new mechanic
 * cannot ship without answering, and a mechanic whose module is deleted cannot linger.
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { gameplayInteractionGraph } from '../src/shared/gameplay-interaction-graph';
import { SYSTEM_OCCUPANCY_COUNTERS } from '../src/shared/system-occupancy-simulation';
import { DEEP_OCCUPANCY_COUNTERS } from '../src/shared/deep-census';
import { assembleRecord } from '../src/mechanics/assemble';
import { MECHANIC_BLOCKS } from '../src/mechanics/index';
import { mechanicBlockSlot } from '../src/mechanics/define';

const ROOT = resolve(import.meta.dirname, '..');

/**
 * Which census counter stands for which mechanic. A mechanic can share a counter with another -
 * the chain, the chunk and Fever are one node and three counters - but a counter that stands for
 * nothing is as bad as a mechanic that is counted by nothing.
 */
/**
 * Which census row each mechanic points at. The values are counter **ids**, not `RunState` field
 * names: since Gen 199 two passes can watch the same field for different systems - the tooled
 * player spends a row/swap charge on a row shuffle, the setup player spends the same charge on a
 * tile swap - so the field alone is not an identity.
 */
/**
 * The deep census (`deep-census.ts`, DGE-027): the mechanics the Descent deals past floor 24, each
 * answered by a counter the reference player meets on the way to the Warden. Until 2026-10-23 every
 * one of these carried an exemption saying the census stopped at floor 24.
 */
export const MECHANIC_DEEP_CENSUS_COUNTERS: Record<string, readonly string[]> = assembleRecord<readonly string[]>('the deep census map', {
    'hazard.keeper': ['deep.keeperSwaps'],
    'hazard.cartographer': ['deep.cartographerTurns'],
    'hazard.warden': ['deep.wardenRedeals'],
    'board.masks': ['deep.masksDropped'],
    'board.sleepers': ['deep.sleepersWoken'],
    'board.spiral': ['deep.spiralRings'],
    'board.dread_composition': ['deep.dreadBuys'],
    // 2026-10-24: with each seed's realm, a Depth that walks the ladder, Endless past the Warden and a player
    // who presses the verbs, the deep census reaches the rest of the pack.
    'board.fold': ['deep.foldFloors'],
    'board.match_rule': ['deep.matchRuleFloors'],
    'board.flurry': ['deep.flurryGrabs'],
    'board.layers': ['deep.layerFloors'],
    'progression.dread': ['deep.dreadAwake'],
    'board.learned_rule': ['deep.learnedRules'],
    'progression.depths': ['deep.depthRules'],
    'hazard.endless_rent': ['deep.rentOwed'],
    'progression.boss_reward': ['deep.bossRewards'],
    'power.hold': ['deep.holdReleases'],
    'power.carve': ['deep.carvesSpent'],
    'power.reprise': ['deep.reprises']
}, MECHANIC_BLOCKS, (block) => ('deepCounters' in block.census ? [block.id, block.census.deepCounters] : null));

/**
 * The census rows written here, plus each mechanic block's `census.counters`
 * (`src/mechanics/<name>/mechanic.ts`); a migrated mechanic leaves a `mechanicBlockSlot`.
 */
export const MECHANIC_CENSUS_COUNTERS: Record<string, readonly string[]> = assembleRecord<readonly string[]>('the census map', {
    'board.chain_chunk_fever': ['chunkBreaks', 'chunkPairsDropped', 'feverBreaks'],
    'board.cleanup': ['matchResolutions'],
    'core.board_turn_resolution': ['matchResolutions'],
    'economy.score_and_rewards': ['recallMatches'],
    'findable.score_glint': ['findablesClaimed'],
    'objective.floor_clear': ['matchResolutions'],
    'stats.session_tracking': ['recallMistakes'],
    // Gen 216: countable since the run census shipped at Gen 207; see the exemption note below.
    'objective.featured_streak': ['featuredStreak'],
    'hazard.magpie_thief': ['magpieThefts'],
    'hazard.restless_floor': ['restlessDrifts'],
    'hazard.skittish_cards': ['skittishFlinches'],
    'board.wanderers': ['wandererSteps'],
    'board.lantern_light': mechanicBlockSlot('board.lantern_light'),
    'hazard.looking_glass': ['lookingGlassTurns'],
    'board.combo_heat_perks': ['heatPerkTurns'],
    'board.n_back_anchor': ['anchorClaims'],
    'power.peek': ['peek'],
    'power.shuffle': ['shuffle'],
    'power.region_shuffle': ['regionShuffle'],
    'power.undo_resolve': ['undo'],
    'inventory.peek_charge': ['peek'],
    'inventory.shuffle_charge': ['shuffle'],
    'inventory.region_shuffle_charge': ['regionShuffle'],
    'inventory.undo_charge': ['undo'],

    /* The setup pass (Gen 199): every mechanic a run setup puts on the board, and the traits. */
    'power.flash_pair': ['flashPair'],
    'power.wild_match': ['wildMatch'],
    'power.tile_swap': ['tileSwap'],
    'power.gambit': ['gambit'],
    'power.pin': ['pin'],
    'inventory.flash_pair_charge': ['flashPair'],
    'inventory.wild_match_token': ['wildMatch'],
    'inventory.gambit_token': ['gambit'],
    'board.wild_joker_tile': ['wildMatch'],
    'mode.wild_run': ['wildMatch'],
    'progression.run_setup': ['wildMatch'],
    'trait.echo': ['trait.echo'],
    'trait.heavy': ['trait.heavy'],
    'trait.conduit': ['trait.conduit'],
    'trait.stasis': ['trait.stasis']
}, MECHANIC_BLOCKS, (block) => ('counters' in block.census ? [block.id, block.census.counters] : null));

/**
 * Mechanics the census cannot reach, each with the reason, because "why is this uncounted" is the
 * whole question. Every line here is work someone has not done yet.
 *
 * Gen 216 took one out, and how it read is the reason to re-read the rest. `objective.featured_streak`
 * said "spans floors, and the census resets between them - needs the run-level census (task Gen
 * 150)". That census shipped at Gen 207. The line went on excusing the mechanic for eight
 * generations after the blocker it named was gone, because nothing re-reads an exemption: an
 * exemption that names its own blocker is a debt with a due date on it, and nothing was checking
 * the dates. Every line below is now suspect in the same way until someone looks.
 *
 * The big one is the reference player. The census plays real generated floors, but it only ever
 * flips pairs: it never spends a charge, never arms a power, never picks a loadout. So every power
 * and every inventory charge is invisible to it - not because the game does not have them, but
 * because the thing playing the game does not use them. Fixing that means a census player that
 * spends its charges, which is its own generation.
 */
export interface MechanicCensusExemption {
    /** The generation this argument was last read against the game, not the day it was written. */
    readonly generation: number;
    readonly reason: string;
}

/**
 * The generation every exemption below was last re-read against the game as it stands.
 *
 * Gen 217. Gen 216 took `objective.featured_streak` off this list and found why it had survived:
 * its reason named the run-level census as a blocker, that census shipped at Gen 207, and the line
 * went on excusing the mechanic for eight generations. Nothing re-reads a reason once it is
 * written - the summary line counts exemptions, and a count cannot tell a live argument from a
 * dead one.
 *
 * So each line now carries the generation it was last read, and the gate requires all of them to
 * be at or after this constant. Raising it is the act of re-reading all ten; a reason that has
 * gone stale in the meantime has to be rewritten or paid off, because the alternative - a number
 * that goes up while the arguments underneath it rot - is what this list already did once.
 */
export const MECHANIC_CENSUS_EXEMPTION_SWEEP_GENERATION = 217;

/**
 * Mechanics the census cannot reach, each with the reason, because "why is this uncounted" is the
 * whole question. Every line here is work someone has not done yet.
 *
 * Gen 217 re-read all ten. Two were describing a game that had moved:
 *
 * - `inventory.mutator_loadout` said "a run setup, chosen before the first floor and unchanged by
 *   any of them". The floor schedule hands a *different* mutator to every floor - wide recall,
 *   short memorize, findables floor, silhouette twist, n-back anchor, the magpie, sticky fingers,
 *   category letters on floors one to eight of seed 42001. It is a per-floor selection and has
 *   been for a long time.
 * - `persistence.run_summary` said "written once when a run ends; the census plays floors, not
 *   runs". The census has played runs since Gen 207. The exemption survives, but for the opposite
 *   reason to the one written down: no censused run ever *ends*. All ten reference runs reach the
 *   floor cap at 24 without a game over, which is its own reading of the game at a 15% miss rate.
 *
 * The other eight arguments held, and are restated in current terms rather than left as they were.
 */
export const MECHANIC_CENSUS_EXEMPTIONS: Record<string, MechanicCensusExemption> = assembleRecord<MechanicCensusExemption>('the census exemptions', {
    'core.gameplay_commands': {
        generation: 217,
        reason: 'The command bus every other mechanic runs on, so every counter in the census is already a count of it; a row of its own would be the census counting itself.'
    },
    'feedback.gameplay_hud': {
        generation: 217,
        reason: 'A projection of the run rather than an event in it. Its coverage gate is the HUD reach test, which holds every feedback branch to an announcement the game can actually produce.'
    },
    'persistence.run_summary': {
        generation: 217,
        reason: 'Written once when a run ends, and no censused run ends: all ten reference runs reach the floor cap at 24 without a game over, so there is no summary for the census to see. The save-field policy gate covers the shape instead.'
    },
    'phase.memorize': {
        generation: 217,
        reason: 'Every floor opens with it, so a counter would read 1.00 on every row and prove nothing. What can be pressed is pressed: the mutator-effect audit moves the window and requires the change to show.'
    },
    'progression.run_flow': {
        generation: 217,
        reason: 'The frame the census itself steps, so it cannot observe the thing stepping it. The endless simulation clearing 1.00 of floors at every miss rate is what stands behind it instead.'
    },
    'safety.softlock_fairness': {
        generation: 217,
        reason: 'A guarantee rather than an occurrence: a counter would read zero on a healthy game and zero on a broken one. Its gate is the softlock seed sweep, which proves it never fails.'
    },
    'simulation.build_evaluation': {
        generation: 217,
        reason: 'A tool for tuning the game rather than a rule inside it; it feeds the long-run depth gate, so a broken evaluator fails a gate rather than quietly agreeing with whatever it is asked.'
    },
    'simulation.gameplay_replay': {
        generation: 217,
        reason: 'A tool for verifying the game rather than a rule inside it; its own gate is the 384-step deterministic, schema-clean run.'
    },
    'inventory.contract_loadout': {
        generation: 217,
        reason: 'Chosen at run creation and unchanged by any floor, and no census pass takes a contract - so the census could only ever report it absent. What it gates is censused: the shuffle charges it forbids each carry a row.'
    },
    'economy.miss_bank': {
        generation: 262,
        reason: 'Every run has it and the census never ends one: its reference runs reach the floor cap. What proves grants happen and hold their rules is the whole-run soak, which checks the cap and the three-floor shelf on every action and requires grants to occur.'
    },
    'economy.gold': {
        generation: 262,
        reason: 'Paid at every floor clear, so a floor counter would read the clear rate back. The whole-run soak requires gold to be earned and holds every purchase to its exact price.'
    },
    'progression.store_stop': {
        generation: 262,
        reason: 'The census players never shop, so a row would read zero on a working store. The whole-run soak shops at every stop it reaches, rerolls, sells and sets aside and counts each, and the store-stop, stop-reroll, stop-sell, stop-hold and stop-synergy hall rooms walk them.'
    },
    'power.bomb': {
        generation: 262,
        reason: 'Bombs are only bought at the store and the census players never shop. The whole-run soak throws them and requires one to land; two test hall rooms walk the aim and the last-pair guard.'
    },
    'inventory.relic_evolutions': {
        generation: 295,
        reason: 'Retired from rules 116: no new run offers an evolution and no blueprint drops, so the deep census counter that watched them was removed. A run begun before keeps them; the soak requires that none is bought and no blueprint drops at rules 116, and the evolution-at-camp and no-evolution-at-116 rooms walk both sides.'
    },
    'inventory.rarity_ranks': {
        generation: 295,
        reason: 'Ranked offers are only bought at the store and the census players never shop. The whole-run soak counts the ranked relics bought by rarity and holds each purchase to its offer, and the stop-rarity-rank and stop-no-held-ranks rooms walk the offer and the missing ranks row.'
    },
    'power.sweep': {
        generation: 294,
        reason: 'Sweeps are only bought at the store and the census players never shop. The whole-run soak buys and spends them and requires both, and the sweep, sweep-last-pair and sweep-no-pair hall rooms walk the pick and the guards.'
    },
    'power.inscribe': {
        generation: 294,
        reason: 'Inscriptions are only bought at the store and ask for pairs the player has turned, which the census players never track. The whole-run soak buys and spends them and requires both, and the inscribe and inscribe-unseen rooms walk the mark and its refusals.'
    },
    'hazard.void_spew': {
        generation: 264,
        reason: 'The void needs a combo of Inferno or better to die on a miss, and the floor census starts every floor cold. The whole-run soak requires the void to spit, and the void-spew room walks the new pairs, the reshuffle and the matched count.'
    },
    'board.turncoat_pair': {
        generation: 265,
        reason: 'Retired from rules 108: no new run deals a Turncoat, and the whole-run soak now requires that none is ever dealt. A run begun before keeps dealing it at the floor transition from floor five; its three soak invariants still hold over any that stands, and the turncoat room walks every kind of turn.'
    },
    'findable.hourglass_pair': {
        generation: 265,
        reason: 'An Hourglass is dealt at the floor transition, which the floor census does not run, and its prize is gold the census players never count. The whole-run soak requires one caught and one run out, and two hall rooms walk the catch and the run-out.'
    },
    'hazard.colossus': {
        generation: 265,
        reason: 'The Colossus stands only on boss floors and its cycle is the deck the realm dealt; the floor census builds realm-free floors with no boss tag. The whole-run soak requires one to be felled and one to split, and the colossus room walks the hit, the chip, the turn of element and the split.'
    },
    'power.ignition_zone': {
        generation: 264,
        reason: 'The Zone is ignited by the player at Inferno or better, and the census players never spend a combo on anything. The whole-run soak ignites it on half the turns it may, walks its flips and requires a Zone to open and to match a pair; the zone room walks the burn, the free flips, the resolve, the miss and the bonus.'
    },
    'inventory.relics': {
        generation: 262,
        reason: 'Relics are only bought at the store and the census players never shop. The whole-run soak requires a relic to be bought, and the Deep Pockets and Long Look rooms walk their effects.'
    },
    'inventory.deciding_relics': {
        generation: 294,
        reason: 'The rules-109, rules-112 and rules-114 relics act only once bought at the stop, and the census players never shop. Their own hall rooms walk each one that ships at two seeds (the trait relics of rules 114 on boards that carry the trait they read, since the census deals traits only from floor 4), the unit tests hold the once-a-floor limits and the cap and keep the eleven held-back pool relics tested off the shelf, the whole-run soak buys every ready one, and the relic-value soak gifts each one and counts its triggers.'
    },
    'board.element_groups': {
        generation: 267,
        reason: 'A cast happens on realm floors and the census builds realm-free floors to measure the pair curve. The whole-run soak counts casts and requires them, and was used to set the holds (popped groups only, one card, one turn of frost); four test hall rooms walk fire, water, frost and grove.'
    },
    'board.realm_sway': {
        generation: 266,
        reason: 'The sway lives on realm floors and the census builds realm-free floors to measure the pair curve. The whole-run soak counts tips across its runs and requires one to happen, and the sway room in the test hall walks a tip, a lean from nothing and a miss wiping it.'
    },
    'board.realm_weather': {
        generation: 265,
        reason: 'The census builds each floor fresh with no realm, because it measures the pair curve and the par it is judged against. The whole-run soak plays every realm through its doors, requires weather, frostbite, a raging backlash, a doused fire and a cut vine to happen, and checks after every action that a turnable pair remains; a test hall room walks each realm.'
    },
    'findable.meteor_shard': {
        generation: 268,
        reason: 'The census counts findables claimed as one channel and the shard is one of two kinds in it; the whole-run soak claims shards across its runs, and the item-drop tests read a claimed shard off the journal.'
    },
    'inventory.meteor_charge': {
        generation: 268,
        reason: 'The census players never spend a meteor, which is aimed by the player. Its strike is covered by the meteor rules and the item-effects tests, which check the impact recipe, its timing and its trauma.'
    },
    'board.element_alchemy': {
        generation: 268,
        reason: 'Alchemy answers elements on realm floors, and the census builds realm-free floors to measure the pair curve. The whole-run soak counts empowered and neutralized cards across its runs and requires both, and the kin and counter rooms in the test hall walk a card drinking frost and paying for it and a fire card melting a frostbite.'
    },
    'findable.curio': {
        generation: 270,
        reason: 'A Curio is a score glint turned over by its own roll, and the census counts findables claimed as one channel. The whole-run soak requires Curios to be claimed across its runs, and the curio room in the test hall walks a claim putting a crucible in hand.'
    },
    'inventory.crucible_charge': {
        generation: 270,
        reason: 'Crucibles come only from Curios and are aimed by the player; the census players never spend one. The whole-run soak uses every crucible it is given and holds each to one charge and one more pair gone, and two hall rooms walk the melt and the last-pair guard.'
    },
    'inventory.storm_glass_charge': {
        generation: 271,
        reason: 'Storm glasses come only from Curios and are broken by the player; the census players never spend one. The whole-run soak breaks every glass it is given and holds each to one charge with the weather clock untouched, and two hall rooms walk a called springtide and the glass dark off a realm.'
    },
    'inventory.still_bell_charge': {
        generation: 272,
        reason: 'Still bells come only from Curios and are rung by the player when the realm holds cards; the census players never ring one. The whole-run soak rings every bell it can and holds each to one charge with the clock untouched, and two hall rooms walk a thaw answered by a blizzard and a bell with nothing to free.'
    },
    'board.element_resonance': {
        generation: 269,
        reason: 'Resonance, the streak and the reactions live on realm floors, and the census builds realm-free floors to measure the pair curve. The whole-run soak requires a reaction, a stack past five, a card holding more than one charge and a realm deeper than the old cap of three, and checks every turn that a reaction spent a primed streak; eight test hall rooms walk the stacks, each of the six reactions and a deep realm striking back.'
    },
    'economy.realm_travel': {
        generation: 265,
        reason: 'The doors open between floors and the census never walks the stairs through them. The whole-run soak takes a door at every clear and checks that the next floor is built in the realm it walked into and that the realm a floor ended in is always offered.'
    },
    'inventory.mutator_loadout': {
        generation: 217,
        reason: 'Not a run setup - the schedule hands a different mutator to every floor - but a per-floor selection rather than an event, and the census counts what accumulates within a floor. Its accountability is the mutator-effect audit, which presses all ten and requires each to move a channel a player could notice.'
    }
}, MECHANIC_BLOCKS, (block) => ('exemption' in block.census ? [block.id, block.census.exemption] : null));

/*
 * The blanket blind-spot list is empty as of Gen 199, and the empty list is the point.
 *
 * It used to carry three prefixes - `power.`, `inventory.` and `trait.` - which between them
 * excused eighteen of the game's forty-five mechanics from ever answering for themselves. That is
 * not an exemption list, it is a debt register: every line said "the thing playing the game does
 * not use this", which is a statement about the census rather than about the game.
 *
 * Gen 199 paid it off by giving the census a third player - one that starts from a run setup and
 * presses what the setup hands it. Every one of those eighteen now has a counter or an individual,
 * argued line above. The prefix mechanism stays because the next family of mechanics may earn one,
 * and an empty list is easier to defend than a missing one.
 */
const REFERENCE_PLAYER_BLIND: ReadonlyArray<{ prefix: string; reason: string }> = [];

const blindReason = (id: string): string | null =>
    MECHANIC_CENSUS_COUNTERS[id]
        ? null
        : REFERENCE_PLAYER_BLIND.find((entry) => id.startsWith(entry.prefix))?.reason ?? null;

export interface MechanicAccountabilityFinding {
    id: string;
    problem: string;
}

export const auditMechanicAccountability = (): MechanicAccountabilityFinding[] => {
    const findings: MechanicAccountabilityFinding[] = [];
    const censusKeys = new Set<string>([...SYSTEM_OCCUPANCY_COUNTERS, ...DEEP_OCCUPANCY_COUNTERS].map((counter) => counter.id));
    const claimed = new Set<string>();

    for (const mechanic of gameplayInteractionGraph.mechanics) {
        const counters = MECHANIC_CENSUS_COUNTERS[mechanic.id] ?? MECHANIC_DEEP_CENSUS_COUNTERS[mechanic.id];
        const exemption = MECHANIC_CENSUS_EXEMPTIONS[mechanic.id]?.reason ?? blindReason(mechanic.id);

        if (counters && exemption) {
            findings.push({ id: mechanic.id, problem: 'is both censused and exempt; pick one' });
        }
        if (!counters && !exemption) {
            findings.push({
                id: mechanic.id,
                problem: 'has no census counter and no written exemption - nothing proves it ever happens'
            });
        }
        for (const key of counters ?? []) {
            claimed.add(key);
            if (!censusKeys.has(key)) {
                findings.push({ id: mechanic.id, problem: `names census counter "${key}", which the census does not watch` });
            }
        }
        for (const path of mechanic.evidence) {
            if (!existsSync(resolve(ROOT, path))) {
                findings.push({ id: mechanic.id, problem: `points at evidence that does not exist: ${path}` });
            }
        }
        if (mechanic.tests.length === 0) {
            findings.push({ id: mechanic.id, problem: 'carries no tests' });
        }
        for (const path of mechanic.tests) {
            if (!existsSync(resolve(ROOT, path))) {
                findings.push({ id: mechanic.id, problem: `points at a test that does not exist: ${path}` });
            }
        }
    }

    for (const key of censusKeys) {
        if (!claimed.has(key)) {
            findings.push({ id: key, problem: 'is censused but stands for no mechanic in the graph' });
        }
    }

    const declared = new Set(gameplayInteractionGraph.mechanics.map((mechanic) => mechanic.id));
    for (const id of [...Object.keys(MECHANIC_CENSUS_COUNTERS), ...Object.keys(MECHANIC_DEEP_CENSUS_COUNTERS), ...Object.keys(MECHANIC_CENSUS_EXEMPTIONS)]) {
        if (!declared.has(id)) {
            findings.push({ id, problem: 'is listed here but is not a mechanic in the graph any more' });
        }
    }

    return findings;
};

const main = (): void => {
    const findings = auditMechanicAccountability();
    const total = gameplayInteractionGraph.mechanics.length;
    const censused = Object.keys(MECHANIC_CENSUS_COUNTERS).length + Object.keys(MECHANIC_DEEP_CENSUS_COUNTERS).length;
    const exempt = gameplayInteractionGraph.mechanics.filter(
        (mechanic) => MECHANIC_CENSUS_EXEMPTIONS[mechanic.id] != null || blindReason(mechanic.id) != null
    ).length;

    console.log(`mechanics: ${total}  censused: ${censused}  exempt: ${exempt}  unanswered: ${total - censused - exempt}`);
    for (const finding of findings) {
        console.log(`  ${finding.id}: ${finding.problem}`);
    }
    if (findings.length > 0) {
        console.error(`\nMechanic accountability failed: ${findings.length} finding(s).`);
        process.exitCode = 1;
        return;
    }
    console.log('Every mechanic answers for itself');
};

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/gu, '/').split('/').pop() ?? '')) {
    main();
}
