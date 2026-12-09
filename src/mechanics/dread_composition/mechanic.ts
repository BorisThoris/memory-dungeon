import { defineMechanic } from '../define';

/**
 * The Dread spends: from awake the dread buys more of the families a floor deals from a priced table dearest first told on the crown.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'board.dread_composition',
    node: {
        label: 'The Dread spends',
        kind: 'board',
        role: 'from_awake_the_dread_buys_more_of_the_families_a_floor_deals_from_a_priced_table_dearest_first_told_on_the_crown',
        evidence: [
            'src/shared/dread-composition-rules.ts',
            'src/shared/next-floor-transition-rules.ts',
            'src/shared/wanderer-rules.ts',
            'src/shared/mask-rules.ts',
            'src/shared/sleeper-rules.ts',
            'src/renderer/components/GameScreen.tsx'
        ],
        reads: ['dreadRagingFloors', 'dreadWildFloors', 'dreadBought'],
        writes: ['dreadBought', 'tileStates'],
        enables: [],
        blocks: [],
        softlockGuards: [
            'the-schedule-is-the-floor-minimum',
            'only-families-the-floor-deals',
            'told-before-the-first-flip'
        ],
        tests: ['src/shared/dread-composition-rules.test.ts', 'src/shared/run-soak.test.ts']
    },
    edges: [
        {
            source: 'board.dread_composition',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'what the Dread bought on the board crown, from the study window on'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 291,
        present: ['dreadPurchase', 'dreadBudget', 'DREAD_PRICES', 'wandererCountFor', 'maskCountFor', 'sleeperCountFor'],
        counter: 'deep.dreadBuys',
        note: 'Rules 118 census (2026-12-09): 0.614 x 1.33 with the second wayfinding relics. Rules 93 census (2026-10-25): 0.612 on the forty-floor Descent. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.730 of a run’s floors. The Dread spends (2026-10-23, DGE-003/009, rules 87; the owner chose it layered on the schedules): from Awake each floor has six points a doubling of its Dread, spent round the plan’s priced table dearest first (Sleeper pair 9, mask 6, Wanderer pair 4), up to two more of each family the floor already deals, skipping a family under an eighth of the budget. Told on the board crown. Rules 87 also keeps the realm’s row-wide weather inside one room of a Fold floor (DGE-010).'
    },
    census: { deepCounters: ['deep.dreadBuys'] },
    hall: { checkedElsewhere: 'The Dread buys from Awake, past floor 20 in most runs: the soak checks every descent against its purchase, and the unit tests walk the table.' },
    codex: { see: [{ list: 'scoring', topic: 'sys_dread_spends' }] }
});
