import { defineMechanic } from '../define';

/**
 * Relics That Decide the Run: from rules 109 the hearts the dial and second wind light or show cards give lives back or forgive a miss within the floor.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'inventory.deciding_relics',
    node: {
        label: 'Relics That Decide the Run',
        kind: 'inventory',
        role: 'from_rules_109_the_hearts_the_dial_and_second_wind_light_or_show_cards_give_lives_back_or_forgive_a_miss_within_the_floor',
        evidence: [
            'src/shared/relic-decide-rules.ts',
            'src/shared/relic-streak-rules.ts',
            'src/shared/relic-pool-rules.ts',
            'src/shared/relic-pool-hooks.ts',
            'src/shared/relic-pool-trait.ts',
            'src/shared/relic-pool-board.ts',
            'src/shared/relic-pool-risk.ts',
            'src/shared/relic-match-rules.ts',
            'src/shared/relic-trigger-log.ts',
            'src/shared/miss-bank.ts',
            'src/shared/board-turn-transition.ts',
            'src/shared/flurry-rules.ts'
        ],
        reads: [
            'relics',
            'tileStates',
            'flippedTileIds',
            'flurryGrabsThisFloor',
            'relicUsesThisFloor',
            'relicTriggers',
            'missBank',
            'tideHeartShownThisFloor',
            'lastLevelResult',
            'runSeed'
        ],
        writes: [
            'missBank',
            'tideHeartShownThisFloor',
            'lanternLitTileIds',
            'relicUsesThisFloor',
            'relicTriggers'
        ],
        enables: [],
        blocks: [],
        softlockGuards: [
            'lives-never-past-the-cap',
            'once-a-floor-limits',
            'hidden-cards-only',
            'a-floor-clearing-match-fires-nothing'
        ],
        tests: [
            'src/shared/relic-decide-rules.test.ts',
            'src/shared/relic-design-rules.test.ts',
            'src/shared/relic-pool-rules.test.ts',
            'src/shared/relic-pool-trait.test.ts',
            'src/shared/relic-pool-board.test.ts',
            'src/shared/test-hall-rooms.test.ts'
        ]
    },
    edges: [
        {
            source: 'inventory.deciding_relics',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'each relic firing on the board, sized to what it did: the lit and shown cards, the life given back, the miss forgiven'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 294,
        present: ['relicMissWaiver', 'applyRelicMatch', 'frenzyDialLivesLeft', 'recordFrenzyDialGrab', 'SECOND_WIND_RELIC', 'RELIC_BODIES_FROM_109', 'isRecastRelic', 'FUSIONS_RETIRED_AT_109', 'relicAwakens', 'missMercyOffered', 'relicText', 'RELIC_STREAK_FROM', 'applyTideHeartMatch', 'applyFrenzyDialChain', 'gamblersPurseWin', 'gamblersPurseExtraCost', 'streakRelicOffered', 'RELIC_POOL_FROM', 'RELIC_POOL_READY', 'poolComboShield', 'TRAIT_POOL_HOOKS', 'traitLightBeside', 'HEAVY_MALLET_GOLD', 'CONDUIT_LENS_LINKS', 'ECHO_DRUM_PER_FLOOR', 'BOARD_POOL_HOOKS', 'chalkMarkedTileIds', 'boardPoolLit', 'KEYSTONE_LINKS', 'RISK_POOL_HOOKS', 'HOT_STREAK_MATCH_GOLD', 'BLOOD_PRICE_GOLD', 'mendThreadLife', 'CLEAN_SWEEP_GOLD'],
        note: 'Rules 112 (2026-11-29): the relic-value soak held per player on two seed bases. The Tide Heart forgives one miss a floor and its first Tide match shows a face-down Tide pair (it paid back too late at rules 111); the Frenzy Dial holds a life for every three matches in a row, up to two, at every stop; the Tallow Candle lights three matches, not four; and Gambler’s Purse, offered only after a floor cleared without a miss, gives three lives over the cap after a Sharp clear and charges a life more for a miss at Sharp or better (at least 3.65 lives won and spent per life lost). Rules 109 (2026-11-27): relics that decide the run. The store ablation found store-on and store-off reached the same depth, because most relics multiplied score and a run ends on the one floor whose misses pass the bank’s cap. So the four Hearts became four different relics acting on that floor - the Cinder Heart lights the cards beside an Ember match, the Tide Heart forgives two misses a floor that turn a Tide card, the Moss Heart gives a lost life back on a Moss match twice a floor, the Bone Heart shows one card on a Bone match - the Frenzy Dial holds a life above the cap for every two Flurry grabs (up to two a floor), and Second Wind forgives one miss a floor. Each records a trigger the board shows. Twin Hearts, the Gilded Heart and the Hearts’ and Dial’s awakenings retire with the score rule they read. A stop sells a life once at the gold held when the purse is short and the bank holds under half its cap (R11). Older rules are untouched.'
    },
    census: {
        exemption: {
            generation: 294,
            reason: 'The rules-109, rules-112 and rules-114 relics act only once bought at the stop, and the census players never shop. Their own hall rooms walk each one that ships at two seeds (the trait relics of rules 114 on boards that carry the trait they read, since the census deals traits only from floor 4), the unit tests hold the once-a-floor limits and the cap and keep the eleven held-back pool relics tested off the shelf, the whole-run soak buys every ready one, and the relic-value soak gifts each one and counts its triggers.'
        }
    },
    hall: { rooms: [
        'cinder-heart',
        'tide-heart',
        'moss-heart',
        'bone-heart',
        'cinder-heart-lights-two',
        'bone-heart-shows-bones',
        'pin-lights-across',
        'frenzy-dial-lives',
        'second-wind',
        'moss-heart-holds',
        'frenzy-dial-every-grab',
        'glass-crown-no-life',
        'stop-mercy',
        'tide-heart-shows-pair',
        'frenzy-dial-combo',
        'gamblers-purse-loss',
        'gamblers-purse-win',
        'hot-streak',
        'hot-streak-empty-purse',
        'blood-price',
        'mend-thread',
        'mend-thread-once',
        'mend-thread-forgiven',
        'lead-apron',
        'conduit-coil',
        'stasis-anchor',
        'inscribe'
    ] },
    codex: { see: [{ list: 'core', topic: 'store' }] }
});
