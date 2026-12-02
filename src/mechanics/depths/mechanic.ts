import { defineMechanic } from '../define';

/**
 * The Depths: felling the warden opens the next of twenty depths each adding one named rule to every run played there.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'progression.depths',
    node: {
        label: 'The Depths',
        kind: 'progression',
        role: 'felling_the_warden_opens_the_next_of_twenty_depths_each_adding_one_named_rule_to_every_run_played_there',
        evidence: [
            'src/shared/depth-rules.ts',
            'src/shared/run-creation-rules.ts',
            'src/shared/descent-record.ts',
            'src/shared/run-share-key.ts',
            'src/renderer/components/ChooseYourPathScreen.tsx',
            'src/renderer/components/GameScreen.tsx'
        ],
        reads: ['depth'],
        writes: ['depth'],
        enables: [],
        blocks: [],
        softlockGuards: [
            'depth-zero-is-the-game-as-it-was',
            'one-named-rule-a-rung',
            'the-crown-names-the-deepest-rung'
        ],
        tests: ['src/shared/depth-rules.test.ts', 'src/shared/run-soak.test.ts']
    },
    edges: [
        {
            source: 'progression.depths',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the Depth and its rung\'s rule on the board crown, the picker at run setup'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 290,
        present: ['DEPTH_RUNGS', 'depthHas', 'depthRung', 'runDepth', 'bestDepth'],
        counter: 'deep.depthRules',
        note: 'Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.917 of a run’s floors. The Depths (2026-10-22, DGE-025): felling the Warden at Depth n opens n + 1, up to twenty. Each rung is one existing constant made a step harder (a shorter study, no misses sold, two to open, no calm boss door, a smaller bank, a dearer camp, the boss clocks wound, the families earlier and larger, a dearer Hold and Carve, no opening shuffle, the Warden complete behind every door), named on the board crown. Depth 0 is the game as it was, so no rules-version reseed.'
    },
    census: { deepCounters: ['deep.depthRules'] },
    hall: { checkedElsewhere: 'A Depth is chosen before any board: the soak plays every rung with --depths, and the unit tests walk each rung against the constant it names.' },
    codex: { see: [{ list: 'scoring', topic: 'sys_depths' }] }
});
