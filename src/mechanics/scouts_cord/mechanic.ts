import { defineMechanic } from '../define';

/**
 * Scout's Cord (rules 117, `relic-pool-wayfinding.ts`): until the first match after a floor's study, up to two misses
 * cost nothing. Built and held back: no shelf offers it and, given, it never acts (`WAYFINDING_POOL_READY`).
 *
 * Written by `yarn new:mechanic inventory.scouts_cord`. The rules stay in src/shared; this file is the relic's graph
 * node and edges, ledger entry, census answer, hall rooms and Codex reference (docs/internal-wiki/MECHANIC_BLOCKS.md).
 */
export default defineMechanic({
    id: 'inventory.scouts_cord',
    node: {
        label: 'Scout\'s Cord',
        kind: 'inventory',
        role: 'built_and_held_back_misses_before_the_first_match_after_the_study_cost_nothing_up_to_two_a_floor',
        evidence: ['src/shared/relic-pool-wayfinding.ts', 'src/shared/relic-pool-rules.ts', 'src/shared/miss-bank.ts'],
        reads: ['relics', 'runRulesVersion', 'relicPoolFloorState', 'relicUsesThisFloor', 'timerState'],
        writes: ['relicPoolFloorState', 'relicUsesThisFloor', 'relicTriggers'],
        enables: [],
        blocks: [],
        softlockGuards: ['once-a-floor-limits'],
        tests: ['src/shared/relic-pool-wayfinding.test.ts', 'src/shared/test-hall-rooms.test.ts']
    },
    edges: [
        { source: 'progression.store_stop', target: 'inventory.scouts_cord', kind: 'grants', label: 'the Scout\'s Cord would be bought at the stop from rules 117, once ready (held back)' },
        { source: 'inventory.scouts_cord', target: 'economy.miss_bank', kind: 'modifies', label: 'a miss before the floor\'s first match is forgiven, twice a floor' },
        { source: 'inventory.scouts_cord', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the forgiven miss\'s trigger chip on the two cards' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 296,
        present: ['scoutsCord', 'SCOUTS_CORD_FREE_MISSES', 'scoutsCordOpen', 'poolMissWaiver', 'waiveMiss'],
        note: 'Rules 117 (2026-12-08): the Scout’s Cord, built and held back. Until the first match after a floor’s study, up to two misses cost nothing (a pair grabbed in a Flurry does not close it), asked before the rules-109 relics forgive a miss. Gifted with the store off (`yarn soak --relic-value`, 200 seeds, bases 31337 and 777001, the informed players scouting while it is open) it gained +0.50 / +0.26 floors for the informed-average player and +1.14 / +1.91 for the informed-careful one, and paid back in a median 5 to 9 floors (R9 asks for 2): a player who remembers the study matches before the Cord’s misses come. It stays off the shelf.'
    },
    census: {
        exemption: {
            generation: 296,
            reason: 'The Scout\'s Cord is held back: no shelf offers it, so no run, census or soak player can hold it. The unit tests ready it and hold the free misses, the first match that closes it, the Flurry grab that does not, the order before Second Wind and the rules-117 gate; the relic-value soak gifts it with --include-held.'
        }
    },
    hall: { checkedElsewhere: 'Held back: no run can hold it, so a hall room would walk a relic that never acts. relic-pool-wayfinding.test.ts readies it and walks its rules through the real turn seams.' },
    codex: { see: [{ list: 'core', topic: 'store' }] }
});
