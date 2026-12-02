import { defineMechanic } from '../define';

/**
 * Miss Bank: earned expiring miss ledger.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'economy.miss_bank',
    node: {
        label: 'Miss Bank',
        kind: 'economy',
        role: 'earned_expiring_miss_ledger',
        evidence: [
            'src/shared/miss-bank.ts',
            'src/shared/next-floor-run-state-rules.ts',
            'src/shared/run-soak.ts'
        ],
        reads: ['missBank', 'tries', 'currentStreak', 'levelComplete', 'relics'],
        writes: ['missBank', 'tries'],
        enables: [],
        blocks: [],
        softlockGuards: [],
        tests: [
            'src/shared/miss-bank.test.ts',
            'src/shared/run-soak.test.ts',
            'src/shared/test-hall-rooms.test.ts'
        ]
    },
    edges: [
        {
            source: 'core.board_turn_resolution',
            target: 'economy.miss_bank',
            kind: 'consumes',
            label: 'a miss spends the oldest grant'
        },
        {
            source: 'board.chain_chunk_fever',
            target: 'economy.miss_bank',
            kind: 'grants',
            label: 'every fifth link earns a miss'
        },
        {
            source: 'progression.run_flow',
            target: 'economy.miss_bank',
            kind: 'grants',
            label: 'a floor clear grants a miss on a three-floor shelf'
        },
        {
            source: 'economy.miss_bank',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'misses left'
        },
        {
            source: 'progression.store_stop',
            target: 'economy.miss_bank',
            kind: 'grants',
            label: 'a bought miss joins the bank'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 261,
        present: ['grantMisses', 'missBankCap', 'missBankGrantLastFloor'],
        note: 'The miss budget became an earned, expiring bank: three to start, one per floor clear and one per fifth link, each grant kept for three floors, capped at four (five with Deep Pockets). Not in the graph until the test hall asked for it. `yarn soak` checks the cap and the shelf on every action of every run; the run-soak test requires grants to happen.'
    },
    census: {
        exemption: {
            generation: 262,
            reason: 'Every run has it and the census never ends one: its reference runs reach the floor cap. What proves grants happen and hold their rules is the whole-run soak, which checks the cap and the three-floor shelf on every action and requires grants to occur.'
        }
    },
    hall: { rooms: [
        'miss-bank-edge',
        'chain-earns-miss',
        'misers-purse-offer',
        'misers-purse',
        'warden-past-par',
        'misers-vault',
        'reprise-miss',
        'deep-pockets',
        'tide-heart',
        'moss-heart',
        'frenzy-dial-lives',
        'second-wind',
        'moss-heart-holds',
        'frenzy-dial-every-grab',
        'deep-pockets-paid',
        'glass-crown-no-life',
        'stop-mercy',
        'frenzy-dial-combo',
        'gamblers-purse-loss',
        'gamblers-purse-win',
        'blood-price',
        'mend-thread',
        'mend-thread-once',
        'mend-thread-forgiven',
        'heavy',
        'lead-apron',
        'zone',
        'void-spew',
        'next-floor',
        'feat-vault-saved'
    ] },
    codex: { see: [{ list: 'core', topic: 'miss_budget' }] }
});
