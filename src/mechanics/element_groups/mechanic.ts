import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Elemental Groups: a matched suit group casts its element fire scorches water washes frost freezes grove entangles.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'board.element_groups',
    node: {
        label: 'Elemental Groups',
        kind: 'board',
        role: 'a_matched_suit_group_casts_its_element_fire_scorches_water_washes_frost_freezes_grove_entangles',
        evidence: [
            'src/shared/element-group-rules.ts',
            'src/shared/realm-weather-rules.ts',
            'src/shared/board-turn-transition.ts',
            'src/renderer/components/screenCallouts.ts'
        ],
        reads: ['tileStates', 'realmId', 'pinnedTileIds'],
        writes: ['tileStates', 'elementCastsThisFloor', 'lastRealmEvent'],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: ['holds-only-on-popped-groups-one-card', 'realm-guard-frees-holds-that-leave-no-pair'],
        tests: [
            'src/shared/element-group-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'core.board_turn_resolution',
            target: 'board.element_groups',
            kind: 'triggers',
            label: 'every match casts its group\'s element on the cards around it'
        },
        {
            source: 'board.element_groups',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the cast stamps its element, its cards jolt and burst, its recording plays'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 267,
        present: ['castElement', 'cardsWithinReach', 'ELEMENT_CAST_KIND', 'ELEMENT_HOLD_CAP_GROUP', 'elementCastsThisFloor'],
        note: 'Rules 57 living elements (2026-10-03). Every match casts and changes persistent ground. Fire cleanses and ignites even during calm; Steam or Thaw quenches it. Water carries and nurtures; Frost freezes vulnerable blocks; Grove binds them with vines and harvest seeds. Holds block turning, preserve whole cohorts of at least two pairs, and leave a free pair. Existing cohorts take priority; cuts, bombs and expiry release incomplete cohorts. Combo, resonance, popped pairs and multiplier strengthen reach, block budgets, ice duration and blooming vines. Every cast retains a final result and blocked reasons. Bounded particles, static flames, ice and cross-card vines remain distinct from the optional combo pops. See docs/gameplay/living-elements.md. No census row: realm-free census floors.'
    },
    census: {
        exemption: {
            generation: 267,
            reason: 'A cast happens on realm floors and the census builds realm-free floors to measure the pair curve. The whole-run soak counts casts and requires them, and was used to set the holds (popped groups only, one card, one turn of frost); four test hall rooms walk fire, water, frost and grove.'
        }
    },
    hall: { rooms: [
        'element-fire',
        'element-water',
        'element-single-fire',
        'element-single-water',
        'element-single-frost',
        'element-single-grove',
        'element-frost',
        'element-grove',
        'element-blocks'
    ] },
    codex: {
        topic: {
            list: 'pickup_and_board',
            entry: {
                id: 'element_groups',
                title: tr.s('The elements'),
                description:
                    tr.s('Every elemental match casts, even a single pair: **Fire** clears ice and vines and ignites a vulnerable block on three-turn fuses; **Water** douses fires and carries unanchored cards; **Frost** freezes vulnerable blocks, preventing flips until thawed; **Grove** binds vulnerable blocks with vines, preventing flips and drift. Match nearby to break ice or cut vines for gold, or cast Fire to clear them. Vines carry seeds worth 1 gold when eventually matched; Water or strong casts grow 2-gold seeds. Fire burns seeds away. Calm pauses weather but never prevents player ignition; Steam or Thaw quenches it. ') +
                    tr.s('Casts start at two steps of reach, three in their own realm (either half of a confluence). Every three combo and every resonance tier adds a step. Casts start with a two-card budget. Touching cards of the same element carry the cast through their whole block, beyond the initial reach and budget. Every six combo, two resonance tiers, extra popped pair and multiplier doubling adds to that budget, up to six before finishing the last block. Short material bursts show casts, muted sparks show counters, and gold motes show absorbed charges. Combo six or tier two grows blooming vines worth 3 gold when cut. Frost lasts 1 turn at base power, 2 at power 3, and 3 at power 6. All holds cover at least two complete pairs with a common treatment, leaving another pair free; cutting an incomplete cohort releases it. Every cast shows its outcome or a reason it was resisted or blocked. A persistent result beside the elements opens the full receipt. ') +
                    tr.s('Every match leaves **ground** under its cells and their neighbours, surviving even after the cards leave. Ice anchors cards against elemental movement; a later match on planted roots harvests one gold. The first different material under the matched cards, in board order, reacts locally at power 1. Neighbour patches cannot choose the reaction. Steam douses fires and reveals a face; Thaw melts ice, snow and rime for 25 score; Blaze burns vines, seeds and blooms for one gold; Freeze-over douses fires, plants ice and calms the arena for two turns; Flood plants roots, ripens seeds and grants one Water and Grove resonance; Frostbloom charges a card. Bare cells use the arena material; Storm reveals an extra face. Amplified streak reactions use these same recipes at greater power across the board. Open **Casts** for the last match receipt, upcoming reactions, counters and current strength.')
            }
        }
    }
});
