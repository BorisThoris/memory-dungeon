import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * The magpie: takes back a cleared pair on every third mismatch of the run.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'hazard.magpie_thief',
    node: {
        label: 'The magpie',
        kind: 'hazard',
        role: 'takes_back_a_cleared_pair_on_every_third_mismatch_of_the_run',
        evidence: [
            'src/shared/magpie-rules.ts',
            'src/shared/turn-mismatch-rules.ts',
            'src/shared/floor-mutator-schedule.ts',
            'src/shared/board-turn-event-facts.ts',
            'src/shared/sleeper-rules.ts'
        ],
        reads: ['activeMutators', 'mismatches', 'tileStates', 'pairKeys', 'runSeed'],
        writes: ['tileStates', 'magpieTheftsThisFloor', 'sleepingPairs'],
        enables: [],
        blocks: [],
        softlockGuards: [
            'steals-only-cleared-pairs',
            'lands-only-on-hidden-cells',
            'returns-the-pair-in-place-when-there-is-nowhere-to-land'
        ],
        tests: ['src/shared/magpie-rules.test.ts', 'src/shared/run-occupancy-simulation.test.ts']
    },
    edges: [
        {
            source: 'hazard.magpie_thief',
            target: 'core.board_turn_resolution',
            kind: 'consequence',
            label: 'a third mismatch of the run puts a cleared pair back face down'
        },
        {
            source: 'inventory.mutator_loadout',
            target: 'hazard.magpie_thief',
            kind: 'gates',
            label: 'only a floor carrying magpie_thief has a bird on it'
        },
        {
            source: 'hazard.magpie_thief',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the turn announcement says the bird took a pair back'
        },
        {
            source: 'hazard.magpie_thief',
            target: 'board.sleepers',
            kind: 'modifies',
            label: 'from rules 124 a Sleeper the bird takes back while it sleeps leaves the sleeping list'
        }
    ],
    ledger: {
        counter: 'magpieThefts',
        verdict: 'changed',
        generation: 261,
        note: 'Rules 98 census (2026-10-27): 0.004 x 0.00 with rule floors grown by depth. Rules 95 census (2026-10-26): 0.003 x 0.00 with Element pairs. Rules 93 census (2026-10-25): 0.002 x 0.00 on the forty-floor Descent. Rules 81 census (2026-10-22): 0.015 x 0.02 after the Keeper reseed. Rules 80 census (2026-10-21): 0.024 x 0.03 after the Masks reseed. Rules 75 census (2026-10-21): 0.022 x 0.02 after the boss-doors reseed. Rules 73 census (2026-10-21): 0.018 x 0.02 after the miss bank reseed. Rules 68 census (2026-10-18): 0.019 x 0.02 after the Miser\u2019s Purse reseed. Rules 66 census (2026-10-18): 0.021 x 0.02 after the reseed that brought the Curios. Looking-glass census (2026-10-17): 0.020 x 0.02 after the looking-glass hall took floor 9 of the first cycle. Rules 65 census (2026-10-15): 0.016 x 0.02 over the forty-run census (960 floors). Rules 65 census (2026-10-15): 0.021 x 0.03 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.021 x 0.02. Rules 62 census (2026-10-07): 0.025 x 0.04 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.008 x 0.01 after the rules-version reseed. Rules 55 census (2026-10-03): 0.013 x 0.01 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.017 x 0.02 after the elemental cast rules and deal reseed. Ladder carry census (2026-09-29): 0.017 x 0.02, once the whole chain ladder began crossing floors. Rules 51 census (2026-09-28): 0.025 x 0.03 with the starter bomb and rules-version reseed. Re-measured 2026-09-23 after the pop was capped by rung (docs/CHAIN_CHUNK_FEVER_DESIGN.md §13): 0.029 x 0.03, a floor takes twice the turns, so the third miss of the run arrives while the bird\'s floor is still open. Before:Occupancy 0.008 across whole runs, banded rare, and until Gen 208 it had no counter at all and was not in the interaction graph - so the ledger claim to cover every system had never covered the one mechanic that takes finished work back off the player. The floor census reads it SILENT, true of 240 first floors and false of the game: the bird arrives on every third mismatch OF THE RUN, so a census that restarts every floor almost never reaches it. It is announced when it steals (Gen 113) and the graph now records that reader. Gen 260 took it from 0.013 to 0.008: the breather it rides deals two suits now, so the floor ends in fewer turns and the bird’s every-third-miss trigger lands on it less often. Still reachable and still banded by the run census, but the nest is the wrong floor for it now - a thief is not relief, and a pressure floor would give it more to take.'
    },
    census: { counters: ['magpieThefts'] },
    hall: { rooms: ['magpie'] },
    codex: {
        mutator: {
            id: 'magpie_thief',
            title: tr.s('The magpie'),
            description:
                tr.s('Something bright-eyed is nesting on this floor. Every **third miss** it drops in, takes a **pair you already cleared**, and hides it again somewhere you have never looked. Your **score keeps the points** — what it takes is the knowing.')
        }
    }
});
