import { defineMechanic } from '../define';

/**
 * The dungeon learns you: from floor 41 each floor tells one rule from a fixed table about the element matched most choosing which pairs a dealer lands on.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'board.learned_rule',
    node: {
        label: 'The dungeon learns you',
        kind: 'board',
        role: 'from_floor_41_each_floor_tells_one_rule_from_a_fixed_table_about_the_element_matched_most_choosing_which_pairs_a_dealer_lands_on',
        evidence: [
            'src/shared/learned-rule-rules.ts',
            'src/shared/next-floor-transition-rules.ts',
            'src/shared/mask-rules.ts',
            'src/shared/wanderer-rules.ts',
            'src/shared/sleeper-rules.ts',
            'src/renderer/components/GameScreen.tsx'
        ],
        reads: ['elementResonance', 'learnedRule'],
        writes: ['learnedRule', 'tileStates'],
        enables: [],
        blocks: [],
        softlockGuards: [
            'the-rule-is-told-before-the-first-flip',
            'never-how-many-only-which',
            'same-run-same-rule'
        ],
        tests: [
            'src/shared/learned-rule-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'board.learned_rule',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the told rule on the board crown, from the study window on'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 289,
        present: ['pickLearnedRule', 'mostMatchedSuit', 'preferredDrawIndex', 'LEARNED_RULE_TABLE'],
        counter: 'deep.learnedRules',
        note: 'Rules 93 census (2026-10-25): 0.435 on the forty-floor Descent. Deep census (2026-10-24, `deep-census.ts`: the reference player in its realm, at a Depth that walks the ladder, to floor 66; the verbs by the planned player): 0.394 of a run’s floors. The dungeon learns you (2026-10-22, DGE-022, rules 86): from floor 41 each floor tells one rule from a fixed table about the element the run matched most - it hides behind the masks, it wanders, or it sleeps. Each rule only chooses which pairs a dealer lands on, never how many; the rule is drawn from the run seed and the floor, so the same run gets the same rule. Told on the board crown before the first flip (thesis \u00a725.13: no hidden adjustment).'
    },
    census: { deepCounters: ['deep.learnedRules'] },
    hall: { rooms: ['learned-rule', 'feat-learned'] },
    codex: { see: [{ list: 'scoring', topic: 'sys_learned_rule' }] }
});
