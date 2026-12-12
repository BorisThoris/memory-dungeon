import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Starting kits: a kit chosen on the setup sheet swaps the run's starting tools, misses, gold or relic (`starting-kit-rules.ts`).
 *
 * Written by `yarn new:mechanic inventory.starting_kits`: this file is the only place its graph node and edges, ledger entry,
 * census answer, hall rooms and Codex copy are written (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'inventory.starting_kits',
    node: {
        label: 'Starting kits',
        kind: 'inventory',
        role: 'a_kit_chosen_before_the_run_swaps_its_starting_tools_misses_gold_or_relic',
        evidence: [
            'src/shared/starting-kit-rules.ts',
            'src/shared/run-creation-rules.ts',
            'src/shared/run-share-key.ts',
            'src/renderer/components/ChooseYourPathScreen.tsx',
            'src/renderer/components/GameOverScreen.tsx'
        ],
        reads: ['runRulesVersion'],
        writes: ['startingKit'],
        enables: ['progression.store_stop'],
        blocks: [],
        softlockGuards: ['a-kit-the-start-cannot-pay-for-is-refused', 'a-kit-never-leaves-fewer-than-one-opening-miss'],
        tests: ['src/shared/starting-kit-rules.test.ts', 'src/shared/test-hall-rooms.test.ts', 'src/shared/run-soak.test.ts']
    },
    edges: [
        { source: 'progression.run_setup', target: 'inventory.starting_kits', kind: 'grants', label: 'the kit picked on the setup sheet (or carried by a share key) is held to the run’s rules and stored on the run' },
        { source: 'inventory.starting_kits', target: 'progression.store_stop', kind: 'modifies', label: 'the Coin Purse’s gold is spent at the first stop, and a kit relic is held, so the shelf never offers it' },
        { source: 'inventory.starting_kits', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the setup sheet lists each kit’s trade, and the results screen names the kit the run started with' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 303,
        present: ['STARTING_KITS_FROM', 'STARTING_KIT_ORDER', 'STARTING_KITS', 'applyStartingKit', 'startingKitPayable', 'legalStartingKit', 'encodeStartingKit', 'startingKit'],
        note: 'Owner ruling 2026-12-11, overturning thesis C.8 for variety-only kits: the setup sheet offers kits that swap the start (two peeks for the bomb, two bombs for the peek, gold for both, the Gilded Chain for the bomb, a fourth miss for both). Six were measured against No kit on 400 paired seeds on two bases for both informed players (`yarn soak --starting-kits`) and a kit ships only within the bar: the Lamplighter’s Pack (the Tallow Candle for the peek, the bomb and a miss, then two) failed twice and was dropped. No rules bump: no kit is no field, and the plain start, soak runs and share keys on rules 64 to 123 hash the same before and after.'
    },
    census: {
        exemption: {
            generation: 303,
            reason: 'A kit acts once, as the run starts, and the census players start plain. The whole-run soak plays a kitted player with a random kit and holds every kit run to the start its kit describes, and the five kit rooms walk each start and use what it gave.'
        }
    },
    hall: { rooms: ['starting-kit-seer', 'starting-kit-sapper', 'starting-kit-purse', 'starting-kit-gilded', 'starting-kit-spare'] },
    codex: {
        topic: {
            list: 'core',
            entry: {
                id: 'starting_kits',
                title: tr.s('Starting kits'),
                description: tr.s('On the setup sheet, pick a kit to change how your run starts. A kit trades, it never adds: two peeks for the bomb, two bombs for the peek, gold for both, a relic for the bomb, or a fourth opening miss for both. Each was measured to reach as deep as no kit, so a kit run stays on the record. A shared seed carries the kit, and the results screen names it.')
            }
        }
    },
    soak: { invariants: ['a kit run starts as its kit says'] }
});
