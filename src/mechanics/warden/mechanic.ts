import { defineMechanic } from '../define';

/**
 * The Warden: floor sixty takes a miss for every turn past par and re deals every fifth turn clearing it wins the run.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'hazard.warden',
    node: {
        label: 'The Warden',
        kind: 'hazard',
        role: 'floor_sixty_takes_a_miss_for_every_turn_past_par_and_re_deals_every_fifth_turn_clearing_it_wins_the_run',
        evidence: [
            'src/shared/warden-rules.ts',
            'src/shared/board-turn-transition.ts',
            'src/shared/floor-clear-transition.ts',
            'src/renderer/store/levelCompleteContinuationExecutor.ts',
            'src/shared/boss-encounters.ts'
        ],
        reads: [
            'turnsThisFloor',
            'parTurns',
            'missBank',
            'pinnedTileIds',
            'wardenRedealsThisFloor',
            'wardenOutcome'
        ],
        writes: ['missBank', 'tileStates', 'wardenRedealsThisFloor', 'wardenOutcome', 'runStatus'],
        enables: [],
        blocks: [],
        softlockGuards: ['turnable-pair-always-left', 'tile-ids-kept', 'pinned-cards-stay'],
        tests: [
            'src/shared/warden-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/floor-mutator-schedule.test.ts'
        ]
    },
    edges: [
        {
            source: 'hazard.warden',
            target: 'economy.miss_bank',
            kind: 'consumes',
            label: 'every turn past par on the Warden floor takes a miss, matched or not'
        },
        {
            source: 'hazard.warden',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'both rules stated before the first flip, the re-deal, and the win on the results stamp'
        },
        {
            source: 'hazard.warden',
            target: 'hazard.endless_rent',
            kind: 'enables',
            label: 'a cleared Warden the player descends past opens Endless, where every floor owes rent'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 274,
        present: ['applyWardenTurn', 'wardenRedeal', 'endRunAfterWardenClear', 'warden_hall', 'warden_cleared', 'wardenTestHolds', 'wardenDealsAgain', 'WARDEN_FELL_PAIRS'],
        counter: 'deep.wardenRedeals',
        note: 'Rules 93 census (2026-10-25): 0.022 on the forty-floor Descent. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.015 of a run’s floors. The Warden (2026-10-20, DGE-005), floor 60 and the Descent\u2019s designed end: every turn past par takes a miss from the bank, matched or not, and every fifth turn the face-down cards are dealt again among their cells, pinned cards staying. Clearing it wins the run (THE WARDEN FALLS on the results stamp); falling on it is marked. The rules live on its hall, so no mutator moves a card in the same turn. Schedule-only: floors before 60 deal as they did. The complete Warden (2026-10-21, DGE-023, rules 78): behind the wild or raging door it is a test of a planned build, falling only to a Hold released at twelve pairs; an empty board is dealt six fresh pairs and the floor goes on, and the re-deal waits while a Hold is held. Behind the calm door clearing still wins.'
    },
    census: { deepCounters: ['deep.wardenRedeals'] },
    hall: { rooms: [
        'warden-redeal',
        'warden-deals-again',
        'warden-past-par',
        'warden-hold-waits',
        'warden-felled',
        'feat-held-twelve',
        'feat-warden-felled',
        'feat-warden-deepest',
        'feat-warden-dealt-again'
    ] },
    codex: { see: [{ list: 'scoring', topic: 'sys_warden' }] }
});
