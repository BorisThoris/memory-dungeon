import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Wild Joker Match: chosen pair bridge with exact token spend.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'power.wild_match',
    node: {
        label: 'Wild Joker Match',
        kind: 'power',
        role: 'chosen_pair_bridge_with_exact_token_spend',
        evidence: [
            'src/shared/gameplay-core-contracts.ts',
            'src/shared/gameplay-core.ts',
            'src/shared/gameplay-core-adapters.ts',
            'src/shared/game.ts'
        ],
        reads: ['wildMatchesRemaining', 'wildTileId', 'tileStates', 'pairKeys'],
        writes: [
            'wildMatchesRemaining',
            'tileStates',
            'score',
            'gameplayCommands',
            'gameplayEvents',
            'feedbackLines'
        ],
        enables: ['objective.floor_clear', 'progression.run_flow'],
        blocks: [],
        softlockGuards: [
            'strict-command-schema',
            'two-distinct-flipped-tiles',
            'exactly-one-wild',
            'positive-token-balance',
            'one-token-per-match'
        ],
        tests: [
            'src/shared/gameplay-core.test.ts',
            'src/shared/game.test.ts',
            'src/renderer/store/gameplayFeedbackAdapter.test.ts'
        ]
    },
    edges: [
        {
            source: 'inventory.wild_match_token',
            target: 'power.wild_match',
            kind: 'enables',
            label: 'funds one chosen wildcard bridge'
        },
        {
            source: 'board.wild_joker_tile',
            target: 'power.wild_match',
            kind: 'enables',
            label: 'pairs with one flipped non-wild tile'
        },
        {
            source: 'power.wild_match',
            target: 'inventory.wild_match_token',
            kind: 'consumes',
            label: 'spends exactly one token after a legal match'
        },
        {
            source: 'core.gameplay_commands',
            target: 'power.wild_match',
            kind: 'modifies',
            label: 'validates and journals the exact wildcard pair'
        },
        {
            source: 'power.wild_match',
            target: 'objective.floor_clear',
            kind: 'counterplay',
            label: 'bridges one remembered target toward completion'
        },
        {
            source: 'power.wild_match',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'shows wildcard consumption and remaining balance'
        },
        {
            source: 'core.board_turn_resolution',
            target: 'power.wild_match',
            kind: 'modifies',
            label: 'owns wildcard consumption inside the turn event sequence'
        }
    ],
    ledger: {
        counter: 'wildMatch',
        verdict: 'changed',
        generation: 261,
        note: 'Rules 64 census (2026-10-14): 0.042 x 0.04. Rules 57 census (2026-10-04): 0.042 x 0.04 after the rules-version reseed. Rules 55 census (2026-10-03): 0.042 x 0.04 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.042 x 0.04 after the elemental cast rules and deal reseed. Re-banded core to rare at Gen 207, and it is the clearest thing the run census found: the joker read 1.000 of floors because the census built a new setup run for every floor, and across a real run it is 0.042 - spent on floor one and never seen again, on all ten seeds. That is the setup sheet working exactly as written, one joker a run, so the power is unchanged and the claim about it is.'
    },
    census: { counters: ['wildMatch'] },
    hall: { rooms: ['wild'] },
    codex: {
        topic: {
            list: 'power',
            entry: {
                id: 'power_wild',
                title: tr.s('Wild / joker match'),
                description:
                    tr.s('Special wild tile can pair with a real symbol under rules shown on the board. Wild use counts as a power for perfect-clear tracking.')
            }
        }
    }
});
