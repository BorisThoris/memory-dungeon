import { defineMechanic } from '../define';

/**
 * Endless Rent: past the warden every floor owes a score rising each cycle a clear that pays less ends the run.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'hazard.endless_rent',
    node: {
        label: 'Endless Rent',
        kind: 'hazard',
        role: 'past_the_warden_every_floor_owes_a_score_rising_each_cycle_a_clear_that_pays_less_ends_the_run',
        evidence: [
            'src/shared/endless-rent-rules.ts',
            'src/shared/floor-clear-transition.ts',
            'src/renderer/components/RunShell.tsx'
        ],
        reads: ['endless', 'floorScore', 'boardLevel'],
        writes: ['runStatus'],
        enables: [],
        blocks: [],
        softlockGuards: ['rent-is-a-score-never-a-clock'],
        tests: ['src/shared/endless-rent-rules.test.ts', 'src/shared/test-hall-rooms.test.ts']
    },
    edges: [
        {
            source: 'hazard.endless_rent',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the rent and what the floor has paid, in the milestone cell, and THE DEPTHS COLLECT on the results'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 275,
        present: ['endlessRentForFloor', 'settleEndlessRent', 'endlessRentDue', 'rent_unpaid', 'ENDLESS_RENT_SHARE'],
        counter: 'deep.rentOwed',
        note: 'Rules 93 census (2026-10-25): 0.130 on the forty-floor Descent. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.091 of a run’s floors. Endless\u2019s rent (2026-10-20, DGE-006): past the Warden every floor owes a score, half of what its pairs pay cleared at the Clean rung from a standing start, the share rising 1.25x a cycle; a clear that pays less ends the run (THE DEPTHS COLLECT). A score bar, never a clock: the run bar shows the rent and what the floor has paid in the milestone\u2019s place. Measured on 80 soak runs to floor 100, the slowest tenth of floors pay 4.2 to 6.1 references at every depth, so a clean floor pays the rent to cycle 4 and the soak\u2019s careful player starts falling short near cycle 11.'
    },
    census: { deepCounters: ['deep.rentOwed'] },
    hall: { rooms: ['endless-rent-unpaid', 'endless-rent-paid', 'feat-endless-floor'] },
    codex: { none: 'The Codex has no entry for Endless Rent yet: it acts only past the Warden, in Endless.' }
});
