import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Wild Run: persistent joker mode setup.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'mode.wild_run',
    node: {
        label: 'Wild Run',
        kind: 'progression',
        role: 'persistent_joker_mode_setup',
        evidence: [
            'src/shared/run-creation-rules.ts',
            'src/renderer/store/runStartState.ts',
            'src/shared/next-floor-transition-rules.ts'
        ],
        reads: ['wildMenuRun', 'wildMatchesRemaining'],
        writes: ['wildMenuRun', 'wildMatchesRemaining', 'wildTileId'],
        enables: ['inventory.wild_match_token', 'board.wild_joker_tile', 'power.wild_match'],
        blocks: [],
        softlockGuards: ['one-starting-token', 'real-pair-route-retained', 'remaining-token-next-floor-continuity'],
        tests: [
            'src/shared/run-creation-rules.test.ts',
            'src/shared/game.test.ts',
            'src/shared/softlock-fairness.test.ts'
        ]
    },
    edges: [],
    ledger: {
        verdict: 'changed',
        generation: 261,
        gone: ['stray-remove'],
        present: ['CHAOS_MUTATORS'],
        note: 'The one surviving setup flavour, and after Gen 111 it is a setup rather than a mode: the catalog now offers Classic and Pass and Play, and every preset row is the record of where its options went. Gen 213 found that record still crediting Wild with a stray-remove charge, three generations after the charge left, and corrected it to the joker and the three mutators the setup actually builds.'
    },
    census: { counters: ['wildMatch'] },
    hall: { rooms: ['wild-run', 'wild-boss'] },
    codex: {
        topic: {
            list: 'featured_run',
            entry: {
                id: 'featured_wild',
                title: tr.s('Wild / joker run'),
                description:
                    tr.s('A descent with a **joker** in hand: it pairs with any card, and one you do not spend comes down to the next floor with you. Every floor also carries the Wild set of **Sticky fingers**, **Short memorize** and **Dense pickups**, on top of that floor’s own schedule - its boss floors and **Colossus**, breathers, featured goals and mutators, the same as any classic descent.')
            }
        }
    }
});
