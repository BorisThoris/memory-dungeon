import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * The restless floor: trades hidden cards every third resolved turn escalating while the floor stays open.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'hazard.restless_floor',
    node: {
        label: 'The restless floor',
        kind: 'hazard',
        role: 'trades_hidden_cards_every_third_resolved_turn_escalating_while_the_floor_stays_open',
        evidence: [
            'src/shared/restless-floor-rules.ts',
            'src/shared/board-turn-transition.ts',
            'src/shared/turn-mismatch-rules.ts',
            'src/shared/floor-mutator-schedule.ts',
            'src/shared/board-turn-event-facts.ts'
        ],
        reads: [
            'activeMutators',
            'turnsThisFloor',
            'restlessDriftsThisFloor',
            'tileStates',
            'pairKeys',
            'pinnedTileIds',
            'runSeed'
        ],
        writes: ['tileStates', 'restlessDriftsThisFloor'],
        enables: [],
        blocks: [],
        softlockGuards: [
            'moves-only-hidden-unpinned-cards',
            'trades-cells-without-changing-any-state',
            'holds-still-with-fewer-than-two-loose-cards'
        ],
        tests: ['src/shared/restless-floor-rules.test.ts', 'src/renderer/copy/restlessFloorBeat.test.ts']
    },
    edges: [
        {
            source: 'hazard.restless_floor',
            target: 'core.board_turn_resolution',
            kind: 'consequence',
            label: 'every third resolved turn trades hidden cards\' cells, one more pair each drift up to three'
        },
        {
            source: 'inventory.mutator_loadout',
            target: 'hazard.restless_floor',
            kind: 'gates',
            label: 'only a floor carrying restless_floor drifts'
        },
        {
            source: 'hazard.restless_floor',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the turn announcement says the floor shifted and how many pairs moved'
        },
        {
            source: 'board.wanderers',
            target: 'hazard.restless_floor',
            kind: 'synergy',
            label: 'on a restless floor the drift moves first and the Wanderers step after it, from the same seed'
        }
    ],
    ledger: {
        counter: 'restlessDrifts',
        verdict: 'changed',
        generation: 261,
        gone: ['category_letters'],
        present: ['resolveRestlessDrift'],
        note: 'Rules 127 census (2026-12-15): 0.087 x 0.28 at the rules-127 reseed, the forge relics measured (the census players never shop). Rules 125 census (2026-12-12): 0.087 x 0.25 at the rules-125 reseed, the Knot and the Chain held back. Rules 124 census (2026-12-11): 0.087 x 0.28 with the stolen Sleeper\u2019s rule. Rules 123 census (2026-12-10): 0.087 x 0.24 with the Pendulum on the shelf. Rules 122 census (2026-12-10): 0.087 x 0.27 with the Sleepers\u2019 clean wake. Rules 121 census (2026-12-09, built as 121; the loom gate is now 123): 0.087 x 0.27 with the loom relics built and held back. Rules 120 census (2026-12-09): 0.087 x 0.26 with the workshop relics. Rules 119 census (2026-12-09): 0.087 x 0.27 with the kindling relics. Rules 118 census (2026-12-09): 0.087 x 0.26 with the second wayfinding relics. Rules 117 census (2026-12-08): 0.087 x 0.25 with the wayfinding relics. Rules 116 census (2026-11-30): 0.087 x 0.28 with one upgrade path. Rules 115 census (2026-11-30): 0.087 x 0.26 with the trait charges. Rules 114 census (2026-11-29): 0.087 x 0.28 with the relic pool seam. Rules 113 census (2026-11-29): 0.087 x 0.30 with the stop’s choices. Rules 112 census (2026-11-29): 0.087 x 0.29 with the streak relics. Rules 111 census (2026-11-28): 0.087 x 0.26 with scarce gold. Rules 110 census (2026-11-28): 0.087 x 0.27 with the relic rework. Rules 109 census (2026-11-27): 0.087 x 0.26 with relics that decide the run. Rules 107 census (2026-10-30): 0.087 x 0.25 with the Colossus that reads the combo. Rules 105 census (2026-10-29): 0.087 x 0.28 with the crawl retired. Rules 103 census (2026-10-28): 0.087 x 0.27 with relics that awaken. Rules 102 census (2026-10-28): 0.087 x 0.29 with fusions. Rules 99 census (2026-10-27): 0.087 x 0.26 with the Flurry. Rules 98 census (2026-10-27): 0.087 x 0.28 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.087 x 0.27 with Sequences. Rules 96 census (2026-10-26): 0.087 x 0.28 with Triples. Rules 95 census (2026-10-26): 0.087 x 0.27 with Element pairs. Rules 94 census (2026-10-25): 0.087 x 0.25 with the match rules. Rules 93 census (2026-10-25): 0.087 x 0.27 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.075 x 0.20 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.075 x 0.19 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.075 x 0.22 after each run took its own Gate. Rules 89 census (2026-10-24): 0.083 x 0.24 after the verb staircase. Rules 88 census (2026-10-24): 0.083 x 0.23 after the meteor-wall reseed. Rules 87 census (2026-10-23): 0.083 x 0.24 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.083 x 0.25 after the learned-rule reseed. Rules 85 census (2026-10-22): 0.083 x 0.23 after the Spiral reseed. Rules 83 census (2026-10-22): 0.083 x 0.25 after the Reprise reseed. Rules 82 census (2026-10-22): 0.083 x 0.23 after the Cartographer reseed. Rules 81 census (2026-10-22): 0.083 x 0.27 after the Keeper reseed. Descent census (2026-10-19, floor 24 an act boss): 0.125. Rules 69 census (2026-10-19): 0.083 x 0.25 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.083 x 0.24 after the Miser\u2019s Purse reseed. Rules 67 census (2026-10-18): 0.083 x 0.25 after the reseed that brought the Storm Glass. Rules 64 census (2026-10-14): 0.083 x 0.24. Rules 63 census (2026-10-09): 0.083 x 0.24 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.083 x 0.25 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.083 x 0.24 after the rules-version reseed. Rules 55 census (2026-10-03): 0.083 x 0.24 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.083 x 0.23 after the elemental cast rules and deal reseed. Rules 51 census (2026-09-28): 0.083 x 0.23 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.083 x 0.27 after the seeded opening and rules-version reseed. Gen 262. Floor 8 carried category_letters, a symbol-band swap at generation; faces have been illustrations since the raster deck, so the band never reached a face and the mutator did nothing a player could see - the effect audit passed it only because it read the symbol string. It is gone. The restless floor took the slot: the one mutator that iterates while the floor is played, trading hidden cards\' cells every third resolved turn and moving one more pair per drift up to three. Census 0.083 x 0.23 of floors (floor 8 of 12, and only when the reference player takes three turns on it), so it is reachable and banded rare; the announcement names how many pairs moved and never where.'
    },
    census: { counters: ['restlessDrifts'] },
    hall: { rooms: ['restless-floor'] },
    codex: {
        mutator: {
            id: 'restless_floor',
            title: tr.s('Restless floor'),
            description:
                tr.s('The floor keeps changing while you play it. Every **third turn**, match or miss, hidden cards trade places — one pair the first time, two the second, three from then on. Matched, flipped and pinned cards stay put. Clear what you know before the floor takes it back.')
        }
    }
});
