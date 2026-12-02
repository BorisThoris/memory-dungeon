import { defineMechanic } from '../define';

/**
 * Boss rewards by the door: the clear before an act boss offers calm wild and raging doors and the boss pays by the door the clear gold or the next blueprint in order.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'progression.boss_reward',
    node: {
        label: 'Boss rewards by the door',
        kind: 'progression',
        role: 'the_clear_before_an_act_boss_offers_calm_wild_and_raging_doors_and_the_boss_pays_by_the_door_the_clear_gold_or_the_next_blueprint_in_order',
        evidence: [
            'src/shared/boss-reward-rules.ts',
            'src/shared/floor-clear-transition.ts',
            'src/renderer/components/RealmTravel.tsx',
            'src/renderer/components/GameScreen.tsx'
        ],
        reads: ['realmSeverity', 'runSeed', 'blueprints'],
        writes: ['blueprints', 'gold'],
        enables: [],
        blocks: [],
        softlockGuards: ['blueprints-drop-in-order-and-never-twice', 'every-blueprint-held-pays-gold-instead'],
        tests: [
            'src/shared/boss-reward-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'progression.boss_reward',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'each door before the boss names its reward, and the clear says what the boss gave'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 280,
        present: ['offersBossDoors', 'applyBossReward', 'BLUEPRINT_ORDER', 'bossDoorRewardLine'],
        counter: 'deep.bossRewards',
        note: 'Rules 93 census (2026-10-25): 0.045 on the forty-floor Descent. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.032 of a run’s floors. Boss rewards by the door (2026-10-21, DGE-026, rules 75): doors were retired between floors, so they return on one clear only, the one before an act boss: calm pays the clear, wild twelve gold, raging the next blueprint in order (a later boss beaten first still drops the first). The owner asked for what retention research favours; autonomy predicts replay most strongly, and Dead Cells throttles boss blueprints by the tier the player opts into. Blueprints are kept on the run for DGE-014.'
    },
    census: { deepCounters: ['deep.bossRewards'] },
    hall: { rooms: [
        'boss-doors',
        'boss-raging-blueprint',
        'boss-wild-gold',
        'no-evolution-at-116',
        'feat-raging-blueprint'
    ] },
    codex: { see: [{ list: 'scoring', topic: 'sys_boss_rewards' }] }
});
