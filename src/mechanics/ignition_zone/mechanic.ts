import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * The Zone: burn an inferno combo to stop time turn cards freely and resolve them all at once.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'power.ignition_zone',
    node: {
        label: 'The Zone',
        kind: 'power',
        role: 'burn_an_inferno_combo_to_stop_time_turn_cards_freely_and_resolve_them_all_at_once',
        evidence: [
            'src/shared/zone-rules.ts',
            'src/renderer/store/useAppStore.ts',
            'src/renderer/components/runShellToolCatalog.ts',
            'src/renderer/copy/zoneToolCopy.ts',
            'src/renderer/components/screenCallouts.ts'
        ],
        reads: ['currentStreak', 'tileStates', 'runStatus', 'zone'],
        writes: [
            'zone',
            'zonesThisRun',
            'zonePairsThisRun',
            'lastZone',
            'currentStreak',
            'tileStates',
            'score',
            'zoneReplaying'
        ],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: [
            'burns-the-combo-to-open',
            'resolves-through-the-games-own-turns',
            'leftovers-cost-the-bank-at-full-price',
            'never-crosses-the-stairs'
        ],
        tests: [
            'src/shared/zone-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'board.chain_chunk_fever',
            target: 'power.ignition_zone',
            kind: 'triggers',
            label: 'an Inferno combo offers the Zone'
        },
        {
            source: 'power.ignition_zone',
            target: 'core.board_turn_resolution',
            kind: 'modifies',
            label: 'resolves every face-up pair, then the leftovers, as turns at once'
        },
        {
            source: 'power.ignition_zone',
            target: 'economy.miss_bank',
            kind: 'risk',
            label: 'leftover cards are misses at full price'
        },
        {
            source: 'power.ignition_zone',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'Ignite/Resolve on the dock, the Zone line on the rail, the veil and the stamps'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 264,
        present: ['igniteZone', 'zoneFlipTile', 'resolveZone', 'ZONE_BONUS_PER_PAIR_SQUARED', 'zonesThisRun'],
        note: 'The Zone (2026-09-30), the new concept the combo study asked for after its twelfth round: Tetris Effect stops time and lets the player break a base rule; Guitar Hero earns the power on the streak and lets the player spend it. Here the base rule is that a turn is two cards. At Inferno or better, on a clean board, the player may ignite: the combo burns to zero and the Zone opens for three pairs (four at Legendary, one more per ascension, six at most, never more than the pairs still hidden). Cards turned inside it stay up and nothing resolves; the last allowed card, or the player, ends it. The resolve plays what is face up through the game\u2019s own turns: every complete pair first, so the chain climbs and the pop widens through them, then the leftovers as misses two at a time at full price from the bank, and a lone leftover for nothing. A bonus of 100 x matched squared on top. Never safer: the combo is the entry fee and a bad Zone costs the misses the same cards would have cost. No census row (no census player ignites); the soak is the proof.'
    },
    census: {
        exemption: {
            generation: 264,
            reason: 'The Zone is ignited by the player at Inferno or better, and the census players never spend a combo on anything. The whole-run soak ignites it on half the turns it may, walks its flips and requires a Zone to open and to match a pair; the zone room walks the burn, the free flips, the resolve, the miss and the bonus.'
        }
    },
    hall: { rooms: ['zone'] },
    codex: {
        topic: {
            list: 'power',
            entry: {
                id: 'power_zone',
                title: tr.s('The Zone (Ignite)'),
                description:
                    tr.s('At **Inferno** or better, with nothing face up, press **Ignite**. Your combo **burns to zero** and the Zone opens for **three pairs** (**four** at Legendary, one more for every ascension, six at most). Inside it, time stops: every card you turn **stays up** and **nothing resolves**. Turn the last allowed card, or press **Resolve**, and everything face up plays at once: every complete pair **matches first**, so the chain climbs and the pop widens through them; what is left is played as **misses**, two cards at a time, at full price from the bank (a lone leftover card costs nothing). On top, a Zone bonus of **100 × pairs matched²**. A perfect Zone leaves a fresh combo standing; a bad one costs what those cards would have cost as turns.')
            }
        }
    }
});
